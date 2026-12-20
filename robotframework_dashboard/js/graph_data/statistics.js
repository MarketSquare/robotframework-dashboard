import {
    failedBackgroundColor,
    failedBackgroundBorderColor,
    skippedBackgroundColor,
    skippedBackgroundBorderColor,
    passedBackgroundColor,
    passedBackgroundBorderColor,
    barConfig,
    lineConfig,
    passedConfig,
    failedConfig,
    skippedConfig,
    rerunBorderColor,
    rerunBorderWidth
} from "../variables/chartconfig.js";
import { settings, get_run_label } from "../variables/settings.js";
import { convert_timeline_data, get_suite_data_exclusion, get_keyword_select_key, is_test_in_suite, parse_test_attempts, resolve_test_status } from "./helpers.js";
import { parse_test_tags } from "../common.js";
import { compareRunIds } from "../variables/graphs.js";
import { get_raw_run_start, get_test_note_marker } from "../notes/store.js";
import { t } from "../i18n/i18n.js";

// function to prepare the data in the correct format for statistics graphs
function get_statistics_graph_data(dataType, graphType, filteredData) {
    const suiteSelectSuitesCombined = document.getElementById("suiteSelectSuites").value === "All Suites Combined";
    const keywordSelect = document.getElementById("keywordSelect").value;
    const rawPassed = [], rawFailed = [], rawSkipped = [], labels = [], displayLabels = [];
    let names = [];
    const process_value = (value) => {
        rawPassed.push(value.passed);
        rawFailed.push(value.failed);
        rawSkipped.push(value.skipped);
        labels.push(value.run_start);
        displayLabels.push(get_run_label(value));
        names.push(value.name);
    };
    const exclude_from_suite_data = get_suite_data_exclusion(dataType);
    for (const value of filteredData) {
        if (exclude_from_suite_data(value)) continue;
        if (dataType === "keyword" && get_keyword_select_key(value) !== keywordSelect) continue;
        process_value(value);
    }
    const finalLabels = graphType !== "line" ? displayLabels : labels;
    const styling = graphType !== "line" ? barConfig : lineConfig;
    let statisticsData = {
        labels: finalLabels,
        // the run of every column, for the log links and tooltips (labels can repeat)
        runStarts: labels.slice(),
        datasets: [
            {
                label: t("status.failed"),
                data: rawFailed.slice(),
                backgroundColor: failedBackgroundColor,
                borderColor: failedBackgroundBorderColor,
                ...styling,
                stack: graphType === "percentages" || graphType === "amount" ? "Stack 0" : undefined,
            },
            {
                label: t("status.skipped"),
                data: rawSkipped.slice(),
                backgroundColor: skippedBackgroundColor,
                borderColor: skippedBackgroundBorderColor,
                ...styling,
                stack: graphType === "percentages" || graphType === "amount" ? "Stack 0" : undefined,
            },
            {
                label: t("status.passed"),
                data: rawPassed.slice(),
                backgroundColor: passedBackgroundColor,
                borderColor: passedBackgroundBorderColor,
                ...styling,
                stack: graphType === "percentages" || graphType === "amount" ? "Stack 0" : undefined,
            }
        ]
    };
    if (dataType === "suite" && suiteSelectSuitesCombined) {
        // every suite of a run is added up per run, keyed on run_start: runs can share a label
        const bundled = new Map();
        const groupedLabels = [];
        const groupedRunStarts = [];
        const groupedData = Array(statisticsData.datasets.length).fill().map(() => []);

        labels.forEach((runStart, i) => {
            if (!bundled.has(runStart)) {
                bundled.set(runStart, groupedRunStarts.length);
                groupedRunStarts.push(runStart);
                groupedLabels.push(statisticsData.labels[i]);
                statisticsData.datasets.forEach((_, d) => groupedData[d].push(0));
            }
            const idx = bundled.get(runStart);
            statisticsData.datasets.forEach((dataset, d) => {
                groupedData[d][idx] += dataset.data[i];
            });
        });
        statisticsData.datasets.forEach((dataset, i) => {
            dataset.data = groupedData[i];
        });
        statisticsData.labels = groupedLabels;
        statisticsData.runStarts = groupedRunStarts;
        names = Array(statisticsData.labels.length).fill(t("settings.allSuitesCombined"));
    }
    if (graphType === "percentages") {
        const totalPoints = statisticsData.datasets[0].data.length;
        for (let i = 0; i < totalPoints; i++) {
            const passed = statisticsData.datasets[2].data[i];
            const failed = statisticsData.datasets[0].data[i];
            const skipped = statisticsData.datasets[1].data[i];
            const total = passed + failed + skipped;
            statisticsData.datasets[2].data[i] = total ? Math.round((passed / total) * 100) : 0;
            statisticsData.datasets[0].data[i] = total ? Math.round((failed / total) * 100) : 0;
            statisticsData.datasets[1].data[i] = total ? Math.round((skipped / total) * 100) : 0;
        }
    }
    return [statisticsData, names];
}

function _get_test_filters() {
    // The "Only Changes" / "No Changes" filters exist in both the dashboard Test
    // section and the Compare section. This data function is shared by both, so only
    // honor the filters that belong to the active section; otherwise the Compare
    // section's filters leak into the Test statistics graph (and vice-versa).
    const isCompare = settings.menu.compare;
    return {
        suiteSelectTests: document.getElementById("suiteSelectTests").value,
        testSelect: document.getElementById("testSelect").value,
        testTagsSelect: document.getElementById("testTagsSelect").value,
        testOnlyChanges: isCompare ? false : document.getElementById("testOnlyChanges").checked,
        testNoChanges: isCompare ? "All" : document.getElementById("testNoChanges").value,
        compareOnlyChanges: isCompare ? document.getElementById("compareOnlyChanges").checked : false,
        compareNoChanges: isCompare ? document.getElementById("compareNoChanges").value : "All",
        selectedRuns: [...new Set(
            compareRunIds
                .map(id => document.getElementById(id).value)
                .filter(val => val !== "None")
        )],
        // "final" (merged result), "reruns" (final result, re-executed tests marked) or "first" (first attempt)
        rerunView: (isCompare ? settings.switch.compareRerunView : settings.switch.testRerunView) || "reruns",
    };
}

// function to get the bar config for a test status, with the rerun border when the test was re-executed
function get_test_status_config(statusName, markRerun) {
    const config = statusName === "PASS" ? passedConfig : statusName === "FAIL" ? failedConfig : skippedConfig;
    if (!markRerun) return config;
    return { ...config, borderColor: rerunBorderColor, borderWidth: rerunBorderWidth };
}

// the label of a test in the test graphs: its name, or its full name with the suite paths switch on
function get_test_label(test) {
    if (settings.menu.dashboard) {
        return settings.switch.suitePathsTestSection ? test.full_name : test.name;
    } else if (settings.menu.compare) {
        return settings.switch.suitePathsCompareSection ? test.full_name : test.name;
    }
    return test.name;
}

function _should_skip_test(test, filters) {
    if (settings.menu.dashboard) {
        if (!is_test_in_suite(test, filters.suiteSelectTests, settings.switch.suitePathsTestSection)) return true;
        if (filters.testSelect !== "All" && test.name !== filters.testSelect) return true;
        if (filters.testTagsSelect !== "All" && !parse_test_tags(test.tags).includes(filters.testTagsSelect)) return true;
    } else if (settings.menu.compare) {
        if (!filters.selectedRuns.includes(test.run_start)) return true;
    }
    return false;
}

// the test rows the test statistics graphs show: the test section (or compare) filters applied, the
// full messages of a test are looked up in these
function get_test_statistics_rows(filteredTests) {
    const filters = _get_test_filters();
    return filteredTests.filter(test => !_should_skip_test(test, filters));
}

function get_test_statistics_data(filteredTests) {
    const filters = _get_test_filters();
    const [runStarts, datasets] = [[], []];
    const testMetaMap = {};
    var labels = [];
    // lookups instead of includes/indexOf: this runs for every test row of every run
    const seenLabels = new Set();
    const runAxisByRunStart = new Map();
    for (const test of filteredTests) {
        if (_should_skip_test(test, filters)) continue;
        const testLabel = get_test_label(test);
        if (!seenLabels.has(testLabel)) {
            seenLabels.add(testLabel);
            labels.push(testLabel);
        }
        // a column per run: the label of a run can be shared by other runs (run name labels)
        const runId = test.run_start;
        if (!runAxisByRunStart.has(runId)) {
            runAxisByRunStart.set(runId, runStarts.length);
            runStarts.push(runId);
        }
        const runAxis = runAxisByRunStart.get(runId);
        const attempts = parse_test_attempts(test);
        const statusName = resolve_test_status(test, attempts, filters.rerunView);
        const markRerun = attempts.length > 0 && filters.rerunView !== "final";
        const rawRunStart = get_raw_run_start(test);
        datasets.push({
            label: testLabel,
            data: [{ x: [runAxis, runAxis + 1], y: testLabel }],
            ...get_test_status_config(statusName, markRerun),
            ...get_test_note_marker(rawRunStart, test.full_name),
        });
        testMetaMap[`${testLabel}::${runAxis}`] = {
            message: test.message || '',
            elapsed_s: test.elapsed_s || 0,
            status: statusName,
            attempts,
            run_start: rawRunStart,
            full_name: test.full_name,
        };
    }
    let finalDatasets = convert_timeline_data(datasets);
    if ((filters.testOnlyChanges && filters.testNoChanges !== "All") || (filters.compareOnlyChanges && filters.compareNoChanges !== "All")) {
        // If both filters are set, return empty data, as nothing can match this
        return [{ labels: [], datasets: [] }, [], {}];
    }
    if (filters.testOnlyChanges || filters.compareOnlyChanges || filters.testNoChanges !== "All" || filters.compareNoChanges !== "All") {
        // the statuses (fill colors) of every test: the grouped datasets are also split by the rerun
        // and note borders, which are not a status change
        const statusesByLabel = new Map();
        for (const ds of finalDatasets) {
            for (const point of ds.data) {
                if (!statusesByLabel.has(point.y)) statusesByLabel.set(point.y, new Set());
                statusesByLabel.get(point.y).add(ds.backgroundColor);
            }
        }
        let labelsToKeep = new Set();
        if (filters.testOnlyChanges || filters.compareOnlyChanges) {
            // Only keep the tests that have more than 1 status
            labelsToKeep = new Set([...statusesByLabel.keys()].filter(label => statusesByLabel.get(label).size > 1));
        } else if (filters.testNoChanges !== "All" || filters.compareNoChanges !== "All") {
            labelsToKeep = new Set([...statusesByLabel.keys()].filter(label => {
                // Only keep tests that kept one status (no status changes)
                const statuses = statusesByLabel.get(label);
                if (statuses.size !== 1) return false;
                const [status] = statuses;
                const isPassedTest = status === passedBackgroundColor;
                const isFailedTest = status === failedBackgroundColor;
                const isSkippedTest = status === skippedBackgroundColor;
                return (
                    (filters.testNoChanges === "Passed" && isPassedTest) ||
                    (filters.testNoChanges === "Failed" && isFailedTest) ||
                    (filters.testNoChanges === "Skipped" && isSkippedTest) ||
                    (filters.compareNoChanges === "Passed" && isPassedTest) ||
                    (filters.compareNoChanges === "Failed" && isFailedTest) ||
                    (filters.compareNoChanges === "Skipped" && isSkippedTest)
                );
            }));
        }
        finalDatasets = finalDatasets
            .map(ds => ({ ...ds, data: ds.data.filter(point => labelsToKeep.has(point.y)) }))
            .filter(ds => ds.data.length > 0);
        labels = labels.filter(label => labelsToKeep.has(label));
    }
    const graphData = {
        labels,
        datasets: finalDatasets,
    };
    return [graphData, runStarts, testMetaMap];
}

// function to prepare the data for scatter view of test statistics (timestamp-based x-axis, one row per test)
function get_test_statistics_line_data(filteredTests) {
    const filters = _get_test_filters();
    const testDataMap = new Map();

    for (const test of filteredTests) {
        if (_should_skip_test(test, filters)) continue;
        const testLabel = get_test_label(test);
        const attempts = parse_test_attempts(test);
        const resolvedStatus = resolve_test_status(test, attempts, filters.rerunView);
        const statusName = resolvedStatus === "PASS" ? "Passed" : resolvedStatus === "FAIL" ? "Failed" : "Skipped";

        if (!testDataMap.has(testLabel)) {
            testDataMap.set(testLabel, []);
        }
        testDataMap.get(testLabel).push({
            x: new Date(test.start_time),
            message: test.message || "",
            status: statusName,
            attempts,
            markRerun: attempts.length > 0 && filters.rerunView !== "final",
            runStart: test.run_start,
            runAlias: test.run_alias,
            runName: test.run_name,
            elapsed: test.elapsed_s,
            testLabel: testLabel,
            run_start: get_raw_run_start(test),
            full_name: test.full_name,
        });
    }

    // Apply "Only Changes" and "Status" filters
    if ((filters.testOnlyChanges && filters.testNoChanges !== "All") ||
        (filters.compareOnlyChanges && filters.compareNoChanges !== "All")) {
        return { datasets: [], labels: [] };
    }
    if (filters.testOnlyChanges || filters.compareOnlyChanges) {
        for (const [label, points] of testDataMap) {
            const statuses = new Set(points.map(p => p.status));
            if (statuses.size <= 1) testDataMap.delete(label);
        }
    } else if (filters.testNoChanges !== "All" || filters.compareNoChanges !== "All") {
        const noChanges = filters.testNoChanges !== "All" ? filters.testNoChanges : filters.compareNoChanges;
        for (const [label, points] of testDataMap) {
            const statuses = new Set(points.map(p => p.status));
            if (statuses.size !== 1 || !statuses.has(noChanges)) testDataMap.delete(label);
        }
    }

    // Assign each test a Y-axis row index
    const testLabels = [...testDataMap.keys()];
    const testIndexMap = {};
    testLabels.forEach((label, i) => { testIndexMap[label] = i; });

    // Build a single scatter dataset with all points, colored by status
    const allPoints = [];
    const allColors = [];
    const allBorderColors = [];
    const allBorderWidths = [];
    const allMeta = [];

    for (const [testLabel, points] of testDataMap) {
        points.sort((a, b) => a.x.getTime() - b.x.getTime());
        const yIndex = testIndexMap[testLabel];
        for (const p of points) {
            allPoints.push({ x: p.x, y: yIndex });
            allColors.push(
                p.status === "Passed" ? passedBackgroundColor :
                p.status === "Failed" ? failedBackgroundColor :
                skippedBackgroundColor
            );
            const noteMarker = get_test_note_marker(p.run_start, p.full_name);
            allBorderColors.push(
                noteMarker ? noteMarker.borderColor :
                p.markRerun ? rerunBorderColor :
                p.status === "Passed" ? passedBackgroundBorderColor :
                p.status === "Failed" ? failedBackgroundBorderColor :
                skippedBackgroundBorderColor
            );
            allBorderWidths.push(noteMarker ? noteMarker.borderWidth : p.markRerun ? rerunBorderWidth : 1);
            allMeta.push(p);
        }
    }

    const datasets = [{
        label: t("chart.testResults"),
        data: allPoints,
        pointBackgroundColor: allColors,
        pointBorderColor: allBorderColors,
        pointBorderWidth: allBorderWidths,
        pointRadius: 6,
        pointHoverRadius: 9,
        showLine: false,
        _pointMeta: allMeta,
    }];

    return { datasets, labels: testLabels };
}

// function to get the compare statistics data
function get_compare_statistics_graph_data(filteredData) {
    const selectedRuns = [...new Set(
        compareRunIds
            .map(id => document.getElementById(id).value)
            .filter(val => val !== "None")
    )];
    const datasets = selectedRuns.map(runId => {
        const match = filteredData.find(d => d.run_start === runId);
        return match ? {
            label: get_run_label(match),
            runStart: match.run_start,
            data: [match.passed, match.failed, match.skipped],
            ...barConfig
        } : null;
    }).filter(Boolean);
    return {
        labels: [t("status.passed"), t("status.failed"), t("status.skipped")],
        datasets
    };
}

export {
    get_statistics_graph_data,
    get_test_statistics_data,
    get_test_statistics_line_data,
    get_test_statistics_rows,
    get_test_label,
    get_compare_statistics_graph_data
};