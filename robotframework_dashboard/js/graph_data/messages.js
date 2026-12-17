import { settings } from "../variables/settings.js";
import { inFullscreen, inFullscreenGraph } from "../variables/globals.js";
import { failedConfig, skippedConfig, rerunBorderColor, rerunBorderWidth } from "../variables/chartconfig.js";
import { message_config } from "../variables/data.js";
import { convert_timeline_data, group_timeline_values, parse_test_attempts } from "./helpers.js";
import { strip_tz_suffix } from "../common.js";

// the tests behind one message: one entry per test with the number of runs it got the message in,
// and the latest of those runs (its log is the one a click opens), most runs first
function get_message_tests(rows) {
    const testMap = new Map();
    for (const row of rows) {
        // full_name tells apart tests with the same name in different suites
        const key = row.full_name || row.name;
        const time = new Date(strip_tz_suffix(row.run_start).replace(" ", "T")).getTime();
        if (!testMap.has(key)) testMap.set(key, { name: row.name, fullName: key, runStarts: new Set(), latest: row, latestTime: time });
        const test = testMap.get(key);
        test.runStarts.add(row.run_start);
        if (time > test.latestTime) {
            test.latest = row;
            test.latestTime = time;
        }
    }
    return [...testMap.values()]
        .map(test => ({ name: test.name, fullName: test.fullName, count: test.runStarts.size, runStart: test.latest.run_start, id: test.latest.id }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

// function to prepare the data in the correct format for messages graphs: the messages of failed
// tests, and of skipped tests too with includeSkipped (issue #391)
function get_messages_data(dataType, graphType, filteredData, includeSkipped = false) {
    const data = new Map();
    const aliases = new Map();
    const run_names = new Map();
    const tests = new Map();
    const rows = filteredData.filter(value => value.message && (value.failed === 1 || (includeSkipped && value.skipped === 1)));
    for (const value of rows) {
        if (!data.has(value.message)) {
            data.set(value.message, []);
            aliases.set(value.message, []);
            run_names.set(value.message, []);
            tests.set(value.message, []);
        }
        data.get(value.message).push(value.run_start);
        aliases.get(value.message).push(value.run_alias);
        run_names.get(value.message).push(value.run_name);
        tests.get(value.message).push(value);
    }
    const useMessageConfig = !message_config.includes("placeholder_message_config");
    const messageConfigRegexes = new Map();
    function matches_message_config(str, rule) {
        if (!messageConfigRegexes.has(rule)) {
            const wildcardRule = rule.replace(/\$\{.*?\}/g, "*") // match any ${something} string
            const escapeRegex = (str) => str.replace(/([.*+?^=!:${}()|\[\]\/\\])/g, "\\$1"); // escape the test messages to prevent regex mismatches
            messageConfigRegexes.set(rule, new RegExp("^" + wildcardRule.split("*").map(escapeRegex).join(".*") + "$"));
        }
        return messageConfigRegexes.get(rule).test(str);
    }
    // If there is a message config use that to merge the data
    if (useMessageConfig) {
        for (const config of message_config) {
            for (const [message, runStarts] of data) {
                if (message == config) { continue }
                if (matches_message_config(message, config)) {
                    if (!data.has(config)) {
                        data.set(config, []);
                        aliases.set(config, []);
                        run_names.set(config, []);
                        tests.set(config, []);
                    }
                    // the alias and run name lists move along, the tooltips read them per message
                    data.get(config).push(...runStarts);
                    aliases.get(config).push(...aliases.get(message));
                    run_names.get(config).push(...run_names.get(message));
                    tests.get(config).push(...tests.get(message));
                    data.delete(message)
                    aliases.delete(message);
                    run_names.delete(message);
                    tests.delete(message);
                }
            }
        }

        for (const [message, runStarts] of data) {
            data.set(message, [...new Set(runStarts)])
            aliases.set(message, [...new Set(aliases.get(message))]);
            run_names.set(message, [...new Set(run_names.get(message))]);
        }
    }
    const limit = inFullscreen && inFullscreenGraph.includes("Messages") ? 50 : 10;
    const sortedData = [...data.entries()].sort((a, b) => b[1].length - a[1].length); // Sort messages by failure count
    if (graphType === "bar") {
        const [failedCounts, skippedCounts, labels] = [[], [], []];
        let count = 0;
        const runStartsForCb = new Map();
        // the bar of a message is split by status; counted like the bar total: every test, or every
        // run once when a message config groups the messages
        const count_rows = (messageRows) => useMessageConfig ? new Set(messageRows.map(row => row.run_start)).size : messageRows.length;

        for (const [message, runStarts] of sortedData) {
            if (count == limit) break;
            labels.push(message);
            const messageRows = tests.get(message);
            failedCounts.push(count_rows(messageRows.filter(row => row.failed === 1)));
            skippedCounts.push(count_rows(messageRows.filter(row => row.skipped === 1)));
            runStartsForCb.set(message, runStarts);
            count++;
        }
        const messageTests = Object.fromEntries(labels.map(label => [label, get_message_tests(tests.get(label))]));
        const graphData = {
            labels,
            datasets: [
                { label: "Failed", data: failedCounts, ...failedConfig },
                { label: "Skipped", data: skippedCounts, ...skippedConfig },
            ],
        };
        const callbackData = (settings.show.aliases === "alias" || settings.show.aliases === "run_name")
            ? Object.fromEntries(sortedData.map(([message]) => [
                message,
                settings.show.aliases === "run_name" ? run_names.get(message) : aliases.get(message)
              ]))
            : Object.fromEntries(sortedData.map(([message]) => [message, runStartsForCb.get(message)]));
        return [graphData, callbackData, null, messageTests];
    } else if (graphType === "timeline") {
        const labels = [];
        const runStartsSet = new Set();
        let count = 0;
        for (const [message, runStarts] of sortedData) { // Collect unique run starts and labels
            if (count == limit) break;
            labels.push(message);
            runStarts.forEach(runStart => runStartsSet.add(runStart));
            count++;
        }
        const runStarts = Array.from(runStartsSet).sort((a, b) => new Date(strip_tz_suffix(a)).getTime() - new Date(strip_tz_suffix(b)).getTime());
        var datasets = [];
        let runAxis = 0;
        const pointMeta = {};
        // with a message config one message can match more than one label
        const groups = group_timeline_values(rows, labels, value => useMessageConfig
            ? labels.filter(label => matches_message_config(value.message, label))
            : [value.message]);
        for (const runStart of runStarts) {
            for (const label of labels) {
                const foundValues = groups.get(label).get(runStart) ?? [];
                if (foundValues.length > 0) {
                    // one point per run: a failure outweighs a skip with the same message
                    const value = foundValues.find(found => found.failed === 1) ?? foundValues[0];
                    // tests re-executed with robot --rerunfailed (rebot --merge history) get the rerun border
                    const attempts = (settings.switch.testRerunView || "reruns") !== "final" ? parse_test_attempts(value) : [];
                    const status = value.passed == 1 ? "PASS" : value.failed == 1 ? "FAIL" : "SKIP";
                    pointMeta[`${label}::${runAxis}`] = {
                        status,
                        elapsed_s: value.elapsed_s || 0,
                        message: value.message || '',
                        attempts,
                    };
                    datasets.push({
                        label: label,
                        data: [{ x: [runAxis, runAxis + 1], y: label }],
                        ...(status === "SKIP" ? skippedConfig : failedConfig),
                        ...(attempts.length > 0 ? { borderColor: rerunBorderColor, borderWidth: rerunBorderWidth } : {}),
                    });
                }
            }
            runAxis++;
        }
        datasets = convert_timeline_data(datasets)
        const graphData = {
            labels,
            datasets,
        };
        const messageTests = Object.fromEntries(labels.map(label => [label, get_message_tests(tests.get(label))]));
        return [graphData, runStarts, pointMeta, messageTests];
    }
}

export {
    get_messages_data,
    get_message_tests,
};