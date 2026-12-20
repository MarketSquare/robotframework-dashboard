import { settings } from "../variables/settings.js";
import { inFullscreen, inFullscreenGraph } from "../variables/globals.js";
import { failedConfig, skippedConfig, rerunBorderColor, rerunBorderWidth } from "../variables/chartconfig.js";
import { message_config } from "../variables/data.js";
import { convert_timeline_data, group_timeline_values, parse_test_attempts } from "./helpers.js";
import { strip_tz_suffix, add_alert } from "../common.js";
import { escape_html } from "../escape.js";

// a --messageconfig template: ${placeholder} and * match any text, the rest literally, and it has
// to match the whole message
function template_regex(template) {
    const escapeRegex = (str) => str.replace(/([.*+?^=!:${}()|\[\]\/\\])/g, "\\$1");
    const wildcardTemplate = template.replace(/\$\{.*?\}/g, "*");
    return new RegExp("^" + wildcardTemplate.split("*").map(escapeRegex).join(".*") + "$");
}

// the --messageconfig rules, in order. A .txt line is a template that is also its label, a .json
// rule has a label and a "message" template and/or a "regex" that is searched anywhere in the
// message; with both, both have to match (issue #401). A rule with an invalid regex is skipped.
let messageRules = null;
function get_message_rules() {
    if (messageRules) return messageRules;
    messageRules = [];
    const invalid = [];
    for (const entry of message_config) {
        if (typeof entry === "string") {
            const regex = template_regex(entry);
            messageRules.push({ label: entry, matches: (message) => regex.test(message) });
            continue;
        }
        try {
            const checks = [];
            if (entry.message) checks.push(template_regex(entry.message));
            if (entry.regex) checks.push(new RegExp(entry.regex));
            messageRules.push({ label: entry.label, matches: (message) => checks.every(regex => regex.test(message)) });
        } catch (error) {
            invalid.push(`${entry.label}: ${error.message}`);
        }
    }
    if (invalid.length > 0) {
        add_alert(`Skipped message config rule(s) with an invalid regex: ${escape_html(invalid.join("; "))}`, "warning", 10000);
    }
    return messageRules;
}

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
    const useMessageConfig = !message_config.includes("placeholder_message_config");
    // with a message config every message goes to the label of the first rule it matches, a
    // message without a matching rule keeps its own text as label
    const rules = useMessageConfig ? get_message_rules() : [];
    const labelOfMessage = new Map();
    const ruleIndexOfLabel = new Map();
    function get_label(message) {
        if (!labelOfMessage.has(message)) {
            const ruleIndex = rules.findIndex(rule => rule.matches(message));
            const label = ruleIndex === -1 ? message : rules[ruleIndex].label;
            if (ruleIndex !== -1) {
                // several rules can share a label: the label sorts by its first rule
                ruleIndexOfLabel.set(label, Math.min(ruleIndexOfLabel.get(label) ?? ruleIndex, ruleIndex));
            }
            labelOfMessage.set(message, label);
        }
        return labelOfMessage.get(message);
    }
    for (const value of rows) {
        const label = get_label(value.message);
        if (!data.has(label)) {
            data.set(label, []);
            aliases.set(label, []);
            run_names.set(label, []);
            tests.set(label, []);
        }
        // the alias and run name lists go along, the tooltips read them per label
        data.get(label).push(value.run_start);
        aliases.get(label).push(value.run_alias);
        run_names.get(label).push(value.run_name);
        tests.get(label).push(value);
    }
    if (useMessageConfig) {
        // labels with the same count keep their order: messages without a rule first, in the order
        // they appear, then the rule labels in the order of the rules
        const firstSeen = new Map([...data.keys()].map((label, index) => [label, index]));
        const orderOf = (label) => ruleIndexOfLabel.has(label) ? firstSeen.size + ruleIndexOfLabel.get(label) : firstSeen.get(label);
        const ordered = [...firstSeen.keys()].sort((a, b) => orderOf(a) - orderOf(b));
        const runStartsOfLabel = new Map(ordered.map(label => [label, [...new Set(data.get(label))]]));
        data.clear();
        for (const [label, runStarts] of runStartsOfLabel) {
            data.set(label, runStarts);
            aliases.set(label, [...new Set(aliases.get(label))]);
            run_names.set(label, [...new Set(run_names.get(label))]);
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
        // every message sits in the row of its label, the same label as in the bar graph
        const groups = group_timeline_values(rows, labels, value => [get_label(value.message)]);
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