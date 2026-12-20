import { settings } from "../variables/settings.js";
import { inFullscreen, inFullscreenGraph, filteredKeywords, filteredExceptions } from "../variables/globals.js";
import { get_statistics_graph_data } from "../graph_data/statistics.js";
import { get_duration_graph_data } from "../graph_data/duration.js";
import { get_graph_config } from "../graph_data/graph_config.js";
import { get_exceptions_data } from "../graph_data/exceptions.js";
import { create_chart, update_chart } from "./chart_factory.js";
import { apply_timeline_run_axis, build_most_failed_config, build_most_time_consuming_config } from "./config_helpers.js";
import { update_height, get_keyword_select_key, get_run_label_by_run_start, truncate_message } from "../graph_data/helpers.js";
import { t, t_count } from "../i18n/i18n.js";

function _build_keyword_statistics_config() {
    const data = get_statistics_graph_data("keyword", settings.graphTypes.keywordStatisticsGraphType, filteredKeywords);
    const graphData = data[0]
    var config;
    if (settings.graphTypes.keywordStatisticsGraphType == "line") {
        config = get_graph_config("line", graphData, "", t("chart.date"), t("chart.amount"), false);
    } else if (settings.graphTypes.keywordStatisticsGraphType == "amount") {
        config = get_graph_config("bar", graphData, "", t("common.run"), t("chart.amount"));
    } else if (settings.graphTypes.keywordStatisticsGraphType == "percentages") {
        config = get_graph_config("bar", graphData, "", t("common.run"), t("chart.percentage"));
    }
    if (!settings.show.dateLabels) { config.options.scales.x.ticks.display = false }
    return config;
}

function _build_keyword_duration_config(graphKey, field, yLabel) {
    const graphData = get_duration_graph_data("keyword", settings.graphTypes[`${graphKey}GraphType`], field, filteredKeywords);
    var config;
    if (settings.graphTypes[`${graphKey}GraphType`] == "bar") {
        const limit = inFullscreen && inFullscreenGraph.includes(graphKey) ? 100 : 30;
        config = get_graph_config("bar", graphData, t("chart.maxBars", { limit }), t("common.run"), yLabel);
    } else if (settings.graphTypes[`${graphKey}GraphType`] == "line") {
        config = get_graph_config("line", graphData, "", t("chart.date"), yLabel);
    }
    if (!settings.show.dateLabels) { config.options.scales.x.ticks.display = false }
    return config;
}

function _build_keyword_times_run_config() { return _build_keyword_duration_config("keywordTimesRun", "times_run", t("graphTitles.timesRun")); }
function _build_keyword_total_duration_config() { return _build_keyword_duration_config("keywordTotalDuration", "total_time_s", t("chart.duration")); }
function _build_keyword_average_duration_config() { return _build_keyword_duration_config("keywordAverageDuration", "average_time_s", t("chart.duration")); }
function _build_keyword_min_duration_config() { return _build_keyword_duration_config("keywordMinDuration", "min_time_s", t("chart.duration")); }
function _build_keyword_max_duration_config() { return _build_keyword_duration_config("keywordMaxDuration", "max_time_s", t("chart.duration")); }

function _get_keyword_most_filtered_data() {
    if (!settings.switch.sectionFiltersApplyKeyword) return filteredKeywords;
    const keywordSelectValue = document.getElementById("keywordSelect").value;
    return filteredKeywords.filter(keyword => get_keyword_select_key(keyword) === keywordSelectValue);
}

function _build_keyword_most_failed_config() {
    return build_most_failed_config("keywordMostFailed", "keyword", t("common.keyword"), _get_keyword_most_filtered_data(), false);
}
function _build_keyword_most_time_consuming_config() {
    return build_most_time_consuming_config("keywordMostTimeConsuming", "keyword", t("common.keyword"), _get_keyword_most_filtered_data(), "onlyLastRunKeyword");
}
function _build_keyword_most_used_config() {
    return build_most_time_consuming_config("keywordMostUsed", "keyword", t("common.keyword"), _get_keyword_most_filtered_data(), "onlyLastRunKeywordMostUsed", t("graphTitles.mostUsed"), true, (info, name) => `${name}: ${t_count("chart.ranTimes", info.timesRun)}`);
}

// the exception message is the label of a bar or row, the tooltip title shortens it
function exception_tooltip_title(tooltipItems) {
    return truncate_message(tooltipItems[0]?.label);
}

function _build_keyword_exceptions_config() {
    const data = get_exceptions_data(settings.graphTypes.keywordExceptionsGraphType, filteredExceptions);
    const graphData = data[0];
    const callbackData = data[1];
    const pointMeta = data[2] || null;
    var config;
    const limit = inFullscreen && inFullscreenGraph.includes("keywordExceptions") ? 50 : 10;
    if (settings.graphTypes.keywordExceptionsGraphType == "bar") {
        config = get_graph_config("bar", graphData, t("chart.top", { limit }), t("chart.exception"), t("chart.count"));
        config.options.plugins.legend = { display: false };
        config.options.plugins.tooltip = {
            callbacks: {
                title: exception_tooltip_title,
                label: function (tooltipItem) {
                    return callbackData[tooltipItem.label];
                },
            },
        };
        config.options.scales.x = {
            ticks: {
                minRotation: 45,
                maxRotation: 45,
                callback: function (value, index) {
                    return this.getLabelForValue(value).slice(0, 40);
                },
            },
            title: {
                display: settings.show.axisTitles,
                text: t("chart.exception"),
            },
        };
        delete config.options.onClick;
    } else if (settings.graphTypes.keywordExceptionsGraphType == "timeline") {
        config = get_graph_config("timeline", graphData, t("chart.top", { limit }), t("common.run"), t("chart.exception"));
        config.options.plugins.tooltip = {
            callbacks: {
                title: exception_tooltip_title,
                label: function (context) {
                    const runLabel = get_run_label_by_run_start(callbackData[context.raw.x[0]]);
                    const exceptionLabel = context.raw.y;
                    const key = `${exceptionLabel}::${context.raw.x[0]}`;
                    const meta = pointMeta ? pointMeta[key] : null;
                    if (!meta) return `${t("common.run")}: ${runLabel}`;
                    return [
                        `${t("common.run")}: ${runLabel}`,
                        `${t("chart.count")}: ${meta.amount}`,
                        `${t("chart.message")}: ${truncate_message(meta.message)}`,
                    ];
                },
            },
        };
        apply_timeline_run_axis(config, callbackData, { logClick: false });
        config.options.scales.y.ticks = {
            callback: function (value, index, ticks) {
                return this.getLabelForValue(value).slice(0, 40);
            },
            autoSkip: false,
        };
    }
    update_height("keywordExceptionsVertical", config.data.labels.length, settings.graphTypes.keywordExceptionsGraphType);
    return config;
}

function create_keyword_statistics_graph() { create_chart("keywordStatisticsGraph", _build_keyword_statistics_config); }
function create_keyword_times_run_graph() { create_chart("keywordTimesRunGraph", _build_keyword_times_run_config); }
function create_keyword_total_duration_graph() { create_chart("keywordTotalDurationGraph", _build_keyword_total_duration_config); }
function create_keyword_average_duration_graph() { create_chart("keywordAverageDurationGraph", _build_keyword_average_duration_config); }
function create_keyword_min_duration_graph() { create_chart("keywordMinDurationGraph", _build_keyword_min_duration_config); }
function create_keyword_max_duration_graph() { create_chart("keywordMaxDurationGraph", _build_keyword_max_duration_config); }
function create_keyword_most_failed_graph() { create_chart("keywordMostFailedGraph", _build_keyword_most_failed_config); }
function create_keyword_most_time_consuming_graph() { create_chart("keywordMostTimeConsumingGraph", _build_keyword_most_time_consuming_config); }
function create_keyword_most_used_graph() { create_chart("keywordMostUsedGraph", _build_keyword_most_used_config); }
function create_keyword_exceptions_graph() { create_chart("keywordExceptionsGraph", _build_keyword_exceptions_config); }

function update_keyword_statistics_graph() { update_chart("keywordStatisticsGraph", _build_keyword_statistics_config); }
function update_keyword_times_run_graph() { update_chart("keywordTimesRunGraph", _build_keyword_times_run_config); }
function update_keyword_total_duration_graph() { update_chart("keywordTotalDurationGraph", _build_keyword_total_duration_config); }
function update_keyword_average_duration_graph() { update_chart("keywordAverageDurationGraph", _build_keyword_average_duration_config); }
function update_keyword_min_duration_graph() { update_chart("keywordMinDurationGraph", _build_keyword_min_duration_config); }
function update_keyword_max_duration_graph() { update_chart("keywordMaxDurationGraph", _build_keyword_max_duration_config); }
function update_keyword_most_failed_graph() { update_chart("keywordMostFailedGraph", _build_keyword_most_failed_config); }
function update_keyword_most_time_consuming_graph() { update_chart("keywordMostTimeConsumingGraph", _build_keyword_most_time_consuming_config); }
function update_keyword_most_used_graph() { update_chart("keywordMostUsedGraph", _build_keyword_most_used_config); }
function update_keyword_exceptions_graph() { update_chart("keywordExceptionsGraph", _build_keyword_exceptions_config); }

export {
    create_keyword_statistics_graph,
    create_keyword_times_run_graph,
    create_keyword_total_duration_graph,
    create_keyword_average_duration_graph,
    create_keyword_min_duration_graph,
    create_keyword_max_duration_graph,
    create_keyword_most_failed_graph,
    create_keyword_most_time_consuming_graph,
    create_keyword_most_used_graph,
    create_keyword_exceptions_graph,
    update_keyword_statistics_graph,
    update_keyword_times_run_graph,
    update_keyword_total_duration_graph,
    update_keyword_average_duration_graph,
    update_keyword_min_duration_graph,
    update_keyword_max_duration_graph,
    update_keyword_most_failed_graph,
    update_keyword_most_time_consuming_graph,
    update_keyword_most_used_graph,
    update_keyword_exceptions_graph,
};