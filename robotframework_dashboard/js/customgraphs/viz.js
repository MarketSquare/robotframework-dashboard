import { escape_html } from "../escape.js";
import { settings } from "../variables/settings.js";
import { get_graph_config } from "../graph_data/graph_config.js";
import { format_duration, strip_tz_suffix } from "../common.js";
import {
    barConfig,
    lineConfig,
    passedBackgroundColor,
    passedBackgroundBorderColor,
    failedBackgroundColor,
    failedBackgroundBorderColor,
    skippedBackgroundColor,
    skippedBackgroundBorderColor,
} from "../variables/chartconfig.js";
import { get_custom_graph_field } from "./fields.js";
import { CUSTOM_GRAPH_DETAILS } from "./spec.js";
import { CUSTOM_GRAPH_DETAILS_STATUS_LABELS } from "./engine.js";

// what the counts of a source count, for the hover details
const CUSTOM_GRAPH_COUNT_NOUNS = { runs: "Tests", suites: "Tests", tests: "Tests", keywords: "Keyword runs" };

const CUSTOM_GRAPH_PALETTE = [
    "54, 162, 235", "255, 99, 132", "75, 192, 192", "255, 159, 64", "153, 102, 255",
    "255, 205, 86", "201, 203, 207", "141, 211, 199", "231, 138, 195", "166, 216, 84",
];
const CUSTOM_GRAPH_STATUS_COLORS = {
    passed: { backgroundColor: passedBackgroundColor, borderColor: passedBackgroundBorderColor },
    failed: { backgroundColor: failedBackgroundColor, borderColor: failedBackgroundBorderColor },
    skipped: { backgroundColor: skippedBackgroundColor, borderColor: skippedBackgroundBorderColor },
};

function get_custom_graph_color(index, status = null) {
    if (status && CUSTOM_GRAPH_STATUS_COLORS[status]) return CUSTOM_GRAPH_STATUS_COLORS[status];
    const rgb = CUSTOM_GRAPH_PALETTE[index % CUSTOM_GRAPH_PALETTE.length];
    return { backgroundColor: `rgba(${rgb}, 0.7)`, borderColor: `rgb(${rgb})` };
}

function format_custom_graph_value(value, valueType) {
    if (value === null || value === undefined) return "";
    if (valueType === "duration") return format_duration(value);
    if (valueType === "percent") return `${value}%`;
    return String(value);
}

// "Duration" is the axis title get_graph_config keys its duration tick/tooltip formatting on
function get_custom_graph_value_title(result) {
    if (result.meta.valueType === "duration") return "Duration";
    if (result.meta.valueType === "percent") return "Percentage";
    return result.meta.metricLabel;
}

function get_custom_graph_axis_title(spec) {
    if (!spec.x) return "";
    const field = get_custom_graph_field(spec.source, spec.x.field);
    if (!field) return "";
    return spec.x.key ? `${field.label}: ${spec.x.key}` : field.label;
}

function build_custom_graph_line_config(spec, result, xTitle, valueTitle) {
    if (result.xKind === "run") {
        const datasets = result.series.map((item, index) => ({
            label: item.label,
            // _run_start is the tooltip title, the run start like the built-in duration graphs
            data: result.x.map((key, i) => ({ x: strip_tz_suffix(String(key)), y: item.values[i], _run_start: key })),
            ...get_custom_graph_color(index, item.status),
            ...lineConfig,
            spanGaps: true,
        }));
        const config = get_graph_config("line", { datasets }, "", "Date", valueTitle, false);
        // a time axis places the points on their run start, so the order of the values does
        // not change it; an inverted order flips the axis instead, newest run on the left
        if (spec.invertOrder) config.options.scales.x.reverse = true;
        return config;
    }
    const graphData = {
        labels: result.xLabels,
        datasets: result.series.map((item, index) => ({
            label: item.label,
            data: item.values,
            ...get_custom_graph_color(index, item.status),
            ...lineConfig,
            spanGaps: true,
        })),
    };
    const config = get_graph_config("line", graphData, "", xTitle, valueTitle, false);
    const { type, time, ...categoryAxis } = config.options.scales.x;
    config.options.scales.x = { ...categoryAxis, type: "category" };
    return config;
}

function build_custom_graph_bar_config(spec, result, xTitle, valueTitle) {
    const horizontal = spec.viz.type === "hbar";
    const stacked = spec.viz.type === "stacked_bar" || (horizontal && result.series.length > 1);
    const graphData = {
        labels: result.xLabels,
        datasets: result.series.map((item, index) => ({
            label: item.label,
            data: item.values,
            ...get_custom_graph_color(index, item.status),
            ...barConfig,
        })),
    };
    const config = horizontal
        ? get_graph_config("timeline", graphData, "", valueTitle, xTitle)
        : get_graph_config("bar", graphData, "", xTitle, valueTitle);
    config.options.scales.x.stacked = stacked;
    config.options.scales.y.stacked = stacked;
    if (config.options.plugins.datalabels?.formatter) {
        config.options.plugins.datalabels.formatter = (value) => value > 0 ? format_custom_graph_value(value, result.meta.valueType) : null;
    }
    return config;
}

function build_custom_graph_donut_config(spec, result) {
    const values = result.series[0].values;
    const colors = result.x.map((key, index) => get_custom_graph_color(index, spec.x && get_custom_graph_field(spec.source, spec.x.field)?.type === "status" ? key : null));
    const graphData = {
        labels: result.xLabels.map(String),
        datasets: [{
            data: values,
            backgroundColor: colors.map(color => color.backgroundColor),
            borderColor: colors.map(color => color.borderColor),
        }],
    };
    const config = get_graph_config("donut", graphData, "", "", "");
    // the built-in donuts shorten dotted suite names to their last part, which would turn
    // labels like project versions ("1.10") into nonsense here
    if (config.options.plugins.legend?.labels) {
        config.options.plugins.legend.labels.generateLabels = Chart.overrides.doughnut.plugins.legend.labels.generateLabels;
    }
    const total = values.reduce((sum, value) => sum + (value ?? 0), 0);
    config.options.plugins.datalabels.formatter = (value, context) => {
        if (!value || total === 0) return null;
        const percentage = Math.round((value / total) * 100);
        if (percentage <= 5) return null;
        const label = graphData.labels[context.dataIndex];
        return `${label}: ${format_custom_graph_value(value, result.meta.valueType)} (${percentage}%)`;
    };
    return config;
}

// cells get the colour of what they measure: failures red, skips yellow, pass rate from red to green
function get_custom_graph_heatmap_color(spec, value, max) {
    if (value === null || value === undefined) return "rgba(128, 128, 128, 0.08)";
    if (spec.metric.agg === "pass_rate") {
        const ratio = Math.max(0, Math.min(1, value / 100));
        const red = Math.round(206 + (151 - 206) * ratio);
        const green = Math.round(62 + (189 - 62) * ratio);
        const blue = Math.round(1 + (97 - 1) * ratio);
        return `rgba(${red}, ${green}, ${blue}, 0.85)`;
    }
    const rgb = { fail_count: "206, 62, 1", skip_count: "254, 216, 79" }[spec.metric.agg] || "54, 162, 235";
    const ratio = max > 0 ? value / max : 0;
    return value === 0 ? "rgba(128, 128, 128, 0.08)" : `rgba(${rgb}, ${(0.15 + 0.85 * ratio).toFixed(2)})`;
}

// the cells are placed on the unique keys, not on the labels: runs with the same name (run name
// or alias labels) would otherwise share a column and draw on top of each other
function build_custom_graph_heatmap_config(spec, result, xTitle, view) {
    const columns = result.x.map(String);
    const rows = result.series.map(item => String(item.key));
    const columnLabels = new Map(columns.map((key, index) => [key, String(result.xLabels[index])]));
    const rowLabels = new Map(result.series.map(item => [String(item.key), String(item.label)]));
    const data = [];
    let max = 0;
    result.series.forEach(item => {
        item.values.forEach((value, index) => {
            data.push({ x: columns[index], y: String(item.key), v: value });
            if (value !== null && value > max) max = value;
        });
    });
    const showValues = data.length <= 150;
    const seriesField = get_custom_graph_field(spec.source, spec.series.field);
    return {
        type: "matrix",
        data: {
            datasets: [{
                data,
                backgroundColor: (context) => get_custom_graph_heatmap_color(spec, context.raw?.v, max),
                borderWidth: 1,
                borderColor: "rgba(128, 128, 128, 0.2)",
                // with column scrolling only the columns in view share the width
                width: ({ chart }) => Math.max(1, (chart.chartArea?.width ?? 0) / Math.max(1, view ? view.count : columns.length) - 2),
                height: ({ chart }) => Math.max(1, (chart.chartArea?.height ?? 0) / Math.max(1, rows.length) - 2),
            }],
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            scales: {
                x: {
                    type: "category",
                    labels: columns,
                    offset: true,
                    grid: { display: false },
                    title: { display: settings.show.axisTitles, text: result.xKind === "run" ? "Run" : xTitle },
                    ticks: {
                        minRotation: 45,
                        maxRotation: 45,
                        display: result.xKind !== "run" || settings.show.dateLabels,
                        callback(value) { return (columnLabels.get(this.getLabelForValue(value)) ?? "").slice(0, 40); },
                    },
                },
                y: {
                    type: "category",
                    labels: rows,
                    // rows come ordered highest first; a vertical category axis starts at the bottom
                    reverse: true,
                    offset: true,
                    grid: { display: false },
                    title: { display: settings.show.axisTitles, text: seriesField ? seriesField.label : "" },
                    ticks: { callback(value) { return (rowLabels.get(this.getLabelForValue(value)) ?? "").slice(0, 40); } },
                },
            },
            plugins: {
                legend: { display: false },
                subtitle: result.meta.hiddenSeries > 0
                    ? { display: true, text: `${result.meta.hiddenSeries} more rows not shown` }
                    : { display: false },
                datalabels: {
                    display: (context) => showValues && context.raw?.v !== null && context.raw?.v !== 0,
                    formatter: (raw) => format_custom_graph_value(raw.v, result.meta.valueType),
                    color: "#000",
                    font: { size: 10 },
                },
                tooltip: {
                    callbacks: {
                        title: (items) => `${rowLabels.get(items[0].raw.y)} · ${columnLabels.get(items[0].raw.x)}`,
                        label: (item) => `${result.meta.metricLabel}: ${format_custom_graph_value(item.raw.v, result.meta.valueType) || "no data"}`,
                    },
                },
            },
        },
    };
}

// the number of columns a graph shows at a time, or 0 when all of them fit in the spec's columns
function get_custom_graph_view_size(spec, result) {
    const columns = spec.viz?.columns ?? 0;
    const isSet = columns > 0;
    const hasMoreColumnsThanFit = result.x.length > columns;
    return isSet && hasMoreColumnsThanFit ? columns : 0;
}

// Returns the { min, max } of the X axis that shows `count` columns, beginning at column `start`.
// Most graphs have a category axis, so min and max are column positions (0, 1, 2, ...).
// A line graph over runs has a time axis instead, so min and max are run start times.
function get_custom_graph_x_range(spec, result, start, count) {
    const end = Math.min(result.x.length, start + count) - 1;
    if (spec.viz.type === "line" && result.xKind === "run") {
        const first = strip_tz_suffix(String(result.x[start]));
        const last = strip_tz_suffix(String(result.x[end]));
        // with an inverted order the first column is the newest run, but min stays the earliest
        return spec.invertOrder ? { min: last, max: first } : { min: first, max: last };
    }
    return { min: start, max: end };
}

function apply_custom_graph_view(config, spec, result, view) {
    Object.assign(config.options.scales.x, get_custom_graph_x_range(spec, result, view.start, view.count));
    // a category axis looks a numeric min/max up as a label first, so labels that are numbers
    // themselves (e.g. a number field on the X axis) would select the wrong columns
    if (Array.isArray(config.data.labels)) config.data.labels = config.data.labels.map(String);
    // values of columns outside the view would be drawn over the axes
    if (config.options.plugins.datalabels) config.options.plugins.datalabels.clip = true;
}

// returns the Chart.js config of a custom graph, or null when the result is empty. view
// ({ start, count }) shows count columns from start, for column scrolling
function build_custom_graph_chart_config(spec, result, view = null) {
    if (result.x.length === 0 || result.series.length === 0) return null;
    const xTitle = get_custom_graph_axis_title(spec);
    const valueTitle = get_custom_graph_value_title(result);
    if (spec.viz.type === "heatmap") {
        const heatmap = build_custom_graph_heatmap_config(spec, result, xTitle, view);
        if (view) apply_custom_graph_view(heatmap, spec, result, view);
        return heatmap;
    }
    let config;
    if (spec.viz.type === "line") config = build_custom_graph_line_config(spec, result, xTitle, valueTitle);
    else if (spec.viz.type === "donut") config = build_custom_graph_donut_config(spec, result);
    else config = build_custom_graph_bar_config(spec, result, xTitle, valueTitle);

    if (spec.viz.type !== "donut") {
        config.options.plugins.legend = { display: !!spec.series && settings.show.legends };
    }
    if (result.meta.valueType === "percent" && config.options.scales) {
        const valueAxis = spec.viz.type === "hbar" ? config.options.scales.x : config.options.scales.y;
        valueAxis.max = 100;
    }
    // the built-in click handler finds the run by the clicked label; custom graphs open the runs
    // behind the clicked value instead (get_custom_graph_clicked_value, wired in widgets.js)
    delete config.options.onClick;
    if (result.meta.hiddenSeries > 0) {
        config.options.plugins.subtitle = { display: true, text: `${result.meta.hiddenSeries} more series not shown` };
    }
    if (view && config.options.scales) apply_custom_graph_view(config, spec, result, view);
    return config;
}

// merges run lists of several cells; a run with different suite/test ids in them loses its id
function merge_custom_graph_runs(lists) {
    const merged = new Map();
    for (const runs of lists) {
        for (const { runStart, id } of runs) {
            merged.set(runStart, merged.has(runStart) && merged.get(runStart) !== id ? "" : id);
        }
    }
    return [...merged].map(([runStart, id]) => ({ runStart, id }));
}

// the value of a chart element ({ datasetIndex, index, element }), clicked or hovered: its name,
// the runs behind it ([{ runStart, id }]), its value and its hover details (null without them);
// null when nothing was hit
function get_custom_graph_clicked_value(spec, result, clicked) {
    if (!clicked) return null;
    const name_of = (item, columnIndex) => {
        const column = String(result.xLabels[columnIndex] ?? "");
        return spec.series ? `${item.label} · ${column}` : column;
    };
    const value_of = (item, columnIndex, name, runs) => ({
        name,
        runs,
        value: item.values[columnIndex] ?? null,
        details: item.details?.[columnIndex] ?? null,
    });
    if (spec.viz.type === "heatmap") {
        // one dataset with a cell per row and column, placed on the keys
        const raw = clicked.element?.$context?.raw;
        const columnIndex = raw ? result.x.findIndex(key => String(key) === raw.x) : -1;
        const item = raw ? result.series.find(series => String(series.key) === raw.y) : null;
        if (!item || columnIndex === -1) return null;
        return value_of(item, columnIndex, name_of(item, columnIndex), item.runs[columnIndex] ?? []);
    }
    if (spec.viz.type === "donut") {
        // a slice is one column; a donut has no split by, so a single series
        if (clicked.index >= result.x.length) return null;
        const runs = merge_custom_graph_runs(result.series.map(item => item.runs[clicked.index] ?? []));
        return value_of(result.series[0], clicked.index, String(result.xLabels[clicked.index] ?? ""), runs);
    }
    // the other charts draw one dataset per series with one value per column
    const item = result.series[clicked.datasetIndex];
    if (!item || clicked.index >= result.x.length) return null;
    return value_of(item, clicked.index, name_of(item, clicked.index), item.runs[clicked.index] ?? []);
}

// the value of a whole column, for a click on its axis label: the value of its only series, or the
// runs of all series merged (without a value or hover details, which belong to one series); null
// for a column that does not exist
function get_custom_graph_column_value(spec, result, columnIndex) {
    if (!(columnIndex >= 0 && columnIndex < result.x.length)) return null;
    if (result.series.length === 1 && spec.viz.type !== "heatmap") {
        return get_custom_graph_clicked_value(spec, result, { datasetIndex: 0, index: columnIndex });
    }
    return {
        name: String(result.xLabels[columnIndex] ?? ""),
        runs: merge_custom_graph_runs(result.series.map(item => item.runs[columnIndex] ?? [])),
        details: null,
    };
}

// the hover details tooltip of a value: { title, lines, sections: [{ label, items }] }; a value
// without a value key (a run of a percentage graph) leaves the value line out
function get_custom_graph_tooltip_content(spec, result, value) {
    const lines = value.value === undefined ? []
        : [`${result.meta.metricLabel}: ${format_custom_graph_value(value.value, result.meta.valueType) || "no data"}`];
    const details = value.details;
    if (details?.status) {
        lines.push(`Status: ${CUSTOM_GRAPH_DETAILS_STATUS_LABELS[details.status]}`);
        const noun = CUSTOM_GRAPH_COUNT_NOUNS[spec.source] ?? "Count";
        lines.push(`${noun}: ${details.passed} passed, ${details.failed} failed, ${details.skipped} skipped`);
        if (details.runCount > 1) lines.push(`Runs: ${details.runCount}`);
    }
    const sections = CUSTOM_GRAPH_DETAILS
        .filter(detail => details?.lists[detail.key]?.length > 0)
        .map(detail => ({ label: detail.label, items: details.lists[detail.key] }));
    return { title: value.name, lines, sections };
}

// the hover details tooltip of one run of a value in the run picker, null without details of it
function get_custom_graph_run_tooltip_content(spec, result, value, runStart, runLabel) {
    const run = value.details?.byRun?.[runStart];
    if (!run) return null;
    return get_custom_graph_tooltip_content(spec, result, { ...run, name: `${value.name} · ${runLabel}` });
}

function build_custom_graph_table_html(spec, result) {
    const xTitle = escape_html(get_custom_graph_axis_title(spec) || "");
    const headers = result.series.map(item => `<th>${escape_html(item.label)}</th>`).join("");
    const rows = result.xLabels.map((label, index) => {
        const cells = result.series
            .map(item => `<td>${escape_html(format_custom_graph_value(item.values[index], result.meta.valueType))}</td>`)
            .join("");
        return `<tr><td>${escape_html(label)}</td>${cells}</tr>`;
    }).join("");
    return `<div class="custom-graph-table-wrapper">
                <table class="table table-sm custom-graph-table">
                    <thead><tr><th>${xTitle}</th>${headers}</tr></thead>
                    <tbody>${rows}</tbody>
                </table>
            </div>`;
}

export {
    build_custom_graph_chart_config,
    get_custom_graph_view_size,
    get_custom_graph_x_range,
    build_custom_graph_table_html,
    format_custom_graph_value,
    get_custom_graph_clicked_value,
    get_custom_graph_column_value,
    get_custom_graph_tooltip_content,
    get_custom_graph_run_tooltip_content,
};
