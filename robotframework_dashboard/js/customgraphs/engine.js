import { strip_tz_suffix, parse_test_tags, parse_metadata_items, parse_custom_filters } from "../common.js";
import { get_custom_graph_field, get_custom_graph_agg, CUSTOM_GRAPH_STATUS_LABELS } from "./fields.js";
import { get_custom_graph_regex_problem } from "./spec.js";

const CUSTOM_GRAPH_MAX_SERIES = 10;
// a heatmap draws its series as rows, so it can show many more of them than lines or bars
const CUSTOM_GRAPH_MAX_HEATMAP_ROWS = 50;
const CUSTOM_GRAPH_STATUS_ORDER = ["passed", "failed", "skipped"];
// the entries a hover details list shows, and the length a failure message is cut to
const CUSTOM_GRAPH_MAX_DETAIL_ITEMS = 10;
const CUSTOM_GRAPH_MAX_DETAIL_MESSAGE = 120;
// group keys for rows without a value; they start with a character no real value has, so a test
// tagged "(no tags)" never lands in the group of untagged tests
const CUSTOM_GRAPH_EMPTY_KEYS = { empty: "\u0000empty", none: "\u0000none", noTags: "\u0000notags" };
const CUSTOM_GRAPH_DETAILS_STATUS_LABELS = { ...CUSTOM_GRAPH_STATUS_LABELS, empty: "No tests" };
const CUSTOM_GRAPH_EMPTY_LABELS = {
    [CUSTOM_GRAPH_EMPTY_KEYS.empty]: "(empty)",
    [CUSTOM_GRAPH_EMPTY_KEYS.none]: "(none)",
    [CUSTOM_GRAPH_EMPTY_KEYS.noTags]: "(no tags)",
};

// keyed by the source array: the filter pipeline hands over new arrays on every filter change,
// so the rows are only rebuilt then and are shared by all custom graphs in between
const customGraphRowCache = new WeakMap();

function is_custom_graph_sum_agg(aggKey) {
    return !!get_custom_graph_agg(aggKey)?.sums;
}

function get_custom_graph_key_label(key) {
    return CUSTOM_GRAPH_EMPTY_LABELS[key] ?? key;
}

// metadata items are "Key: value" strings, split on the first colon so a value can hold one too
function parse_custom_graph_metadata(value) {
    const result = {};
    for (const item of parse_metadata_items(value)) {
        const separator = item.indexOf(":");
        if (separator > 0) result[item.slice(0, separator).trim()] = item.slice(separator + 1).trim();
    }
    return result;
}

function get_custom_graph_parent(fullName) {
    const name = String(fullName ?? "");
    const separator = name.lastIndexOf(".");
    return separator > 0 ? name.slice(0, separator) : "";
}

function to_custom_graph_number(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
}

// tests store the rebot --merge history as a JSON list of attempts ("" when the test ran once),
// like parse_test_attempts in graph_data/helpers.js, which is not imported to keep this module DOM free
function count_custom_graph_attempts(value) {
    if (!value) return 1;
    try {
        const attempts = JSON.parse(value);
        return Array.isArray(attempts) && attempts.length > 0 ? attempts.length : 1;
    } catch {
        return 1;
    }
}

// the overall status of a row; runs, suites and keywords carry counts, tests carry 0/1 flags
function get_custom_graph_row_status(row) {
    if (row.failed > 0) return "failed";
    if (row.skipped > 0 && row.passed === 0) return "skipped";
    return "passed";
}

// options.suitePaths: the "test" field is the full name instead of the name
function build_custom_graph_rows(source, data, options = {}) {
    const runsByStart = new Map((data.runs || []).map(run => [run.run_start, run]));
    return (data[source] || []).map(item => {
        const run = source === "runs" ? item : runsByStart.get(item.run_start);
        const row = {
            run: item.run_start,
            runItem: run || item,
            run_date: strip_tz_suffix(String(item.run_start ?? "")),
            run_name: run?.name ?? "",
            run_tags: parse_test_tags(run?.tags),
            project_version: run?.project_version || "",
            metadata: parse_custom_graph_metadata(run?.metadata),
            custom_filters: parse_custom_filters(run?.custom_filters),
        };
        if (source !== "exceptions") {
            row.passed = to_custom_graph_number(item.passed);
            row.failed = to_custom_graph_number(item.failed);
            row.skipped = to_custom_graph_number(item.skipped);
            row.status = get_custom_graph_row_status(row);
        }
        if (source === "runs") {
            row.total = to_custom_graph_number(item.total);
            row.elapsed_s = to_custom_graph_number(item.elapsed_s);
        } else if (source === "suites") {
            row.id = item.id ?? "";
            row.name = item.name ?? "";
            row.full_name = item.full_name ?? "";
            row.parent = get_custom_graph_parent(item.full_name);
            row.total = to_custom_graph_number(item.total);
            row.elapsed_s = to_custom_graph_number(item.elapsed_s);
        } else if (source === "tests") {
            row.id = item.id ?? "";
            row.name = item.name ?? "";
            row.full_name = item.full_name ?? "";
            row.test = options.suitePaths ? row.full_name : row.name;
            row.suite = get_custom_graph_parent(item.full_name);
            row.tags = parse_test_tags(item.tags);
            row.message = item.message ?? "";
            row.elapsed_s = to_custom_graph_number(item.elapsed_s);
            row.attempts = count_custom_graph_attempts(item.attempts);
        } else if (source === "keywords") {
            row.name = item.name ?? "";
            row.library = item.owner ?? "";
            row.times_run = to_custom_graph_number(item.times_run);
            row.total_time_s = to_custom_graph_number(item.total_time_s);
            row.average_time_s = to_custom_graph_number(item.average_time_s);
            row.min_time_s = to_custom_graph_number(item.min_time_s);
            row.max_time_s = to_custom_graph_number(item.max_time_s);
        } else if (source === "exceptions") {
            row.message = item.message ?? "";
            row.amount = to_custom_graph_number(item.amount);
        }
        return row;
    });
}

function get_custom_graph_rows(source, data, options = {}) {
    const items = data[source] || [];
    const suitePaths = options.suitePaths === true;
    const cached = customGraphRowCache.get(items);
    if (cached && cached.runs === data.runs && cached.suitePaths === suitePaths) return cached.rows;
    const rows = build_custom_graph_rows(source, data, { suitePaths });
    customGraphRowCache.set(items, { runs: data.runs, suitePaths, rows });
    return rows;
}

function cap_custom_graph_list(values) {
    const list = [...values];
    if (list.length <= CUSTOM_GRAPH_MAX_DETAIL_ITEMS) return list;
    return [...list.slice(0, CUSTOM_GRAPH_MAX_DETAIL_ITEMS), `… ${list.length - CUSTOM_GRAPH_MAX_DETAIL_ITEMS} more`];
}

function shorten_custom_graph_text(text) {
    const value = String(text ?? "").replace(/\s+/g, " ").trim();
    return value.length > CUSTOM_GRAPH_MAX_DETAIL_MESSAGE ? `${value.slice(0, CUSTOM_GRAPH_MAX_DETAIL_MESSAGE)}…` : value;
}

function format_custom_graph_failed_test(row) {
    const message = shorten_custom_graph_text(row.message);
    return message ? `${row.test}: ${message}` : row.test;
}

// a failed suite fails its parents too, so only the deepest failed suites are listed
function get_custom_graph_deepest_suites(names) {
    const unique = [...new Set(names)];
    return unique.filter(name => !unique.some(other => other.startsWith(`${name}.`)));
}

// the failed suites and tests of every run, for the hover details of values whose own rows are
// not suites or tests
function get_custom_graph_run_failures(data, options) {
    const failures = new Map();
    const get = (run) => {
        if (!failures.has(run)) failures.set(run, { suites: [], tests: [] });
        return failures.get(run);
    };
    for (const row of get_custom_graph_rows("suites", data, options)) {
        if (row.failed > 0) get(row.run).suites.push(row.full_name);
    }
    for (const entry of failures.values()) entry.suites = get_custom_graph_deepest_suites(entry.suites);
    for (const row of get_custom_graph_rows("tests", data, options)) {
        if (row.failed > 0) get(row.run).tests.push(row);
    }
    return failures;
}

function create_custom_graph_details_cell() {
    return { passed: 0, failed: 0, skipped: 0, runs: new Map(), tests: [], suites: [], status: null };
}

// status is the status of a status group: the "failed" bar of a run only counts its failures.
// metric is given on the cell of a value: every run in it gets a cell of its own, with the
// metric of only that run, for the hover details per run in the run picker
function add_to_custom_graph_details_cell(cell, row, weight, status, source, metric = null) {
    if (!cell.runs.has(row.run)) {
        cell.runs.set(row.run, {
            item: row.runItem,
            cell: metric ? create_custom_graph_details_cell() : null,
            accumulator: metric ? create_custom_graph_accumulator(metric) : null,
        });
    }
    const runEntry = cell.runs.get(row.run);
    if (runEntry.cell) {
        add_to_custom_graph_details_cell(runEntry.cell, row, weight, status, source);
        runEntry.accumulator.add(row, weight, status);
    }
    cell.status = status;
    if (source === "exceptions") return;
    for (const column of CUSTOM_GRAPH_STATUS_ORDER) {
        if (status && status !== column) continue;
        cell[column] += row[column];
    }
    // with tests or suites as the source a value lists its own failed rows, so the graph's
    // filters narrow the lists down too
    if (row.failed > 0 && (!status || status === "failed")) {
        if (source === "tests") cell.tests.push(row);
        if (source === "suites") cell.suites.push(row.full_name);
    }
}

function get_custom_graph_details_status(counts) {
    if (counts.failed > 0) return "failed";
    if (counts.passed > 0) return "passed";
    if (counts.skipped > 0) return "skipped";
    return "empty";
}

// the hover details of one value: { status, passed, failed, skipped, runCount, lists, byRun }, with
// lists holding the lines of every list detail asked for; null when no rows fall in the value.
// A value of several runs has byRun: per run start { value, details } of only that run, value
// left out on percentages (a share of the column means nothing for one run)
function finish_custom_graph_details_cell(cell, details, source, runLabel, runFailures, percent = false) {
    if (!cell) return null;
    const hasStatus = source !== "exceptions";
    const runs = [...cell.runs.keys()].sort();
    const result = { runCount: runs.length, lists: {} };
    if (hasStatus && details.includes("status")) {
        Object.assign(result, {
            status: get_custom_graph_details_status(cell),
            passed: cell.passed,
            failed: cell.failed,
            skipped: cell.skipped,
        });
    }
    if (details.includes("runs")) {
        result.lists.runs = cap_custom_graph_list(runs.map(run => {
            const { item, cell: runCell } = cell.runs.get(run);
            const label = String(runLabel(item) ?? run);
            const date = strip_tz_suffix(String(run));
            const name = label === String(run) || label === date ? date : `${label} (${date})`;
            return hasStatus ? `${name}: ${CUSTOM_GRAPH_DETAILS_STATUS_LABELS[get_custom_graph_details_status(runCell)]}` : name;
        }));
    }
    // the passed or skipped part of a status split has no failures to list
    const listFailures = !cell.status || cell.status === "failed";
    if (details.includes("failed_suites")) {
        let suites = [];
        if (listFailures && source === "suites") suites = get_custom_graph_deepest_suites(cell.suites);
        else if (listFailures && source === "tests") suites = get_custom_graph_deepest_suites(cell.tests.map(row => row.suite));
        else if (listFailures) suites = get_custom_graph_deepest_suites(runs.flatMap(run => runFailures.get(run)?.suites ?? []));
        result.lists.failed_suites = cap_custom_graph_list(suites);
    }
    if (details.includes("failed_tests")) {
        let tests = [];
        if (listFailures) tests = source === "tests" ? cell.tests : runs.flatMap(run => runFailures.get(run)?.tests ?? []);
        result.lists.failed_tests = cap_custom_graph_list(new Set(tests.map(format_custom_graph_failed_test)));
    }
    // a run cell has no cells per run itself; a value of one run never opens the run picker
    if (runs.length > 1 && cell.runs.get(runs[0]).cell) {
        const runDetails = details.filter(detail => detail !== "runs");
        result.byRun = Object.fromEntries(runs.map(run => {
            const { cell: runCell, accumulator } = cell.runs.get(run);
            return [run, {
                ...(!percent && { value: round_custom_graph_value(accumulator.value()) }),
                details: finish_custom_graph_details_cell(runCell, runDetails, source, runLabel, runFailures),
            }];
        }));
    }
    return result;
}

function format_custom_graph_datetime(date) {
    const pad = (value) => String(value).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

// returns a predicate for one where-condition, or null when the condition is incomplete
// (the builder adds empty rows that should not filter anything until they are filled in)
function compile_custom_graph_condition(condition, source, now) {
    const field = get_custom_graph_field(source, condition.field);
    const target = condition.value;
    if (!field || target === undefined || target === null || String(target).trim() === "") return null;
    if (field.type === "kv" && !condition.key) return null;
    const text = String(target).trim();
    const lower = text.toLowerCase();
    const key = field.key;
    switch (field.type) {
        case "string":
        case "kv": {
            const read = field.type === "kv"
                ? (row) => row[key][condition.key]
                : (row) => row[key];
            if (condition.op === "matches") {
                if (get_custom_graph_regex_problem(text)) return null;
                const regex = new RegExp(text, "i");
                return (row) => regex.test(String(read(row) ?? ""));
            }
            return {
                is: (row) => String(read(row) ?? "") === text,
                is_not: (row) => String(read(row) ?? "") !== text,
                contains: (row) => String(read(row) ?? "").toLowerCase().includes(lower),
                not_contains: (row) => !String(read(row) ?? "").toLowerCase().includes(lower),
            }[condition.op] ?? null;
        }
        case "number":
        case "duration": {
            const number = Number(text);
            if (!Number.isFinite(number)) return null;
            return {
                eq: (row) => row[key] === number,
                neq: (row) => row[key] !== number,
                gt: (row) => row[key] > number,
                gte: (row) => row[key] >= number,
                lt: (row) => row[key] < number,
                lte: (row) => row[key] <= number,
            }[condition.op] ?? null;
        }
        case "status":
            return {
                is: (row) => row.status === lower,
                is_not: (row) => row.status !== lower,
            }[condition.op] ?? null;
        case "tags":
            return {
                has: (row) => row[key].includes(text),
                has_not: (row) => !row[key].includes(text),
                contains: (row) => row[key].some(tag => tag.toLowerCase().includes(lower)),
            }[condition.op] ?? null;
        case "datetime": {
            if (condition.op === "last_days") {
                const days = Number(text);
                if (!Number.isFinite(days)) return null;
                const cutoff = format_custom_graph_datetime(new Date(now.getTime() - days * 86400000));
                return (row) => row[key] >= cutoff;
            }
            return {
                after: (row) => row[key] >= text,
                before: (row) => row[key] < text,
            }[condition.op] ?? null;
        }
        default:
            return null;
    }
}

function get_custom_graph_date_bucket(dateTime, bucket) {
    const day = dateTime.slice(0, 10);
    if (bucket === "month") return day.slice(0, 7);
    if (bucket === "week") {
        const date = new Date(`${day}T00:00:00`);
        if (Number.isNaN(date.getTime())) return day;
        date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
        return format_custom_graph_datetime(date).slice(0, 10);
    }
    return day;
}

// every group a row falls into, with the weight it counts for: a row with several tags lands in
// every tag group, and a status group on a run/suite/keyword row is weighted by its counts. A
// status group also carries its status, so the accumulators only count that status of the row.
// A row whose counts are all 0 (a run without tests) has no status and falls in no status group
function get_custom_graph_group_values(group, row, field) {
    if (!group || !field) return [{ key: "", weight: 1, status: null }];
    const value = row[field.key];
    switch (field.type) {
        case "run":
            return [{ key: value, weight: 1 }];
        case "datetime":
            return [{ key: get_custom_graph_date_bucket(value, group.bucket), weight: 1 }];
        case "status":
            return CUSTOM_GRAPH_STATUS_ORDER
                .filter(status => row[status] > 0)
                .map(status => ({ key: status, weight: row[status], status }));
        case "tags":
            return value.length > 0
                ? value.map(tag => ({ key: tag, weight: 1 }))
                : [{ key: CUSTOM_GRAPH_EMPTY_KEYS.noTags, weight: 1 }];
        case "kv": {
            const kvValue = value[group.key];
            return [{ key: kvValue === undefined || kvValue === "" ? CUSTOM_GRAPH_EMPTY_KEYS.none : kvValue, weight: 1 }];
        }
        default:
            return [{ key: value === "" || value === undefined ? CUSTOM_GRAPH_EMPTY_KEYS.empty : String(value), weight: 1 }];
    }
}

function get_custom_graph_percentile(sortedValues, percentile) {
    if (sortedValues.length === 0) return null;
    const index = Math.max(0, Math.ceil((percentile / 100) * sortedValues.length) - 1);
    return sortedValues[index];
}

function create_custom_graph_accumulator(metric) {
    const field = metric.field;
    switch (metric.agg) {
        case "count": {
            let total = 0;
            return { add: (row, weight) => { total += weight; }, value: () => total };
        }
        case "sum":
        case "avg":
        case "min":
        case "max":
        case "median":
        case "p90":
        case "p95": {
            const values = [];
            return {
                add: (row) => { values.push(row[field]); },
                value: () => {
                    if (values.length === 0) return metric.agg === "sum" ? 0 : null;
                    if (metric.agg === "sum") return values.reduce((a, b) => a + b, 0);
                    if (metric.agg === "avg") return values.reduce((a, b) => a + b, 0) / values.length;
                    if (metric.agg === "min") return values.reduce((a, b) => a < b ? a : b);
                    if (metric.agg === "max") return values.reduce((a, b) => a > b ? a : b);
                    const sorted = [...values].sort((a, b) => a - b);
                    if (metric.agg === "median") {
                        const middle = Math.floor(sorted.length / 2);
                        return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
                    }
                    return get_custom_graph_percentile(sorted, metric.agg === "p90" ? 90 : 95);
                },
            };
        }
        case "distinct": {
            const seen = new Set();
            return {
                add: (row) => {
                    const value = row[field];
                    seen.add(Array.isArray(value) ? value.join(",") : String(value ?? ""));
                },
                value: () => seen.size,
            };
        }
        case "pass_rate": {
            let passed = 0, total = 0;
            return {
                add: (row) => {
                    passed += row.passed;
                    total += row.passed + row.failed + (metric.ignoreSkips ? 0 : row.skipped);
                },
                value: () => total > 0 ? (passed / total) * 100 : null,
            };
        }
        case "pass_count":
        case "fail_count":
        case "skip_count": {
            // in a status group only the count of that status belongs to the group: the "passed"
            // group of a run with 2 failures has 0 failures
            const column = { pass_count: "passed", fail_count: "failed", skip_count: "skipped" }[metric.agg];
            let total = 0;
            return {
                add: (row, weight, status) => { if (!status || status === column) total += row[column]; },
                value: () => total,
            };
        }
        case "flips": {
            // a flip is a pass <-> fail change of the same item between consecutive runs;
            // skips are left out so a skipped run in between does not count as two flips
            const histories = new Map();
            return {
                add: (row) => {
                    if (row.status === "skipped") return;
                    const entity = row.full_name || row.name || "";
                    if (!histories.has(entity)) histories.set(entity, []);
                    histories.get(entity).push([row.run_date, row.status]);
                },
                value: () => {
                    let flips = 0;
                    for (const history of histories.values()) {
                        history.sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
                        for (let i = 1; i < history.length; i++) {
                            if (history[i][1] !== history[i - 1][1]) flips++;
                        }
                    }
                    return flips;
                },
            };
        }
        default:
            return { add: () => {}, value: () => null };
    }
}

function round_custom_graph_value(value) {
    if (value === null || value === undefined) return null;
    return Math.round(value * 100) / 100;
}

function get_custom_graph_value_type(spec) {
    const agg = spec.metric.agg;
    if (agg === "pass_rate" || spec.viz?.percent) return "percent";
    if (!get_custom_graph_agg(agg)?.needs || agg === "distinct") return "count";
    return get_custom_graph_field(spec.source, spec.metric.field)?.type === "duration" ? "duration" : "number";
}

function get_custom_graph_metric_label(spec) {
    const agg = get_custom_graph_agg(spec.metric.agg);
    if (!agg) return "";
    if (!agg.needs) return agg.label;
    const field = get_custom_graph_field(spec.source, spec.metric.field);
    return field ? `${agg.label} ${field.label.toLowerCase()}` : agg.label;
}

function get_custom_graph_x_kind(spec) {
    const field = spec.x ? get_custom_graph_field(spec.source, spec.x.field) : null;
    if (!field) return "none";
    if (field.type === "run") return "run";
    if (field.type === "datetime") return "time";
    return "category";
}

function order_custom_graph_keys(keys, totals, order, chronological, limit) {
    let ordered;
    if (order === "value_desc" || (order === "auto" && !chronological)) {
        ordered = [...keys].sort((a, b) => totals.get(b) - totals.get(a));
    } else if (order === "value_asc") {
        ordered = [...keys].sort((a, b) => totals.get(a) - totals.get(b));
    } else if (order === "label") {
        ordered = [...keys].sort((a, b) => String(get_custom_graph_key_label(a)).localeCompare(String(get_custom_graph_key_label(b)), undefined, { numeric: true }));
    } else {
        ordered = [...keys].sort((a, b) => {
            const left = strip_tz_suffix(String(a));
            const right = strip_tz_suffix(String(b));
            return left < right ? -1 : left > right ? 1 : 0;
        });
    }
    if (!limit || limit <= 0 || ordered.length <= limit) return ordered;
    // a time axis keeps the most recent values, a ranking keeps the top
    return chronological && order === "auto" ? ordered.slice(-limit) : ordered.slice(0, limit);
}

// the value a column or series is ranked on: the total for values that add up, otherwise the mean
// of its values (a sum of averages or percentiles means nothing)
function create_custom_graph_score(sums) {
    let total = 0, count = 0;
    return {
        add: (value) => { if (value !== null) { total += value; count++; } },
        value: () => sums ? total : count > 0 ? total / count : 0,
    };
}

// runs a validated panel spec against the data ({ runs, suites, tests, keywords, exceptions })
// and returns the result table every visualization is built from; options.rowFilter is an extra
// predicate on the normalized rows (the section filters, which live in the DOM)
function run_custom_graph_query(spec, data, options = {}) {
    const source = spec.source;
    const now = options.now || new Date();
    const runLabel = options.runLabel || ((run) => run.run_start);
    const rowFilter = options.rowFilter || null;
    const predicates = (spec.where || [])
        .map(condition => compile_custom_graph_condition(condition, source, now))
        .filter(Boolean);
    const xField = spec.x ? get_custom_graph_field(source, spec.x.field) : null;
    const seriesField = spec.series ? get_custom_graph_field(source, spec.series.field) : null;
    const xKind = get_custom_graph_x_kind(spec);
    const sums = is_custom_graph_sum_agg(spec.metric.agg);

    const cells = new Map();
    // the runs behind every cell, keyed like cells: run start -> the id of its one suite or test
    // in the cell ("" for other sources or when the run has several), to open the log there
    const cellRuns = new Map();
    const runLabels = new Map();
    const details = spec.viz?.details ?? [];
    // the hover details behind every cell, keyed like cells; only collected when asked for
    const cellDetails = details.length > 0 ? new Map() : null;
    let rowCount = 0;
    for (const row of get_custom_graph_rows(source, data, { suitePaths: options.suitePaths })) {
        if (!predicates.every(predicate => predicate(row))) continue;
        if (rowFilter && !rowFilter(row)) continue;
        rowCount++;
        if (xKind === "run" && !runLabels.has(row.run)) runLabels.set(row.run, runLabel(row.runItem));
        for (const xGroup of get_custom_graph_group_values(spec.x, row, xField)) {
            if (!cells.has(xGroup.key)) {
                cells.set(xGroup.key, new Map());
                cellRuns.set(xGroup.key, new Map());
                cellDetails?.set(xGroup.key, new Map());
            }
            const column = cells.get(xGroup.key);
            const columnRuns = cellRuns.get(xGroup.key);
            const columnDetails = cellDetails?.get(xGroup.key);
            for (const seriesGroup of get_custom_graph_group_values(spec.series, row, seriesField)) {
                if (!column.has(seriesGroup.key)) {
                    column.set(seriesGroup.key, create_custom_graph_accumulator(spec.metric));
                    columnRuns.set(seriesGroup.key, new Map());
                    columnDetails?.set(seriesGroup.key, create_custom_graph_details_cell());
                }
                const status = xGroup.status ?? seriesGroup.status ?? null;
                const weight = xGroup.weight * seriesGroup.weight;
                column.get(seriesGroup.key).add(row, weight, status);
                if (columnDetails) add_to_custom_graph_details_cell(columnDetails.get(seriesGroup.key), row, weight, status, source, spec.metric);
                const runs = columnRuns.get(seriesGroup.key);
                const id = row.id ?? "";
                runs.set(row.run, runs.has(row.run) && runs.get(row.run) !== id ? "" : id);
            }
        }
    }

    const values = new Map();
    const xTotals = new Map();
    const seriesScores = new Map();
    for (const [xKey, column] of cells) {
        const columnValues = new Map();
        const xScore = create_custom_graph_score(sums);
        for (const [seriesKey, accumulator] of column) {
            const value = round_custom_graph_value(accumulator.value());
            columnValues.set(seriesKey, value);
            xScore.add(value);
            if (!seriesScores.has(seriesKey)) seriesScores.set(seriesKey, create_custom_graph_score(sums));
            seriesScores.get(seriesKey).add(value);
        }
        values.set(xKey, columnValues);
        xTotals.set(xKey, xScore.value());
    }
    const seriesTotals = new Map([...seriesScores].map(([key, score]) => [key, score.value()]));

    const chronological = xKind === "run" || xKind === "time";
    const order = spec.order || "auto";
    let candidateKeys = [...cells.keys()];
    // a "most failed" style ranking should not be padded with items that never failed
    if (sums && (order === "value_desc" || (order === "auto" && !chronological))) {
        candidateKeys = candidateKeys.filter(key => xTotals.get(key) > 0);
    }
    const xKeys = order_custom_graph_keys(candidateKeys, xTotals, order, chronological, spec.limit);
    // inverting only flips how the values are shown, the limit keeps the same values
    if (spec.invertOrder) xKeys.reverse();

    const heatmap = spec.viz?.type === "heatmap";
    let seriesKeys;
    if (seriesField?.type === "status") {
        seriesKeys = CUSTOM_GRAPH_STATUS_ORDER;
    } else {
        seriesKeys = [...seriesTotals.keys()].sort((a, b) => seriesTotals.get(b) - seriesTotals.get(a));
    }
    // rows of only zeros would bury the few rows with failures in a failure heatmap
    if (heatmap && sums) {
        seriesKeys = seriesKeys.filter(key => seriesTotals.get(key) > 0);
    }
    const maxSeries = heatmap ? CUSTOM_GRAPH_MAX_HEATMAP_ROWS : CUSTOM_GRAPH_MAX_SERIES;
    const hiddenSeries = Math.max(0, seriesKeys.length - maxSeries);
    seriesKeys = seriesKeys.slice(0, maxSeries);

    const emptyValue = sums ? 0 : null;
    const runFailures = details.includes("failed_suites") || details.includes("failed_tests")
        ? get_custom_graph_run_failures(data, { suitePaths: options.suitePaths }) : null;
    const series = seriesKeys.map(seriesKey => ({
        key: seriesKey,
        label: !seriesField
            ? get_custom_graph_metric_label(spec)
            : seriesField.type === "status" ? CUSTOM_GRAPH_STATUS_LABELS[seriesKey] : get_custom_graph_key_label(seriesKey),
        status: seriesField?.type === "status" ? seriesKey : null,
        values: xKeys.map(xKey => values.get(xKey)?.get(seriesKey) ?? emptyValue),
        // per column the runs behind the value, in data order: [{ runStart, id }]
        runs: xKeys.map(xKey => [...(cellRuns.get(xKey)?.get(seriesKey) ?? [])].map(([runStart, id]) => ({ runStart, id }))),
        // per column the hover details of the value, only when the spec asks for them
        ...(cellDetails && {
            details: xKeys.map(xKey => finish_custom_graph_details_cell(cellDetails.get(xKey)?.get(seriesKey), details, source, runLabel, runFailures, spec.viz?.percent === true)),
        }),
    }));

    if (spec.viz?.percent) {
        xKeys.forEach((_, index) => {
            const total = series.reduce((sum, item) => sum + (item.values[index] ?? 0), 0);
            series.forEach(item => {
                item.values[index] = total > 0 ? round_custom_graph_value(((item.values[index] ?? 0) / total) * 100) : 0;
            });
        });
    }

    return {
        xKind,
        x: xKeys,
        xLabels: xKeys.map(xKey => {
            if (xKind === "run") return runLabels.get(xKey) ?? xKey;
            if (xKind === "none") return "All";
            if (xField?.type === "status") return CUSTOM_GRAPH_STATUS_LABELS[xKey] ?? xKey;
            return get_custom_graph_key_label(xKey);
        }),
        series,
        meta: {
            rowCount,
            hiddenSeries,
            valueType: get_custom_graph_value_type(spec),
            metricLabel: get_custom_graph_metric_label(spec),
        },
    };
}

export {
    CUSTOM_GRAPH_DETAILS_STATUS_LABELS,
    run_custom_graph_query,
    get_custom_graph_rows,
    get_custom_graph_metric_label,
    get_custom_graph_x_kind,
    parse_custom_graph_metadata,
};
