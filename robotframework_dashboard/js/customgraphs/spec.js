import {
    CUSTOM_GRAPH_SOURCES,
    CUSTOM_GRAPH_DATE_BUCKETS,
    get_custom_graph_field,
    get_custom_graph_ops,
    is_custom_graph_groupable,
    get_custom_graph_aggs,
    get_custom_graph_agg,
    get_custom_graph_agg_fields,
    get_custom_graph_label,
    get_custom_graph_source_label,
} from "./fields.js";
import { t, inline_label } from "../i18n/i18n.js";

const CUSTOM_GRAPH_SPEC_VERSION = 1;
const CUSTOM_GRAPH_SECTIONS = ["run", "suite", "test", "keyword", "unified"];
const CUSTOM_GRAPH_VIZ_TYPES = [
    { key: "line", labelKey: "graphViz.line" },
    { key: "bar", labelKey: "graphViz.bar" },
    { key: "stacked_bar", labelKey: "graphViz.stackedBar" },
    { key: "hbar", labelKey: "graphViz.horizontalBar" },
    { key: "donut", labelKey: "graphViz.donut" },
    { key: "heatmap", labelKey: "graphViz.heatmap" },
    { key: "table", labelKey: "graphViz.table" },
];
const CUSTOM_GRAPH_ORDERS = [
    { key: "auto", labelKey: "graphOrders.automatic" },
    { key: "value_desc", labelKey: "graphOrders.highestValueFirst" },
    { key: "value_asc", labelKey: "graphOrders.lowestValueFirst" },
    { key: "label", labelKey: "graphOrders.alphabetical" },
];
const CUSTOM_GRAPH_PERCENT_VIZ_TYPES = ["bar", "stacked_bar", "hbar"];
const CUSTOM_GRAPH_MAX_TITLE = 60;
const CUSTOM_GRAPH_MAX_LIMIT = 500;
const CUSTOM_GRAPH_MAX_REGEX = 100;
// a repeated group that itself contains a quantifier or an alternation, like (a+)+, (a|aa)* or
// (.*a){12}, at any depth: the shapes behind catastrophic backtracking. A regex runs on every row
// on every redraw, and json configs are shared, so such a pattern could freeze the dashboard on load
function has_custom_graph_repeated_risky_group(pattern) {
    // per open group: whether it contains a quantifier or alternation so far
    const groups = [];
    const is_repeat = (index) => pattern[index] === "+" || pattern[index] === "*" || (pattern[index] === "{" && /\d/.test(pattern[index + 1] ?? ""));
    for (let index = 0; index < pattern.length; index++) {
        const character = pattern[index];
        if (character === "\\") {
            index++;
        } else if (character === "[") {
            // a character class is one token: its content holds no quantifiers or groups
            for (index++; index < pattern.length && pattern[index] !== "]"; index++) {
                if (pattern[index] === "\\") index++;
            }
        } else if (character === "(") {
            groups.push(false);
        } else if (character === ")") {
            const groupRisky = groups.pop() ?? false;
            const repeated = is_repeat(index + 1);
            if (repeated && groupRisky) return true;
            if (groups.length > 0) groups[groups.length - 1] ||= groupRisky || repeated;
        } else if ((is_repeat(index) || character === "|") && groups.length > 0) {
            groups[groups.length - 1] = true;
        }
    }
    return false;
}

// returns the problem with a "matches regex" filter value, or "" when it can be used
function get_custom_graph_regex_problem(pattern) {
    if (pattern.length > CUSTOM_GRAPH_MAX_REGEX) return t("graphErrors.regexLength", { max: CUSTOM_GRAPH_MAX_REGEX });
    if (has_custom_graph_repeated_risky_group(pattern)) return t("graphErrors.regexRisky", { pattern });
    try { new RegExp(pattern); } catch { return t("graphErrors.regexInvalid", { pattern }); }
    return "";
}

function is_custom_graph_status_grouped(spec) {
    return [spec.x, spec.series].some(group => group && get_custom_graph_field(spec.source, group.field)?.type === "status");
}

// percent splits every column into the share of each series, which needs series to split
// into and values that add up
function custom_graph_supports_percent(spec) {
    return CUSTOM_GRAPH_PERCENT_VIZ_TYPES.includes(spec.viz?.type) && !!spec.series && !!get_custom_graph_agg(spec.metric?.agg)?.sums;
}

function create_default_custom_graph_spec(section = "run") {
    return {
        v: CUSTOM_GRAPH_SPEC_VERSION,
        id: "",
        section,
        title: t("customGraph.defaultTitle"),
        source: "tests",
        where: [],
        x: { field: "run" },
        series: { field: "status" },
        metric: { agg: "count" },
        order: "auto",
        limit: 0,
        viz: { type: "stacked_bar", percent: false },
        useGlobalFilters: true,
        useSectionFilters: false,
    };
}

function validate_custom_graph_group(raw, source, part, errors) {
    if (!raw || typeof raw !== "object" || !raw.field) return null;
    const field = get_custom_graph_field(source, raw.field);
    if (!is_custom_graph_groupable(field)) {
        errors.push(t("graphErrors.notGroupable", { part, field: raw.field, source: inline_label(get_custom_graph_source_label(source)) }));
        return { field: String(raw.field) };
    }
    const group = { field: field.key };
    if (field.type === "kv") {
        group.key = String(raw.key ?? "").trim();
        if (!group.key) errors.push(t("graphErrors.groupKey", { part, field: inline_label(get_custom_graph_label(field)) }));
    }
    if (field.type === "datetime") {
        group.bucket = CUSTOM_GRAPH_DATE_BUCKETS.some(bucket => bucket.key === raw.bucket) ? raw.bucket : "day";
    }
    return group;
}

function validate_custom_graph_condition(raw, source, errors) {
    const condition = {
        field: String(raw?.field ?? ""),
        op: String(raw?.op ?? ""),
        value: raw?.value === undefined || raw?.value === null ? "" : String(raw.value),
    };
    const field = get_custom_graph_field(source, condition.field);
    if (!field || get_custom_graph_ops(field.type).length === 0) {
        errors.push(t("graphErrors.notFilterable", { field: condition.field, source: inline_label(get_custom_graph_source_label(source)) }));
        return condition;
    }
    if (!get_custom_graph_ops(field.type).some(op => op.key === condition.op)) {
        errors.push(t("graphErrors.operator", { op: condition.op, field: inline_label(get_custom_graph_label(field)) }));
    }
    if (field.type === "kv") {
        condition.key = String(raw.key ?? "").trim();
        if (!condition.key) errors.push(t("graphErrors.filterKey", { field: inline_label(get_custom_graph_label(field)) }));
    }
    if (condition.op === "matches" && condition.value.trim() !== "") {
        const problem = get_custom_graph_regex_problem(condition.value.trim());
        if (problem) errors.push(t("graphErrors.filter", { problem }));
    }
    return condition;
}

// returns a clean spec with every unknown key dropped and every default filled in, plus the
// problems found; json configs come from other people, so nothing is trusted as-is
function validate_custom_graph_spec(raw) {
    const errors = [];
    const defaults = create_default_custom_graph_spec();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        return { spec: defaults, errors: [t("graphErrors.notAnObject")] };
    }
    // a newer spec version may mean something else by the same keys, so it is not reinterpreted
    if (Number(raw.v) > CUSTOM_GRAPH_SPEC_VERSION) {
        return { spec: defaults, errors: [t("graphErrors.newerVersion")] };
    }
    const spec = {
        v: CUSTOM_GRAPH_SPEC_VERSION,
        id: typeof raw.id === "string" && /^[\w-]{1,40}$/.test(raw.id) ? raw.id : "",
        section: CUSTOM_GRAPH_SECTIONS.includes(raw.section) ? raw.section : defaults.section,
        title: String(raw.title ?? "").trim().slice(0, CUSTOM_GRAPH_MAX_TITLE) || defaults.title,
        source: raw.source,
        where: [],
        x: null,
        series: null,
        metric: { agg: "count" },
        order: CUSTOM_GRAPH_ORDERS.some(order => order.key === raw.order) ? raw.order : "auto",
        limit: Math.min(CUSTOM_GRAPH_MAX_LIMIT, Math.max(0, parseInt(raw.limit, 10) || 0)),
        viz: { type: "bar", percent: false },
        useGlobalFilters: raw.useGlobalFilters !== false,
        useSectionFilters: raw.useSectionFilters === true,
    };
    if (!CUSTOM_GRAPH_SOURCES.some(source => source.key === raw.source)) {
        errors.push(t("graphErrors.source", { source: raw.source }));
        spec.source = defaults.source;
        return { spec, errors };
    }

    spec.where = (Array.isArray(raw.where) ? raw.where : [])
        .map(condition => validate_custom_graph_condition(condition, spec.source, errors));
    spec.x = validate_custom_graph_group(raw.x, spec.source, t("customGraph.xAxis"), errors);
    spec.series = validate_custom_graph_group(raw.series, spec.source, t("customGraph.splitBy"), errors);
    if (spec.x && spec.series && spec.x.field === spec.series.field && spec.x.key === spec.series.key) {
        errors.push(t("graphErrors.sameField"));
    }

    const agg = get_custom_graph_agg(raw.metric?.agg);
    const statusGrouped = is_custom_graph_status_grouped(spec);
    if (!agg || !get_custom_graph_aggs(spec.source).includes(agg)) {
        errors.push(t("graphErrors.metric", { metric: raw.metric?.agg, source: inline_label(get_custom_graph_source_label(spec.source)) }));
    } else if (!get_custom_graph_aggs(spec.source, statusGrouped).includes(agg)) {
        errors.push(t("graphErrors.statusMetric", { source: inline_label(get_custom_graph_source_label(spec.source)) }));
    } else {
        spec.metric = { agg: agg.key };
        if (agg.needs) {
            const field = get_custom_graph_agg_fields(spec.source, agg.key).find(item => item.key === raw.metric.field);
            spec.metric.field = field ? field.key : String(raw.metric.field ?? "");
            if (!field) errors.push(t("graphErrors.metricField", { metric: inline_label(get_custom_graph_label(agg)) }));
        }
        if (agg.key === "pass_rate") spec.metric.ignoreSkips = raw.metric.ignoreSkips === true;
    }

    const vizType = CUSTOM_GRAPH_VIZ_TYPES.find(viz => viz.key === raw.viz?.type);
    if (!vizType) errors.push(t("graphErrors.chart", { chart: raw.viz?.type }));
    spec.viz = { type: vizType ? vizType.key : "bar", percent: false };
    spec.viz.percent = raw.viz?.percent === true && custom_graph_supports_percent(spec);
    if (spec.viz.type === "donut" && spec.series) {
        errors.push(t("graphErrors.donut"));
    }
    if (spec.viz.type === "heatmap" && (!spec.x || !spec.series)) {
        errors.push(t("graphErrors.heatmap"));
    }
    return { spec, errors };
}

function is_custom_graph_group_valid(group, source) {
    return !!group && is_custom_graph_groupable(get_custom_graph_field(source, group.field));
}

// the builder edits a draft one control at a time; after every change this repairs whatever the
// change made inconsistent (e.g. a new source without the grouped field) so the form stays usable
function sanitize_custom_graph_spec(draft) {
    const spec = structuredClone(draft);
    const source = spec.source;
    spec.where = (spec.where || [])
        .filter(condition => {
            const field = get_custom_graph_field(source, condition.field);
            return field && get_custom_graph_ops(field.type).length > 0;
        })
        .map(condition => {
            const ops = get_custom_graph_ops(get_custom_graph_field(source, condition.field).type);
            return ops.some(op => op.key === condition.op) ? condition : { ...condition, op: ops[0].key, value: "" };
        });
    if (spec.x && !is_custom_graph_group_valid(spec.x, source)) spec.x = { field: "run" };
    if (spec.series && !is_custom_graph_group_valid(spec.series, source)) spec.series = null;
    if (spec.x && spec.series && spec.x.field === spec.series.field && spec.x.key === spec.series.key) spec.series = null;
    if (spec.viz?.type === "donut") spec.series = null;
    const aggs = get_custom_graph_aggs(source, is_custom_graph_status_grouped(spec));
    let agg = aggs.find(item => item.key === spec.metric?.agg);
    if (!agg) {
        agg = aggs[0];
        spec.metric = { agg: agg.key };
    }
    if (agg.needs) {
        const fields = get_custom_graph_agg_fields(source, agg.key);
        if (!fields.some(field => field.key === spec.metric.field)) spec.metric.field = fields[0]?.key;
    } else {
        delete spec.metric.field;
    }
    if (agg.key !== "pass_rate") delete spec.metric.ignoreSkips;
    if (spec.viz && !custom_graph_supports_percent(spec)) spec.viz.percent = false;
    return spec;
}

export {
    CUSTOM_GRAPH_SPEC_VERSION,
    CUSTOM_GRAPH_SECTIONS,
    CUSTOM_GRAPH_VIZ_TYPES,
    CUSTOM_GRAPH_ORDERS,
    CUSTOM_GRAPH_PERCENT_VIZ_TYPES,
    CUSTOM_GRAPH_MAX_TITLE,
    CUSTOM_GRAPH_MAX_LIMIT,
    create_default_custom_graph_spec,
    validate_custom_graph_spec,
    sanitize_custom_graph_spec,
    get_custom_graph_regex_problem,
    is_custom_graph_status_grouped,
    custom_graph_supports_percent,
};
