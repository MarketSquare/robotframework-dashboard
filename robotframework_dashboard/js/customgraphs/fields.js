// field catalog for the custom graphs: which fields each source offers, what type they are,
// and which filter operators / aggregations / groupings that type allows
import { t } from "../i18n/i18n.js";

// counts: a row carries passed/failed/skipped counts (a run, suite or keyword summed over its
// tests or calls) instead of the 0/1 flags of a single test
const CUSTOM_GRAPH_SOURCES = [
    { key: "runs", labelKey: "graphSources.runs", counts: true },
    { key: "suites", labelKey: "graphSources.suites", counts: true },
    { key: "tests", labelKey: "graphSources.tests" },
    { key: "keywords", labelKey: "graphSources.keywords", counts: true },
    { key: "exceptions", labelKey: "graphSources.exceptions" },
];

// joined from the parent run on every source, so every source can be filtered and grouped by them
const CUSTOM_GRAPH_RUN_FIELDS = [
    { key: "run", labelKey: "graphFields.run", type: "run" },
    { key: "run_date", labelKey: "graphFields.runDate", type: "datetime" },
    { key: "run_name", labelKey: "graphFields.runName", type: "string" },
    { key: "run_tags", labelKey: "graphFields.runTags", type: "tags" },
    { key: "project_version", labelKey: "graphFields.projectVersion", type: "string" },
    { key: "metadata", labelKey: "graphFields.metadata", type: "kv" },
    { key: "custom_filters", labelKey: "graphFields.customFilter", type: "kv" },
];

const CUSTOM_GRAPH_STATUS_FIELDS = [
    { key: "status", labelKey: "graphFields.status", type: "status" },
    { key: "passed", labelKey: "graphFields.passed", type: "number" },
    { key: "failed", labelKey: "graphFields.failed", type: "number" },
    { key: "skipped", labelKey: "graphFields.skipped", type: "number" },
];

const CUSTOM_GRAPH_SOURCE_FIELDS = {
    runs: [
        ...CUSTOM_GRAPH_STATUS_FIELDS,
        { key: "total", labelKey: "graphFields.total", type: "number" },
        { key: "elapsed_s", labelKey: "graphFields.duration", type: "duration" },
    ],
    suites: [
        { key: "name", labelKey: "graphFields.suiteName", type: "string" },
        { key: "full_name", labelKey: "graphFields.suiteFullName", type: "string" },
        { key: "parent", labelKey: "graphFields.parentSuite", type: "string" },
        ...CUSTOM_GRAPH_STATUS_FIELDS,
        { key: "total", labelKey: "graphFields.total", type: "number" },
        { key: "elapsed_s", labelKey: "graphFields.duration", type: "duration" },
    ],
    tests: [
        // the test name, or the full name when the "suite paths" switch of the test section is on,
        // like the built-in test graphs (resolved when the rows are built)
        { key: "test", labelKey: "graphFields.test", type: "string" },
        { key: "name", labelKey: "graphFields.testName", type: "string" },
        { key: "full_name", labelKey: "graphFields.testFullName", type: "string" },
        { key: "suite", labelKey: "graphFields.suite", type: "string" },
        { key: "tags", labelKey: "graphFields.testTags", type: "tags" },
        { key: "message", labelKey: "graphFields.message", type: "string" },
        ...CUSTOM_GRAPH_STATUS_FIELDS,
        { key: "elapsed_s", labelKey: "graphFields.duration", type: "duration" },
        { key: "attempts", labelKey: "graphFields.attempts", type: "number" },
    ],
    keywords: [
        { key: "name", labelKey: "graphFields.keywordName", type: "string" },
        { key: "library", labelKey: "graphFields.library", type: "string" },
        ...CUSTOM_GRAPH_STATUS_FIELDS,
        { key: "times_run", labelKey: "graphFields.timesRun", type: "number" },
        { key: "total_time_s", labelKey: "graphFields.totalDuration", type: "duration" },
        { key: "average_time_s", labelKey: "graphFields.averageDuration", type: "duration" },
        { key: "min_time_s", labelKey: "graphFields.minDuration", type: "duration" },
        { key: "max_time_s", labelKey: "graphFields.maxDuration", type: "duration" },
    ],
    exceptions: [
        { key: "message", labelKey: "graphFields.exceptionMessage", type: "string" },
        { key: "amount", labelKey: "graphFields.amount", type: "number" },
    ],
};

const CUSTOM_GRAPH_OPS = {
    string: [
        { key: "is", labelKey: "graphOps.is" },
        { key: "is_not", labelKey: "graphOps.isNot" },
        { key: "contains", labelKey: "graphOps.contains" },
        { key: "not_contains", labelKey: "graphOps.doesNotContain" },
        { key: "matches", labelKey: "graphOps.matchesRegex" },
    ],
    number: [
        { key: "eq", label: "=" },
        { key: "neq", label: "≠" },
        { key: "gt", label: ">" },
        { key: "gte", label: "≥" },
        { key: "lt", label: "<" },
        { key: "lte", label: "≤" },
    ],
    status: [
        { key: "is", labelKey: "graphOps.is" },
        { key: "is_not", labelKey: "graphOps.isNot" },
    ],
    tags: [
        { key: "has", labelKey: "graphOps.has" },
        { key: "has_not", labelKey: "graphOps.doesNotHave" },
        { key: "contains", labelKey: "graphOps.hasATagContaining" },
    ],
    kv: [
        { key: "is", labelKey: "graphOps.is" },
        { key: "is_not", labelKey: "graphOps.isNot" },
        { key: "contains", labelKey: "graphOps.contains" },
    ],
    datetime: [
        { key: "after", labelKey: "graphOps.onOrAfter" },
        { key: "before", labelKey: "graphOps.before" },
        { key: "last_days", labelKey: "graphOps.inTheLastNDays" },
    ],
    run: [],
};
CUSTOM_GRAPH_OPS.duration = CUSTOM_GRAPH_OPS.number;

const CUSTOM_GRAPH_GROUPABLE_TYPES = new Set(["run", "datetime", "string", "status", "tags", "kv"]);
const CUSTOM_GRAPH_NUMERIC_TYPES = new Set(["number", "duration"]);

const CUSTOM_GRAPH_DATE_BUCKETS = [
    { key: "day", labelKey: "graphBuckets.day" },
    { key: "week", labelKey: "graphBuckets.week" },
    { key: "month", labelKey: "graphBuckets.month" },
];

// needs: null = no field, "numeric" = a number/duration field, "any" = any non-kv field
// status: only offered on sources with passed/failed/skipped columns
// sums: values add up, so an empty cell is 0 and a column can be split into percentages
// statusSplit: still correct when a source with counts is grouped by status (see engine.js)
const CUSTOM_GRAPH_AGGS = [
    { key: "count", labelKey: "graphAggs.count", needs: null, sums: true, statusSplit: true },
    { key: "sum", labelKey: "graphAggs.sum", needs: "numeric", sums: true },
    { key: "avg", labelKey: "graphAggs.average", needs: "numeric" },
    { key: "min", labelKey: "graphAggs.minimum", needs: "numeric" },
    { key: "max", labelKey: "graphAggs.maximum", needs: "numeric" },
    { key: "median", labelKey: "graphAggs.median", needs: "numeric" },
    { key: "p90", labelKey: "graphAggs.p90", needs: "numeric" },
    { key: "p95", labelKey: "graphAggs.p95", needs: "numeric" },
    { key: "distinct", labelKey: "graphAggs.distinctCount", needs: "any", sums: true },
    { key: "pass_rate", labelKey: "graphAggs.passRate", needs: null, status: true },
    { key: "pass_count", labelKey: "graphAggs.passed", needs: null, status: true, sums: true, statusSplit: true },
    { key: "fail_count", labelKey: "graphAggs.failed", needs: null, status: true, sums: true, statusSplit: true },
    { key: "skip_count", labelKey: "graphAggs.skipped", needs: null, status: true, sums: true, statusSplit: true },
    { key: "flips", labelKey: "graphAggs.flips", needs: null, status: true, sums: true },
];

const CUSTOM_GRAPH_STATUSES = ["passed", "failed", "skipped"];

// the shown text of a source, field, operator, aggregation, bucket, order or chart type
function get_custom_graph_label(item) {
    return item.labelKey ? t(item.labelKey) : item.label;
}

function get_custom_graph_status_label(status) {
    return CUSTOM_GRAPH_STATUSES.includes(status) ? t(`status.${status}`) : status;
}

function get_custom_graph_source_label(source) {
    return get_custom_graph_label(CUSTOM_GRAPH_SOURCES.find(item => item.key === source));
}

function get_custom_graph_source_fields(source) {
    if (!CUSTOM_GRAPH_SOURCE_FIELDS[source]) return [];
    return [...CUSTOM_GRAPH_SOURCE_FIELDS[source], ...CUSTOM_GRAPH_RUN_FIELDS];
}

function get_custom_graph_field(source, key) {
    return get_custom_graph_source_fields(source).find(field => field.key === key);
}

function get_custom_graph_ops(type) {
    return CUSTOM_GRAPH_OPS[type] || [];
}

function custom_graph_source_has_status(source) {
    return !!get_custom_graph_field(source, "status");
}

function is_custom_graph_groupable(field) {
    return !!field && CUSTOM_GRAPH_GROUPABLE_TYPES.has(field.type);
}

function get_custom_graph_groupable_fields(source) {
    return get_custom_graph_source_fields(source).filter(is_custom_graph_groupable);
}

function get_custom_graph_filterable_fields(source) {
    return get_custom_graph_source_fields(source).filter(field => get_custom_graph_ops(field.type).length > 0);
}

function custom_graph_source_has_counts(source) {
    return CUSTOM_GRAPH_SOURCES.some(item => item.key === source && item.counts);
}

// statusGrouped: the x axis or the split by is the status. A run with 48 passed and 2 failed tests
// then lands in both status groups, which only the count based aggregations can tell apart
function get_custom_graph_aggs(source, statusGrouped = false) {
    const hasStatus = custom_graph_source_has_status(source);
    const countsOnly = statusGrouped && custom_graph_source_has_counts(source);
    return CUSTOM_GRAPH_AGGS.filter(agg => (!agg.status || hasStatus) && (!countsOnly || agg.statusSplit));
}

function get_custom_graph_agg(key) {
    return CUSTOM_GRAPH_AGGS.find(agg => agg.key === key);
}

function get_custom_graph_agg_fields(source, aggKey) {
    const agg = get_custom_graph_agg(aggKey);
    if (!agg || !agg.needs) return [];
    const fields = get_custom_graph_source_fields(source);
    if (agg.needs === "numeric") return fields.filter(field => CUSTOM_GRAPH_NUMERIC_TYPES.has(field.type));
    return fields.filter(field => field.type !== "kv");
}

export {
    CUSTOM_GRAPH_SOURCES,
    CUSTOM_GRAPH_AGGS,
    CUSTOM_GRAPH_DATE_BUCKETS,
    CUSTOM_GRAPH_NUMERIC_TYPES,
    CUSTOM_GRAPH_STATUSES,
    get_custom_graph_label,
    get_custom_graph_status_label,
    get_custom_graph_source_label,
    get_custom_graph_source_fields,
    get_custom_graph_field,
    get_custom_graph_ops,
    custom_graph_source_has_status,
    custom_graph_source_has_counts,
    is_custom_graph_groupable,
    get_custom_graph_groupable_fields,
    get_custom_graph_filterable_fields,
    get_custom_graph_aggs,
    get_custom_graph_agg,
    get_custom_graph_agg_fields,
};
