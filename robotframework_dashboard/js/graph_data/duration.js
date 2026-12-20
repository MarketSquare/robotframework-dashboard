import { settings, get_run_label } from "../variables/settings.js";
import { inFullscreen, inFullscreenGraph } from "../variables/globals.js";
import { barConfig, lineConfig } from "../variables/chartconfig.js";
import { compareRunIds } from "../variables/graphs.js";
import { get_suite_data_exclusion, get_keyword_select_key, get_test_section_predicate, get_run_label_by_run_start } from "./helpers.js";
import { strip_tz_suffix } from "../common.js";
import { t } from "../i18n/i18n.js";

// function to prepare the data in the correct format for duration graphs
function get_duration_graph_data(dataType, graphType, objectDataAttribute, filteredData) {
    const suiteSelectSuitesCombined = document.getElementById("suiteSelectSuites").value === "All Suites Combined";
    const keywordSelect = document.getElementById("keywordSelect").value;
    const limit = inFullscreen && inFullscreenGraph.includes("Duration") ? 100 : 30;
    const exclude_from_suite_data = get_suite_data_exclusion(dataType);
    const matches_test_section = dataType === "test" ? get_test_section_predicate() : null;
    const should_include = (value) => {
        if (dataType === "keyword" && get_keyword_select_key(value) !== keywordSelect) return false;
        if (exclude_from_suite_data(value)) return false;
        if (matches_test_section && !matches_test_section(value)) return false;
        return true;
    };

    const collect_raw_entries = () => {
        const entries = [];
        for (const value of filteredData) {
            if (!should_include(value)) continue;
            const label = get_run_label(value);
            const duration = Math.round(value[objectDataAttribute] * 100) / 100;
            entries.push({ label, runStart: value.run_start, name: value.name, duration });
        }
        return entries;
    };

    // added up per run, keyed on run_start: runs can share a label
    const combine_entries = (entries) => {
        const map = new Map();
        for (const { label, runStart, duration } of entries) {
            const total = map.get(runStart) ?? { label, total: 0 };
            total.total += duration;
            map.set(runStart, total);
        }
        return Array.from(map.entries())
            .slice(-limit)
            .map(([runStart, { label, total }]) => [label, Math.round(total * 100) / 100, runStart]);
    };

    const generate_grouped_line_data = (sets) => {
        const grouped = new Map();
        for (const points of sets.values()) {
            for (const { x, y, _run_start } of points) {
                const ts = x.getTime();
                if (!grouped.has(ts)) {
                    grouped.set(ts, { y: 0, _run_start });
                }
                grouped.get(ts).y += y;
            }
        }
        return Array.from(grouped.entries()).map(([ts, { y, _run_start }]) => ({
            x: new Date(Number(ts)),
            y,
            _run_start,
        })).sort((a, b) => a.x - b.x);
    };

    if (graphType === "bar") {
        const rawEntries = collect_raw_entries();

        if (dataType === "suite" && suiteSelectSuitesCombined) {
            const combined = combine_entries(rawEntries);
            return {
                labels: combined.map(([label]) => label),
                runStarts: combined.map(([, , runStart]) => runStart),
                datasets: [{
                    label: t("settings.allSuitesCombined"),
                    data: combined.map(([, val]) => val),
                    stack: "Stack 0",
                    ...barConfig,
                }],
            };
        } else {
            const labels = [], runStarts = [], data = new Map();
            for (const entry of rawEntries.slice(-limit)) { // the newest, like the combined view
                labels.push(entry.label);
                runStarts.push(entry.runStart);
                for (const [key, arr] of data.entries()) {
                    arr.push(key === entry.name ? entry.duration : 0);
                }
                if (!data.has(entry.name)) {
                    const arr = Array(labels.length - 1).fill(0);
                    arr.push(entry.duration);
                    data.set(entry.name, arr);
                }
            }
            return {
                labels,
                runStarts,
                datasets: Array.from(data.entries()).map(([label, dataset]) => ({
                    label: label.slice(0, 40),
                    data: dataset,
                    stack: "Stack 0",
                    ...barConfig,
                })),
            };
        }
    } else if (graphType === "line") {
        const sets = new Map();
        for (const value of filteredData) {
            if (!should_include(value)) continue;
            const name = suiteSelectSuitesCombined && dataType === "suite" ? t("settings.allSuitesCombined") : value.name;
            // When not converting timezones, strip any tz offset so x positions are wall-clock
            // based and consistent with what the user sees in run_start labels.
            const rs = strip_tz_suffix(value.run_start);
            const run_start = new Date(rs.replace(" ", "T"));
            const val = Math.round(value[objectDataAttribute] * 100) / 100;
            if (!sets.has(name)) sets.set(name, [{ x: run_start, y: val, _run_start: value.run_start }]);
            else sets.get(name).push({ x: run_start, y: val, _run_start: value.run_start });
        }

        if (dataType === "suite" && suiteSelectSuitesCombined) {
            return [{
                label: t("settings.allSuitesCombined"),
                fill: false,
                data: generate_grouped_line_data(sets),
                ...lineConfig,
            }];
        }

        return Array.from(sets.entries()).map(([label, data]) => ({
            label: label.slice(0, 40),
            fill: false,
            data,
            ...lineConfig,
        }));
    }
}

function get_compare_suite_duration_data(filteredData) {
    const labelSet = new Set();
    const dataMap = new Map();
    const datasets = [];
    const selectedRuns = [...new Set(
        compareRunIds
            .map(id => document.getElementById(id)?.value)
            .filter(val => val && val !== "None")
    )];

    for (const value of filteredData) {
        for (const run of selectedRuns) {
            if (value.run_start === run) {
                const label = settings.switch.suitePathsCompareSection ? value.full_name : value.name;
                labelSet.add(label);
                if (!dataMap.has(run)) dataMap.set(run, new Map());
                // suites with the same name in different folders share a label, so their durations add up
                const runData = dataMap.get(run);
                runData.set(label, (runData.get(label) ?? 0) + Number(value.elapsed_s));
            }
        }
    }
    // every dataset follows the order of the labels, a suite missing from a run is a gap
    const labels = [...labelSet];
    for (const run of selectedRuns) {
        const runData = dataMap.get(run) ?? new Map();
        datasets.push({
            label: get_run_label_by_run_start(run),
            runStart: run,
            data: labels.map(label => runData.get(label) ?? null),
            fill: true
        });
    }
    return {
        labels,
        datasets
    };
}

export {
    get_duration_graph_data,
    get_compare_suite_duration_data
};