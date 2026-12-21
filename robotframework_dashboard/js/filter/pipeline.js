import { settings } from '../variables/settings.js';
import { ensure_run_details, exceptions, get_run_details_size, filteredAmount, keywords, runDetailsVersion, runs, suites, tests, unified_dashboard_title } from '../variables/data.js';
import { add_alert, get_run_projects, get_tz_suffix, parse_custom_filters, parse_metadata_items, strip_tz_suffix } from '../common.js';
import { filteredExceptions, filteredKeywords, filteredRuns, filteredSuites, filteredTests, selectedRunSetting, selectedTagSetting } from '../variables/globals.js';
import { setup_keywords_in_select, setup_runs_in_compare_selects, setup_suites_in_suite_select, setup_suites_in_test_select, setup_tests_in_select, setup_testtags_in_select } from './section_selects.js';
import { filter_runs_by_suite_path, filter_suite_path_data } from './suite_path.js';
import { fit_run_starts_to_budget } from '../run_details.js';

// Sort an array of run objects by wall-clock run_start (timezone offset stripped),
// ensuring correct chronological order when timestamps span mixed timezone offsets.
function sort_wall_clock(data) {
    return data
        .map((item, index) => ({ item, index, key: strip_tz_suffix(item.run_start) }))
        .sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : a.index - b.index)
        .map(entry => entry.item);
}

// the run_start transformations only depend on these settings, so they are cached per combination
// instead of copying every row on each filter apply; the filter availability uses the same copies
let transformedDataCache = { key: null, detailsVersion: null, data: {} };

function get_transformed_data(name) {
    const key = `${settings.show.milliseconds}|${settings.show.convertTimezone}|${settings.show.timezones}`;
    if (transformedDataCache.key !== key) {
        transformedDataCache = { key: key, detailsVersion: runDetailsVersion, data: {} };
    }
    // decoding more runs only adds detail rows: the runs keep their copies, and so their identity
    if (transformedDataCache.detailsVersion !== runDetailsVersion) {
        transformedDataCache.detailsVersion = runDetailsVersion;
        for (const cached of Object.keys(transformedDataCache.data)) {
            if (cached !== "runs" && cached !== "runs:sorted") delete transformedDataCache.data[cached];
        }
    }
    if (!(name in transformedDataCache.data)) {
        const sourceData = { runs, suites, tests, keywords, exceptions }[name];
        const transformed = remove_timezones(convert_timezone(remove_milliseconds(sourceData)));
        keep_raw_run_start(sourceData, transformed);
        transformedDataCache.data[name] = transformed;
    }
    return transformedDataCache.data[name];
}

// the transformed data in wall-clock order, cached like the data itself. The filters after the
// sort only drop rows, so filtering a sorted copy gives the order a sort of the result would
function get_sorted_transformed_data(name) {
    const key = `${name}:sorted`;
    const transformed = get_transformed_data(name);
    if (!(key in transformedDataCache.data)) transformedDataCache.data[key] = sort_wall_clock(transformed);
    return transformedDataCache.data[key];
}

// the stored run_start of every row: hiding milliseconds or timezones can give two runs the same
// run_start, so the filters match rows to runs on this one (and notes are keyed on it).
// The transforms map row by row, so indexes still line up
function keep_raw_run_start(sourceData, transformed) {
    if (transformed === sourceData) return;
    for (let index = 0; index < transformed.length; index++) {
        transformed[index].raw_run_start = sourceData[index].run_start;
    }
}

const dashboardPages = ["overview", "dashboard", "compare", "tables"];

function get_active_page() {
    return dashboardPages.find(page => settings.menu[page]) ?? "dashboard";
}

function get_hidden_custom_filters(page = get_active_page()) {
    const key = `hiddenCustomFilters${page.charAt(0).toUpperCase() + page.slice(1)}`;
    return settings.show[key] ?? [];
}

// the rows are built once, so hiding keeps their state for the pages where they are still shown
function apply_custom_filter_visibility() {
    const hiddenCustomFilters = get_hidden_custom_filters();
    for (const dimName of Object.keys(collect_custom_filter_dimensions())) {
        const rowEl = document.getElementById(`customFilter_${dimName}`);
        if (rowEl) rowEl.hidden = hiddenCustomFilters.includes(dimName);
    }
}

// custom graphs that ignore the global filters draw every run, so they need the details of all runs
function needs_all_run_details() {
    return (settings.customGraphs ?? []).some(graph => graph?.useGlobalFilters === false);
}

let filterGeneration = 0;

function get_stored_run_start(run) {
    return run.raw_run_start ?? run.run_start;
}

function newest_first(runList) {
    return sort_wall_clock(runList).reverse();
}

// the run_starts whose details are decoded: the selected runs, newest first, as far as they fit the
// memory budget (then followed by the other runs, for the custom graphs that ignore the filters)
function keep_run_details_within_budget(selectedRuns) {
    let wanted = newest_first(selectedRuns);
    const allRuns = needs_all_run_details();
    if (allRuns) {
        const selected = new Set(selectedRuns);
        wanted = wanted.concat(newest_first(get_transformed_data("runs").filter(run => !selected.has(run))));
    }
    const kept = fit_run_starts_to_budget(wanted.map(get_stored_run_start), get_run_details_size);
    const shown = selectedRuns.filter(run => kept.has(get_stored_run_start(run))).length;
    if (shown < selectedRuns.length) {
        add_alert(`Showing the newest ${shown} of the ${selectedRuns.length} selected runs: the details of all of them need more memory than a browser tab can safely use. Narrow the filters (dates, projects or amount) to look at older runs.`, "warning", 15000);
    } else if (allRuns && kept.size < new Set(wanted.map(get_stored_run_start)).size) {
        add_alert("Custom graphs that ignore the global filters show the newest runs that fit in memory, not the whole history.", "warning", 15000);
    }
    return kept;
}

// function updates the data in the graphs whenever filters are updated. The run filters decide
// which runs are shown, then only the details of those runs are decoded. Resolves to false when
// a later call took over while the details were decoded, the caller then leaves the graphs to it
async function setup_filtered_data_and_filters() {
    const generation = ++filterGeneration;
    apply_custom_filter_visibility();
    // determine the runs with all run-level filters (suite path + amount last)
    let selectedRuns = get_transformed_data("runs");
    selectedRuns = filter_runs(selectedRuns);
    selectedRuns = filter_runtags(selectedRuns);
    selectedRuns = filter_dates(selectedRuns);
    selectedRuns = filter_metadata(selectedRuns);
    selectedRuns = filter_project_versions(selectedRuns);
    selectedRuns = filter_custom_filters(selectedRuns);
    selectedRuns = filter_runs_by_suite_path(selectedRuns);
    selectedRuns = filter_amount(selectedRuns);
    const detailRuns = keep_run_details_within_budget(selectedRuns);
    selectedRuns = selectedRuns.filter(run => detailRuns.has(get_stored_run_start(run)));
    await ensure_run_details(detailRuns);
    if (generation !== filterGeneration) return false;
    filteredRuns = selectedRuns;
    filteredSuites = get_sorted_transformed_data("suites");
    filteredTests = get_sorted_transformed_data("tests");
    filteredKeywords = get_sorted_transformed_data("keywords");
    filteredExceptions = get_sorted_transformed_data("exceptions");
    // single pass: filter each dependent array against the final filteredRuns
    filteredSuites = filter_data(filteredSuites);
    filteredTests = filter_data(filteredTests);
    filteredKeywords = filter_data(filteredKeywords);
    filteredExceptions = filter_data(filteredExceptions);
    // narrow suites/tests to the selected path prefix (runs already reduced above)
    filter_suite_path_data();
    // sort by wall-clock run_start so mixed-timezone datasets appear in the correct chronological
    // order on graphs. The runs are sorted after the amount filter, which keeps the last runs in
    // their stored order; the other data came sorted from get_sorted_transformed_data
    filteredRuns = sort_wall_clock(filteredRuns);
    // set titles with amount of filtered items
    const runAmount = filteredRuns.length
    const message = `<h6>showing ${runAmount} of ${filteredAmount} runs</h6>`
    document.getElementById("unifiedTitle").innerHTML
        = `${(unified_dashboard_title && !unified_dashboard_title.includes("Robot Framework Dashboard -"))
            ? unified_dashboard_title
            : "Dashboard Statistics"} (${runAmount}) ${message}`;
    document.getElementById("runTitle").innerHTML = `Run Statistics (${runAmount}) ${message}`;
    document.getElementById("suiteTitle").innerHTML = `Suite Statistics (${filteredSuites.length}) ${message}`;
    document.getElementById("testTitle").innerHTML = `Test Statistics (${filteredTests.length}) ${message}`;
    document.getElementById("keywordTitle").innerHTML = `Keyword Statistics (${filteredKeywords.length}) ${message}`;
    document.getElementById("compareTitle").innerHTML = `Compare Statistics ${message}`;
    document.getElementById("tablesTitle").innerHTML = `Table Statistics (${runAmount}) ${message}`;
    // update filters based on data
    setup_runs_in_compare_selects();
    // the graphs reset the suite folder to All when they are updated (update_suite_folder_donut_graph),
    // so the suite select is built for All as well instead of for the folder that is about to go
    document.getElementById("suiteFolder").innerText = "All";
    setup_suites_in_suite_select();
    setup_suites_in_test_select();
    setup_testtags_in_select();
    setup_tests_in_select();
    setup_keywords_in_select();
    return true;
}

// function to remove milliseconds if needed
function remove_milliseconds(data) {
    if (settings.show.milliseconds) { return data; }

    return data.map(obj => {
        const rs = obj.run_start;
        const datetime = rs.slice(0, 19); // "YYYY-MM-DD HH:MM:SS"
        return {
            ...obj,
            run_start: datetime + get_tz_suffix(rs)
        };
    });
}

// function to remove timezone offset from run_start labels if disabled
function remove_timezones(data) {
    if (settings.show.timezones) { return data; }

    return data.map(obj => {
        const rs = obj.run_start;
        if (!get_tz_suffix(rs)) { return obj; }
        return {
            ...obj,
            run_start: rs.slice(0, -6)
        };
    });
}

// function to convert run_start timestamps from their stored timezone to the viewer's local timezone
function convert_timezone(data) {
    if (!settings.show.convertTimezone) { return data; }

    return data.map(obj => {
        const rs = obj.run_start;
        if (!get_tz_suffix(rs)) { return obj; }

        // Parse the run_start with its timezone offset
        const isoStr = rs.replace(" ", "T");
        const date = new Date(isoStr);
        if (isNaN(date.getTime())) { return obj; }

        // Format to viewer's local timezone: YYYY-MM-DD HH:MM:SS+HH:MM
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, "0");
        const day = String(date.getDate()).padStart(2, "0");
        const hours = String(date.getHours()).padStart(2, "0");
        const minutes = String(date.getMinutes()).padStart(2, "0");
        const seconds = String(date.getSeconds()).padStart(2, "0");
        // Compute the viewer's local timezone offset
        const tzOffset = -date.getTimezoneOffset();
        const tzSign = tzOffset >= 0 ? "+" : "-";
        const tzHours = String(Math.floor(Math.abs(tzOffset) / 60)).padStart(2, "0");
        const tzMins = String(Math.abs(tzOffset) % 60).padStart(2, "0");
        const localTz = `${tzSign}${tzHours}:${tzMins}`;
        // Preserve the full sub-second fractional part from the original string (e.g. ".123456").
        // Timezone offsets are always whole minutes, so the fractional seconds are unchanged by conversion.
        // Using the original string avoids JavaScript Date's 3-digit millisecond precision limit.
        const mainPart = rs.slice(0, -6); // strip the "+HH:MM" suffix
        const subSecond = mainPart.length > 19 ? mainPart.slice(19) : ""; // ".ffffff" or ""
        const localStr = `${year}-${month}-${day} ${hours}:${minutes}:${seconds}${subSecond}${localTz}`;

        return { ...obj, run_start: localStr };
    });
}

// The apply_* functions below hold the actual filter logic and take their selection as an
// argument instead of reading the DOM. The filter_* functions read the filter modal and call
// them, and compute_filter_option_availability reuses them to determine which filter options
// can still produce runs, so both paths always behave identically.
function apply_run_name_filter(runs, selectedRun) {
    if (!selectedRun || selectedRun === "All") { return runs; }
    return runs.filter(run => run.name === selectedRun);
}

// function to filter run data based on the runs (aka run name) filter
function filter_runs(runs) {
    if (selectedRunSetting != '') {
        document.getElementById("runs").value = selectedRunSetting
        selectedRunSetting = ''
    }
    return apply_run_name_filter(runs, document.getElementById("runs").value);
}

function apply_runtag_filter(runs, selectedTags, tagMode) {
    if (selectedTags.includes("All")) {
        return runs;
    }
    if (selectedTags.length === 0) {
        return [];
    }
    return runs.filter(run => {
        const runTags = run.tags.split(",");
        if (tagMode === "OR") { // Use OR logic: the run must contain at least one selected tag
            return selectedTags.some(selectedTag => runTags.includes(selectedTag));
        }
        if (tagMode === "NOT") { // Use NOT logic: the run must not contain any selected tag
            return !selectedTags.some(selectedTag => runTags.includes(selectedTag));
        }
        // Default AND logic: the run must contain all selected tags
        return selectedTags.every(selectedTag => runTags.includes(selectedTag));
    });
}

// function to filter run data based on the run tags filter
function filter_runtags(runs) {
    const tagElements = document.getElementById("runTag").getElementsByTagName("input");
    const tagModeEl = document.getElementById("tagMode");
    const tagMode = tagModeEl ? tagModeEl.value : "AND";

    if (selectedTagSetting != '') {
        for (const input of tagElements) {
            input.checked = false;
            if (input.value === selectedTagSetting) {
                input.checked = true;
            }
        }
        if (tagModeEl) tagModeEl.value = "AND";
        selectedTagSetting = ''
    }

    const selectedTags = Array.from(tagElements)
        .filter(tagElement => tagElement.checked)
        .map(tagElement => tagElement.value);
    return apply_runtag_filter(runs, selectedTags, tagMode);
}

function apply_custom_filter_dimension(runs, dimName, checkedValues, mode) {
    if (!checkedValues.size) { return []; }
    if (checkedValues.has("All")) { return runs; }
    return runs.filter(run => {
        const effectiveValue = get_custom_filter_value(run, dimName);
        if (mode === "NOT") { // Use NOT logic: the run must not have any of the selected values
            return !checkedValues.has(effectiveValue);
        }
        if (mode === "AND") { // Use AND logic: the run must have every selected value. A run holds
            // one value per key, so this only matches while a single value is selected
            return [...checkedValues].every(value => value === effectiveValue);
        }
        // Default OR logic: the run must have one of the selected values
        return checkedValues.has(effectiveValue);
    });
}

// filter run data based on active custom filters (one dropdown per dimension)
function filter_custom_filters(filteredRuns) {
    const dimensions = collect_custom_filter_dimensions();
    const hiddenCustomFilters = get_hidden_custom_filters();
    for (const dimName of Object.keys(dimensions)) {
        // hidden on this page also means not applied on this page
        if (hiddenCustomFilters.includes(dimName)) continue;
        const listEl = document.getElementById(`customFilter_${dimName}_List`);
        if (!listEl) continue;
        const checkedValues = new Set(
            Array.from(listEl.querySelectorAll("input:checked")).map(el => el.value)
        );
        const modeEl = document.getElementById(`customFilter_${dimName}_Mode`);
        const mode = modeEl ? modeEl.value : "OR";
        filteredRuns = apply_custom_filter_dimension(filteredRuns, dimName, checkedValues, mode);
    }
    return filteredRuns;
}

// custom_filters strings never change after the data is decoded, so the parsed result is
// the value of one custom filter dimension for a run, "None" when the run has no such key
function get_custom_filter_value(run, dimName) {
    const value = parse_custom_filters(run.custom_filters)[dimName];
    return value === undefined ? "None" : value;
}

// the runs never change after the data is decoded and about 8 places ask for the dimensions on every
// filter pass, so they are collected once; callers only read the result
let customFilterDimensionsCache = { runs: null, dimensions: null };

function collect_custom_filter_dimensions() {
    if (customFilterDimensionsCache.runs === runs) return customFilterDimensionsCache.dimensions;
    const dimensions = {};
    customFilterDimensionsCache = { runs, dimensions };
    for (const run of runs) {
        if (!run.custom_filters) continue;
        const parsed = parse_custom_filters(run.custom_filters);
        for (const [key, value] of Object.entries(parsed)) {
            if (!dimensions[key]) dimensions[key] = new Set();
            dimensions[key].add(value);
        }
    }
    return dimensions;
}

function apply_project_version_filter(runs, selectedProjectVersions) {
    if (!selectedProjectVersions.size) return [];
    if (selectedProjectVersions.has("All")) return runs;

    return runs.filter(run => selectedProjectVersions.has(get_project_version_value(run)));
}

// the project version of a run, "None" when the run has no version label
function get_project_version_value(run) {
    return run.project_version === null || run.project_version === undefined ? "None" : run.project_version;
}

// filter run data based on the project version filter
function filter_project_versions(runs) {
    const selectedProjectVersions = new Set(
        Array.from(
            document.querySelectorAll('#projectVersionList input[type="checkbox"]:checked')
        ).map(el => el.value)
    );
    return apply_project_version_filter(runs, selectedProjectVersions);
}

// the selected date range as {from, to} Date objects, or null when the range is incomplete.
// The pickers only carry minutes, so the "to" minute is included as a whole: a run started at
// 10:59:30 is inside a range that ends at 10:59, like it is inside the 10:00 bar of the histogram.
function build_date_range(fromDate, fromTime, toDate, toTime) {
    if (!fromDate || !fromTime || !toDate || !toTime) {
        return null;
    }
    // the ISO "T" form, which every browser parses as local time (Safari rejected a space)
    const from = new Date(`${fromDate}T${fromTime}:00`);
    const to = new Date(`${toDate}T${toTime}:59.999`);
    if (from > to) {
        return null;
    }
    return { from, to };
}

// The date a run started as the date filter sees it: when timezones are not converted, the
// offset is stripped so the run_start is a plain wall-clock time matching the date picker
// values (which are also wall-clock). Not the parse_run_start() of common.js, which keeps the
// offset - every module ends up in one script, so the names may not clash either.
function get_run_start_date(run) {
    let rs = run.run_start.replace(" ", "T");
    if (!settings.show.convertTimezone) {
        rs = strip_tz_suffix(rs);
    }
    return new Date(rs);
}
function apply_date_filter(runs, fromDateTime, toDateTime) {
    return runs.filter(run => {
        const runStart = get_run_start_date(run);
        return runStart >= fromDateTime && runStart <= toDateTime;
    });
}

// function to filter the run data based on the selected date range
function filter_dates(runs) {
    const fromDate = document.getElementById("fromDate").value;
    const fromTime = document.getElementById("fromTime").value;
    const toDate = document.getElementById("toDate").value;
    const toTime = document.getElementById("toTime").value;
    if (!fromDate || !fromTime || !toDate || !toTime) {
        return runs;
    }
    const dateRange = build_date_range(fromDate, fromTime, toDate, toTime);
    if (!dateRange) { // build_date_range only rejects a complete range when from is later than to
        add_alert("Filter error: the selected from date + time is later than the selected to date + time, so the date filter is not applied.", "warning");
        return runs;
    }
    return apply_date_filter(runs, dateRange.from, dateRange.to);
}

// function to filter the amount of runs based on the filter
// the amount is applied per project (every project_* run tag and the run name, see
// get_run_projects) and not on the combined run list: a run is kept when it is one of
// the last X runs of at least one of its projects, so a project with a lower run
// frequency never disappears behind the runs of a busier project (issue #347)
function filter_amount(filteredRuns) {
    var selectedAmount = document.getElementById("amount").value;
    // Handle weird selectedAmountValues:
    if (selectedAmount == "") {
        document.getElementById("amount").value = 10;
        selectedAmount = document.getElementById("amount").value;
    }
    if (selectedAmount > runs.length) {
        document.getElementById("amount").value = runs.length;
        selectedAmount = document.getElementById("amount").value;
    }
    if (selectedAmount < 0) {
        document.getElementById("amount").value = 0;
        selectedAmount = document.getElementById("amount").value;
    }
    if (selectedAmount.includes(",")) {
        document.getElementById("amount").value = selectedAmount.split(",")[0];
        selectedAmount = document.getElementById("amount").value;
    }
    if (selectedAmount.includes(".")) {
        document.getElementById("amount").value = selectedAmount.split(".")[0];
        selectedAmount = document.getElementById("amount").value;
    }
    filteredAmount = filteredRuns.length
    if (selectedAmount == 0) { return [] }
    // collect the indexes of the last X runs of every project, the indexes keep the
    // original (chronological) order of filteredRuns and de-duplicate runs that belong
    // to more than one project (a run always has a name project next to its tags)
    const runIndexesByProject = new Map();
    filteredRuns.forEach((run, index) => {
        for (const project of get_run_projects(run)) {
            if (!runIndexesByProject.has(project)) runIndexesByProject.set(project, []);
            runIndexesByProject.get(project).push(index);
        }
    });
    const keptIndexes = new Set();
    for (const indexes of runIndexesByProject.values()) {
        for (const index of indexes.slice(- selectedAmount)) keptIndexes.add(index);
    }
    return filteredRuns.filter((_, index) => keptIndexes.has(index));
}

function apply_metadata_filter(filteredRuns, selectedMetadata) {
    if (selectedMetadata == '' || selectedMetadata == 'All' || selectedMetadata == undefined) return filteredRuns;
    // the whole item, so "Env: prod" does not also match "Env: production"
    return filteredRuns.filter(run => parse_metadata_items(run.metadata).includes(selectedMetadata));
}

// function to filter the runs based on the selected metadata key:value pair
function filter_metadata(filteredRuns) {
    return apply_metadata_filter(filteredRuns, document.getElementById("metadata").value);
}

// function to filter suites/tests/keywords based on the already filtered runs
let filterDataRunsCache = { runs: null, runStarts: null };

function filter_data(data) {
    const stored_run_start = (row) => row.raw_run_start ?? row.run_start;
    if (filterDataRunsCache.runs !== filteredRuns) {
        filterDataRunsCache = { runs: filteredRuns, runStarts: new Set(filteredRuns.map(stored_run_start)) };
    }
    const validRunStarts = filterDataRunsCache.runStarts;
    let filteredData = data.filter(v => validRunStarts.has(stored_run_start(v)));
    if (filteredData.length > 0 && "owner" in filteredData[0]) {
        const libraries = settings.libraries || {};
        filteredData = filteredData.filter(item => {
            // if item has no owner, keep it
            if (!item.owner) return true;
            // if owner not in settings.libraries, assume enabled
            if (!(item.owner in libraries)) return true;
            // otherwise, include only if library is enabled
            return libraries[item.owner];
        });
    }
    return filteredData;
}

export {
    apply_custom_filter_dimension,
    apply_custom_filter_visibility,
    apply_date_filter,
    apply_metadata_filter,
    apply_project_version_filter,
    apply_run_name_filter,
    apply_runtag_filter,
    build_date_range,
    filter_data,
    collect_custom_filter_dimensions,
    convert_timezone,
    dashboardPages,
    get_active_page,
    get_custom_filter_value,
    get_hidden_custom_filters,
    get_project_version_value,
    get_run_start_date,
    get_transformed_data,
    remove_milliseconds,
    remove_timezones,
    setup_filtered_data_and_filters,
    sort_wall_clock,
};
