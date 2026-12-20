import { get_donut_folder_graph_data, get_donut_folder_fail_graph_data } from '../graph_data/donut.js';
import { get_statistics_graph_data } from '../graph_data/statistics.js';
import { get_duration_graph_data } from '../graph_data/duration.js';
import { get_graph_config } from '../graph_data/graph_config.js';
import { build_tooltip_meta, lookup_tooltip_meta, format_status, format_status_counts } from "../graph_data/tooltip_helpers.js";
import { get_suite_data_exclusion, set_suite_folder } from "../graph_data/helpers.js";
import { setup_suites_in_suite_select } from '../filter/section_selects.js';
import { format_duration } from '../common.js';
import { dataLabelConfig } from '../variables/chartconfig.js';
import { settings } from '../variables/settings.js';
import { inFullscreen, inFullscreenGraph, filteredSuites } from '../variables/globals.js';
import { create_chart, update_chart } from './chart_factory.js';
import { build_most_failed_config, build_most_time_consuming_config } from './config_helpers.js';
import { update_graphs_with_loading } from '../common.js';
import { update_section_custom_graphs } from '../customgraphs/widgets.js';
import { t, inline_label } from "../i18n/i18n.js";

function _build_suite_folder_donut_config(folder) {
    const data = get_donut_folder_graph_data("suite", filteredSuites, folder);
    const graphData = data[0]
    const callbackData = data[1]
    const labels = graphData.labels
    var config = get_graph_config("donut", graphData, t("chart.allFolders"));
    config.options.plugins.tooltip.callbacks = {
        label: function (context) {
            const label = labels[context.dataIndex]
            return [`${t("chart.total")}: ${context.raw}`, ...format_status_counts(callbackData[label])];
        },
        title: function (tooltipItems) {
            const fullTitle = tooltipItems[0].label;
            const maxLineLength = 30;
            const lines = fullTitle.match(new RegExp('.{1,' + maxLineLength + '}', 'g')) || [fullTitle];
            return lines;
        }
    }
    config.options.onClick = (event) => {
        if (event.chart.tooltip.title) {
            setTimeout(() => {
                update_graphs_with_loading(
                    ["suiteFolderDonutGraph", "suiteFolderFailDonutGraph", "suiteStatisticsGraph", "suiteDurationGraph"],
                    () => { update_suite_folder_donut_graph(event.chart.tooltip.title.join('')); }
                );
            }, 0);
        }
    };
    config.options.onHover = function (event, chartElement) {
        const targetCanvas = event.native.target;
        if (chartElement.length > 0) {
            targetCanvas.style.cursor = 'pointer';
        } else {
            targetCanvas.style.cursor = 'default';
        }
    };
    return config;
}

function _build_suite_folder_fail_donut_config() {
    const data = get_donut_folder_fail_graph_data("suite", filteredSuites);
    const graphData = data[0]
    const callbackData = data[1]
    const labels = graphData.labels
    const noFailedFolders = graphData.labels.length == 0;
    if (noFailedFolders) {
        graphData.labels = [t("chart.noFailedFolders")]
        graphData.datasets = [{
            data: [1],
            backgroundColor: ["grey"],
        }]
    }
    var config = get_graph_config("donut", graphData, t("chart.lastRun"));
    config.options.plugins.tooltip.callbacks = {
        label: function (context) {
            if (noFailedFolders) { return null }
            const label = labels[context.dataIndex]
            return format_status_counts(callbackData[label]);
        },
        title: function (tooltipItem) {
            return tooltipItem.label;
        }
    }
    config.options.plugins.datalabels = {
        ...dataLabelConfig,
        formatter: function (value, context) {
            if (value === 0) return null;
            const total = graphData.datasets[0].data.reduce((a, b) => a + b, 0);
            const percentage = Math.round((value / total) * 100);
            if (percentage <= 5) return null;
            const label = graphData.labels[context.dataIndex].split(".").pop();
            return `${label}: ${value} (${percentage}%)`;
        }
    };
    config.options.onClick = (event) => {
        if (event.chart.tooltip.title) {
            setTimeout(() => {
                update_graphs_with_loading(
                    ["suiteFolderDonutGraph", "suiteFolderFailDonutGraph", "suiteStatisticsGraph", "suiteDurationGraph"],
                    () => { update_suite_folder_donut_graph(event.chart.tooltip.title.join('')); }
                );
            }, 0);
        }
    };
    config.options.onHover = function (event, chartElement) {
        const targetCanvas = event.native.target;
        if (chartElement.length > 0) {
            targetCanvas.style.cursor = 'pointer';
        } else {
            targetCanvas.style.cursor = 'default';
        }
    };
    return config;
}

function _build_suite_statistics_config() {
    const data = get_statistics_graph_data("suite", settings.graphTypes.suiteStatisticsGraphType, filteredSuites);
    const graphData = data[0]
    const callbackData = data[1]
    const suiteSelectSuites = document.getElementById("suiteSelectSuites").value;
    const isCombined = suiteSelectSuites === "All Suites Combined";
    const relevantSuites = get_relevant_suites();
    const tooltipMeta = build_tooltip_meta(relevantSuites, 'elapsed_s', isCombined);
    var config;
    if (settings.graphTypes.suiteStatisticsGraphType == "line") {
        config = get_graph_config("line", graphData, "", t("chart.date"), inline_label(t("chart.amount")), false);
        config.options.plugins.tooltip = {
            callbacks: {
                title: function (tooltipItem) {
                    return `${tooltipItem[0].label}: ${callbackData[tooltipItem[0].dataIndex]}`
                },
                footer: function(tooltipItems) {
                    const meta = lookup_tooltip_meta(tooltipMeta, tooltipItems);
                    if (meta) return `${t("chart.duration")}: ${format_duration(meta.elapsed_s)}`;
                    return '';
                }
            }
        }
    } else if (settings.graphTypes.suiteStatisticsGraphType == "amount") {
        config = get_graph_config("bar", graphData, "", t("common.run"), t("chart.amountOfTests"));
        const filter = config.options.plugins.tooltip.filter
        config.options.plugins.tooltip = {
            filter,
            callbacks: {
                title: function (tooltipItem) {
                    return `${tooltipItem[0].label}: ${callbackData[tooltipItem[0].dataIndex]}`
                },
                footer: function(tooltipItems) {
                    const meta = lookup_tooltip_meta(tooltipMeta, tooltipItems);
                    if (meta) return `${t("chart.duration")}: ${format_duration(meta.elapsed_s)}`;
                    return '';
                }
            }
        }
    } else if (settings.graphTypes.suiteStatisticsGraphType == "percentages") {
        config = get_graph_config("bar", graphData, "", t("common.run"), t("chart.percentage"));
        const filter = config.options.plugins.tooltip.filter
        config.options.plugins.tooltip = {
            filter,
            callbacks: {
                title: function (tooltipItem) {
                    return `${tooltipItem[0].label}: ${callbackData[tooltipItem[0].dataIndex]}`
                },
                footer: function(tooltipItems) {
                    const meta = lookup_tooltip_meta(tooltipMeta, tooltipItems);
                    if (meta) return `${t("chart.duration")}: ${format_duration(meta.elapsed_s)}`;
                    return '';
                }
            }
        }
    }
    if (!settings.show.dateLabels) { config.options.scales.x.ticks.display = false }
    return config;
}

function _build_suite_duration_config() {
    const graphData = get_duration_graph_data("suite", settings.graphTypes.suiteDurationGraphType, "elapsed_s", filteredSuites);
    const suiteSelectSuites = document.getElementById("suiteSelectSuites").value;
    const isCombined = suiteSelectSuites === "All Suites Combined";
    // Filter suites the same way get_duration_graph_data does, so tooltip meta matches
    const relevantSuites = get_relevant_suites();
    const tooltipMeta = build_tooltip_meta(relevantSuites, 'elapsed_s', isCombined);
    var config;
    if (settings.graphTypes.suiteDurationGraphType == "bar") {
        const limit = inFullscreen && inFullscreenGraph.includes("suiteDuration") ? 100 : 30;
        config = get_graph_config("bar", graphData, t("chart.maxBars", { limit }), t("common.run"), t("chart.duration"));
    } else if (settings.graphTypes.suiteDurationGraphType == "line") {
        config = get_graph_config("line", graphData, "", t("chart.date"), t("chart.duration"));
    }
    config.options.plugins.tooltip.callbacks.footer = function(tooltipItems) {
        const meta = lookup_tooltip_meta(tooltipMeta, tooltipItems);
        if (meta) return format_status(meta);
        return '';
    };
    if (!settings.show.dateLabels) { config.options.scales.x.ticks.display = false }
    return config;
}

function get_relevant_suites() {
    const exclude_from_suite_data = get_suite_data_exclusion("suite");
    return filteredSuites.filter(suite => !exclude_from_suite_data(suite));
}

function _get_suite_most_filtered_data() {
    if (!settings.switch.sectionFiltersApplySuite) return filteredSuites;
    return get_relevant_suites();
}

function _build_suite_most_failed_config() {
    return build_most_failed_config("suiteMostFailed", "suite", t("common.suite"), _get_suite_most_filtered_data(), false);
}
function _build_suite_most_time_consuming_config() {
    return build_most_time_consuming_config("suiteMostTimeConsuming", "suite", t("common.suite"), _get_suite_most_filtered_data(), "onlyLastRunSuite");
}

function create_suite_folder_donut_graph(folder) {
    set_suite_folder(folder);
    if (folder || folder == "") { // not first load so update the graphs accordingly as well
        setup_suites_in_suite_select();
        update_suite_folder_fail_donut_graph();
        update_suite_statistics_graph();
        update_suite_duration_graph();
        if (settings.switch.sectionFiltersApplySuite) {
            update_suite_most_failed_graph();
            update_suite_most_time_consuming_graph();
        }
        update_section_custom_graphs("suite");
    }
    if (suiteFolderDonutGraph) { suiteFolderDonutGraph.destroy(); }
    suiteFolderDonutGraph = new Chart("suiteFolderDonutGraph", _build_suite_folder_donut_config(folder));
}
function create_suite_folder_fail_donut_graph() { create_chart("suiteFolderFailDonutGraph", _build_suite_folder_fail_donut_config, false); }
function create_suite_statistics_graph() { create_chart("suiteStatisticsGraph", _build_suite_statistics_config); }
function create_suite_duration_graph() { create_chart("suiteDurationGraph", _build_suite_duration_config); }
function create_suite_most_failed_graph() { create_chart("suiteMostFailedGraph", _build_suite_most_failed_config); }
function create_suite_most_time_consuming_graph() { create_chart("suiteMostTimeConsumingGraph", _build_suite_most_time_consuming_config); }

function update_suite_folder_donut_graph(folder) {
    set_suite_folder(folder);
    if (folder || folder == "") {
        setup_suites_in_suite_select();
        update_suite_folder_fail_donut_graph();
        update_suite_statistics_graph();
        update_suite_duration_graph();
        if (settings.switch.sectionFiltersApplySuite) {
            update_suite_most_failed_graph();
            update_suite_most_time_consuming_graph();
        }
        update_section_custom_graphs("suite");
    }
    if (!suiteFolderDonutGraph) { create_suite_folder_donut_graph(folder); return; }
    const config = _build_suite_folder_donut_config(folder);
    suiteFolderDonutGraph.data = config.data;
    suiteFolderDonutGraph.options = config.options;
    suiteFolderDonutGraph.update();
}
function update_suite_folder_fail_donut_graph() { update_chart("suiteFolderFailDonutGraph", _build_suite_folder_fail_donut_config, false); }
function update_suite_statistics_graph() { update_chart("suiteStatisticsGraph", _build_suite_statistics_config); }
function update_suite_duration_graph() { update_chart("suiteDurationGraph", _build_suite_duration_config); }
function update_suite_most_failed_graph() { update_chart("suiteMostFailedGraph", _build_suite_most_failed_config); }
function update_suite_most_time_consuming_graph() { update_chart("suiteMostTimeConsumingGraph", _build_suite_most_time_consuming_config); }

export {
    create_suite_statistics_graph,
    create_suite_folder_donut_graph,
    create_suite_folder_fail_donut_graph,
    create_suite_duration_graph,
    create_suite_most_failed_graph,
    create_suite_most_time_consuming_graph,
    update_suite_statistics_graph,
    update_suite_folder_donut_graph,
    update_suite_folder_fail_donut_graph,
    update_suite_duration_graph,
    update_suite_most_failed_graph,
    update_suite_most_time_consuming_graph,
};