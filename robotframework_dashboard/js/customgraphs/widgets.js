import { escape_html } from "../escape.js";
import { settings, get_run_label } from "../variables/settings.js";
import { set_local_storage_item } from "../localstorage.js";
import { add_alert, generate_id } from "../common.js";
import { apply_widget_control_icons } from "../theme.js";
import { open_test_log } from "../log.js";
import { apply_label_click } from "../graph_creation/label_click.js";
import { use_logs } from "../variables/data.js";
import { open_custom_graph_runs_modal } from "../eventlisteners/custom_graph_runs_modal.js";
import { get_transformed_data } from "../filter/pipeline.js";
import { get_suite_data_exclusion, get_keyword_select_key, get_test_section_predicate } from "../graph_data/helpers.js";
import {
    set_fullscreen_state,
    filteredRuns,
    filteredSuites,
    filteredTests,
    filteredKeywords,
    filteredExceptions,
} from "../variables/globals.js";
import { CUSTOM_GRAPH_SECTIONS, validate_custom_graph_spec } from "./spec.js";
import { run_custom_graph_query } from "./engine.js";
import {
    build_custom_graph_chart_config,
    build_custom_graph_table_html,
    get_custom_graph_view_size,
    get_custom_graph_x_range,
    get_custom_graph_clicked_value,
    get_custom_graph_column_value,
    get_custom_graph_tooltip_content,
    get_custom_graph_run_tooltip_content,
} from "./viz.js";
import { show_custom_graph_tooltip, hide_custom_graph_tooltip } from "./tooltip.js";

// graphs switched to their data table with the "show data" button, for this page load only
const customGraphDataView = new Set();
// not kept on window like the built-in graphs: window[canvasId] would resolve to the canvas
// element itself (named element access), since custom graph ids are not declared up front
const customGraphCharts = new Map();
// column scrolling state per chart id: { start, count, total, spec, result }. Kept apart from the
// charts, so the scroll position survives the chart being recreated (fullscreen, edits, filters)
const customGraphViews = new Map();
// a mouse wheel notch is at least this many pixels; smaller deltas come from a touchpad
const CUSTOM_GRAPH_WHEEL_NOTCH = 40;
const CUSTOM_GRAPH_FILTER_SECTIONS = ["suite", "test", "keyword"];
const CUSTOM_GRAPH_FULLSCREEN_LIMIT_FACTOR = 5;
let customGraphFullscreenId = null;
let customGraphScrollY = 0;

// graphs written by hand into a json config may lack a (unique) id or a section; they get stable
// ones once, before the grids are built, and are saved. The index keeps a generated id the same
// across page loads, so the saved layout still matches until the graphs are saved
function normalize_custom_graphs() {
    const stored = Array.isArray(settings.customGraphs) ? settings.customGraphs : [];
    const graphs = stored
        .filter(graph => graph && typeof graph === "object" && !Array.isArray(graph))
        .map(graph => ({ ...graph }));
    const usedIds = new Set();
    const needsId = [];
    graphs.forEach((graph, index) => {
        if (!CUSTOM_GRAPH_SECTIONS.includes(graph.section)) graph.section = "run";
        if (typeof graph.id === "string" && /^[\w-]{1,40}$/.test(graph.id) && !usedIds.has(graph.id)) usedIds.add(graph.id);
        else needsId.push([graph, index]);
    });
    for (const [graph, index] of needsId) {
        let id = `graph${index}`;
        while (usedIds.has(id)) id += "x";
        graph.id = id;
        usedIds.add(id);
    }
    if (JSON.stringify(graphs) !== JSON.stringify(stored)) set_local_storage_item("customGraphs", graphs);
}

function get_custom_graphs(sectionKey = null) {
    const graphs = Array.isArray(settings.customGraphs) ? settings.customGraphs : [];
    return sectionKey ? graphs.filter(graph => graph.section === sectionKey) : graphs;
}

function get_custom_graph_data(spec) {
    if (spec.useGlobalFilters) {
        return { runs: filteredRuns, suites: filteredSuites, tests: filteredTests, keywords: filteredKeywords, exceptions: filteredExceptions };
    }
    return {
        runs: get_transformed_data("runs"),
        suites: get_transformed_data("suites"),
        tests: get_transformed_data("tests"),
        keywords: get_transformed_data("keywords"),
        exceptions: get_transformed_data("exceptions"),
    };
}

function get_custom_graph_select_value(id) {
    return document.getElementById(id)?.value ?? "";
}

// the section filters of the section a graph is placed in, applied with the same rules as the
// built-in graphs of that section; null when the graph does not follow them or its data is unrelated
function get_custom_graph_section_filter(spec) {
    if (!spec.useSectionFilters) return null;
    if (spec.section === "suite") {
        if (!document.getElementById("suiteSelectSuites")) return null;
        const exclude = get_suite_data_exclusion("suite");
        if (spec.source === "suites") return (row) => !exclude(row);
        if (spec.source === "tests") return (row) => !exclude({ name: row.suite.split(".").pop(), full_name: row.suite });
        return null;
    }
    if (spec.section === "test") {
        if (!document.getElementById("suiteSelectTests")) return null;
        if (spec.source === "tests") return get_test_section_predicate();
        if (spec.source === "suites") {
            const suite = get_custom_graph_select_value("suiteSelectTests") || "All";
            const usePaths = settings.switch.suitePathsTestSection;
            return (row) => suite === "All" || (usePaths ? row.full_name === suite : row.name === suite);
        }
        return null;
    }
    if (spec.section === "keyword" && spec.source === "keywords") {
        const selected = get_custom_graph_select_value("keywordSelect");
        if (!selected) return null;
        return (row) => get_keyword_select_key({ name: row.name, owner: row.library }) === selected;
    }
    return null;
}

// the Chart.js external tooltip of a graph with hover details
function render_custom_graph_tooltip(context, spec, result) {
    const { chart, tooltip } = context;
    const point = tooltip.dataPoints?.[0];
    const value = tooltip.opacity === 0 || !point ? null
        : get_custom_graph_clicked_value(spec, result, { datasetIndex: point.datasetIndex, index: point.dataIndex, element: point.element });
    if (!value) {
        hide_custom_graph_tooltip();
        return;
    }
    const canvas = chart.canvas.getBoundingClientRect();
    show_custom_graph_tooltip(get_custom_graph_tooltip_content(spec, result, value), canvas.left + tooltip.caretX, canvas.top + tooltip.caretY);
}

// replaces the tooltip on the canvas with the hover details element
function apply_custom_graph_details_tooltip(config, spec, result) {
    config.options.plugins.tooltip = { enabled: false, external: (context) => render_custom_graph_tooltip(context, spec, result) };
    // the details belong to one value, so the tooltip follows the value under the mouse instead of
    // listing every series of the column; a line is hard to hit exactly, so its nearest point counts
    config.options.interaction = { mode: "nearest", intersect: spec.viz.type !== "line" };
}

function destroy_custom_graph_chart(chartId) {
    if (customGraphCharts.has(chartId)) hide_custom_graph_tooltip();
    customGraphCharts.get(chartId)?.destroy();
    customGraphCharts.delete(chartId);
}

function create_custom_graph_chart(canvas, config) {
    destroy_custom_graph_chart(canvas.id);
    customGraphCharts.set(canvas.id, new Chart(canvas, config));
}

// the columns a graph with column scrolling shows: the previous position when the graph is
// redrawn, otherwise the most recent columns of a time ordered axis (the last ones, unless
// inverted) or the first ones of any other
function get_custom_graph_view(chartId, spec, result, count) {
    const previous = customGraphViews.get(chartId);
    const total = result.x.length;
    const maxStart = total - count;
    let start;
    if (previous && previous.count === count) {
        // a graph scrolled to its end stays there when new runs come in
        start = previous.start >= previous.total - previous.count ? maxStart : Math.min(previous.start, maxStart);
    } else {
        // an inverted time ordered axis has its most recent columns first
        const chronological = (result.xKind === "run" || result.xKind === "time") && spec.order === "auto" && !spec.invertOrder;
        start = chronological ? maxStart : 0;
    }
    const view = { start, count, total, spec, result };
    customGraphViews.set(chartId, view);
    return view;
}

function build_custom_graph_scroll_html(chartId) {
    return `<div class="custom-graph-scroll">
                <div class="custom-graph-canvas"><canvas id="${chartId}"></canvas></div>
                <div class="custom-graph-scrollbar"><div class="custom-graph-scrollbar-content"></div></div>
            </div>`;
}

// moves the scrollbar to the columns in view; the scrollbar content is as many times wider than
// the scrollbar as there are views of columns, so one column is clientWidth / count pixels
function sync_custom_graph_scrollbar(scrollbar, view) {
    scrollbar.firstElementChild.style.width = `${(view.total / view.count) * 100}%`;
    scrollbar.scrollLeft = view.start * (scrollbar.clientWidth / view.count);
}

function show_custom_graph_view(chartId, start) {
    const view = customGraphViews.get(chartId);
    const chart = customGraphCharts.get(chartId);
    if (!view || !chart || start === view.start) return;
    view.start = start;
    Object.assign(chart.options.scales.x, get_custom_graph_x_range(view.spec, view.result, start, view.count));
    chart.update("none"); // no animation
}

// wires the scrollbar of a freshly built scroll container: scrolling it pages the chart through
// the columns, shift + wheel (or a horizontal touchpad swipe) over the chart scrolls it
function setup_custom_graph_scroll(body, chartId) {
    const container = body.querySelector(".custom-graph-scroll");
    const scrollbar = body.querySelector(".custom-graph-scrollbar");
    scrollbar.addEventListener("scroll", () => {
        const view = customGraphViews.get(chartId);
        if (!view) return;
        const scrollable = scrollbar.scrollWidth - scrollbar.clientWidth;
        const maxStart = view.total - view.count;
        const start = scrollable > 0 ? Math.round((scrollbar.scrollLeft / scrollable) * maxStart) : 0;
        show_custom_graph_view(chartId, Math.max(0, Math.min(maxStart, start)));
    });
    container.addEventListener("wheel", (event) => {
        const view = customGraphViews.get(chartId);
        // return if scroll not mostly horizontal (on touchpad for example)
        if (!view || (!event.shiftKey && Math.abs(event.deltaX) <= Math.abs(event.deltaY))) return;
        event.preventDefault();
        // browsers report shift + wheel as deltaX or as deltaY, depending on the browser and OS
        let delta = event.deltaX || event.deltaY;
        if (event.deltaMode !== WheelEvent.DOM_DELTA_PIXEL) delta *= CUSTOM_GRAPH_WHEEL_NOTCH;
        const columnWidth = scrollbar.clientWidth / view.count;
        // a wheel notch moves at least one column, a touchpad keeps scrolling smoothly
        if (Math.abs(delta) >= CUSTOM_GRAPH_WHEEL_NOTCH && Math.abs(delta) < columnWidth) delta = Math.sign(delta) * columnWidth;
        scrollbar.scrollLeft += delta;
    }, { passive: false }); // prevent default handling from browser
    // a graph drawn while hidden (builder tab, collapsed section) has a scrollbar without a width;
    // it is moved to the columns in view once it gets one, and again after every resize
    const observer = new ResizeObserver(() => {
        // the scrollbar is replaced when the graph switches to a table, a message or no scrolling
        if (!scrollbar.isConnected) {
            observer.disconnect();
            return;
        }
        const view = customGraphViews.get(chartId);
        if (view) sync_custom_graph_scrollbar(scrollbar, view);
    });
    observer.observe(scrollbar);
}

// opens the log behind a value: directly when one run is behind it, else after picking a run
function open_custom_graph_log(spec, result, value) {
    if (!value || value.runs.length === 0) return;
    if (value.runs.length === 1) open_test_log(value.runs[0].runStart, value.runs[0].id);
    else open_custom_graph_runs_modal(value.name, value.runs, (runStart, runLabel) => get_custom_graph_run_tooltip_content(spec, result, value, runStart, runLabel));
}

// a click on a value opens the log of the runs behind it, a click on a label of the category axis
// the runs of its whole column. A donut has no axis, and a line over runs a time axis without labels
function apply_custom_graph_log_click(config, spec, result) {
    if (spec.viz.type !== "donut" && !(spec.viz.type === "line" && result.xKind === "run")) {
        // the labels the click reports are the column indexes: two columns can share a label (runs
        // with the same name), and the chart labels of a heatmap are its keys
        apply_label_click(config, column => open_custom_graph_log(spec, result, get_custom_graph_column_value(spec, result, column)),
            { labels: result.x.map((_key, index) => index) });
    }
    // the bar click of apply_label_click knows only the column, a value is one series of it: bars
    // react to the whole column (interaction mode "x"), the log belongs to the clicked part
    config.options.onClick = (event, _elements, chart) => {
        const [clicked] = chart.getElementsAtEventForMode(event, "nearest", { intersect: true }, false);
        open_custom_graph_log(spec, result, get_custom_graph_clicked_value(spec, result, clicked));
    };
}

function show_custom_graph_message(body, chartId, message) {
    destroy_custom_graph_chart(chartId);
    body.innerHTML = `<div class="custom-graph-message">${escape_html(message)}</div>`;
}

// draws one spec into a graph body: a chart, its data table, or a message explaining why there
// is nothing to show. Shared by the grid tiles and the builder preview
function draw_custom_graph_into(body, rawSpec, chartId, { forceCreate = false, showTable = false, fullscreen = false, logLinks = true } = {}) {
    const { spec, errors } = validate_custom_graph_spec(rawSpec);
    if (errors.length > 0) {
        show_custom_graph_message(body, chartId, errors[0]);
        return;
    }
    // like the built-in top 10 -> top 50, fullscreen shows more of a limited graph
    if (fullscreen && spec.limit > 0) spec.limit = Math.min(500, spec.limit * CUSTOM_GRAPH_FULLSCREEN_LIMIT_FACTOR);
    let result;
    try {
        result = run_custom_graph_query(spec, get_custom_graph_data(spec), {
            runLabel: get_run_label,
            rowFilter: get_custom_graph_section_filter(spec),
            suitePaths: settings.switch.suitePathsTestSection === true,
        });
    } catch (error) {
        console.error("Custom graph could not be calculated", error);
        show_custom_graph_message(body, chartId, "This graph could not be calculated");
        return;
    }
    if (result.x.length === 0 || result.series.length === 0) {
        show_custom_graph_message(body, chartId, "No data for the current filters");
        return;
    }
    if (showTable || spec.viz.type === "table") {
        destroy_custom_graph_chart(chartId);
        body.innerHTML = build_custom_graph_table_html(spec, result);
        return;
    }
    const viewSize = get_custom_graph_view_size(spec, result);
    const view = viewSize > 0 ? get_custom_graph_view(chartId, spec, result, viewSize) : null;
    if (!view) customGraphViews.delete(chartId);
    const canvas = body.querySelector("canvas");
    if (!canvas || canvas.id !== chartId || !!view !== !!body.querySelector(".custom-graph-scroll")) {
        destroy_custom_graph_chart(chartId);
        body.innerHTML = view ? build_custom_graph_scroll_html(chartId) : `<canvas id="${chartId}"></canvas>`;
        if (view) setup_custom_graph_scroll(body, chartId);
        forceCreate = true;
    }
    const config = build_custom_graph_chart_config(spec, result, view);
    if (spec.viz.details) apply_custom_graph_details_tooltip(config, spec, result);
    if (use_logs && logLinks) apply_custom_graph_log_click(config, spec, result);
    const chart = customGraphCharts.get(chartId);
    if (forceCreate || !chart) {
        create_custom_graph_chart(body.querySelector("canvas"), config);
    } else {
        chart.data = config.data;
        chart.options = config.options;
        chart.update();
    }
    if (view) sync_custom_graph_scrollbar(body.querySelector(".custom-graph-scrollbar"), view);
}

function draw_custom_graph(graph, forceCreate = false) {
    const body = document.getElementById(`customGraph-${graph.id}-body`);
    if (!body) return;
    draw_custom_graph_into(body, graph, `customGraph-${graph.id}-graph`, {
        forceCreate,
        showTable: customGraphDataView.has(graph.id),
        fullscreen: customGraphFullscreenId === graph.id,
    });
}

// redraws the graphs that follow the section filters of sectionKey, after one of them changed
function update_section_custom_graphs(sectionKey) {
    for (const graph of get_custom_graphs(sectionKey)) {
        if (graph.useSectionFilters) draw_custom_graph(graph, false);
    }
}

// mirrors the fullscreen toggle of the built-in graphs (graph_view_buttons.js): the same classes,
// scroll lock and moved section filters, so the Escape handler there closes custom graphs too
function toggle_custom_graph_fullscreen(id, entering) {
    const graph = get_custom_graphs().find(item => item.id === id);
    const item = document.querySelector(`[data-gs-id="customGraph-${CSS.escape(id)}"]`);
    const content = item?.querySelector(".grid-stack-item-content");
    if (!graph || !content) return;
    if (entering) customGraphScrollY = window.scrollY;
    customGraphFullscreenId = entering ? id : null;
    set_fullscreen_state(entering, entering ? `customGraph-${id}-Fullscreen` : "");
    document.getElementById("navigation").style.display = entering ? "none" : "";
    document.getElementById(`customGraph-${id}-Fullscreen`).hidden = entering;
    document.getElementById(`customGraph-${id}-Close`).hidden = !entering;
    content.classList.toggle("fullscreen", entering);
    document.body.classList.toggle("lock-scroll", entering);
    document.documentElement.classList.toggle("html-scroll", !entering);

    if (graph.useSectionFilters && CUSTOM_GRAPH_FILTER_SECTIONS.includes(graph.section)) {
        const filters = document.getElementById(`${graph.section}SectionFilters`);
        const container = document.getElementById(`${graph.section}SectionFiltersContainer`);
        if (filters && container) {
            if (entering) content.insertBefore(filters, content.firstChild);
            else container.insertBefore(filters, container.firstChild);
        }
    }
    setTimeout(() => {
        // a fixed body height keeps Chart.js from resizing the canvas in a loop
        const body = content.querySelector(".graph-body");
        if (body) body.style.height = entering ? `${body.clientHeight}px` : "";
        draw_custom_graph(graph, true);
        if (!entering) window.scrollTo({ top: customGraphScrollY, behavior: "auto" });
    }, 0);
}

function build_custom_graph_html(graph, editMode) {
    const id = escape_html(graph.id);
    const controls = editMode
        ? `<a class="edit-custom-graph information" data-title="Edit graph" data-graph-id="${id}"></a>
           <a class="duplicate-custom-graph information" data-title="Duplicate graph" data-graph-id="${id}"></a>
           <a class="copy-custom-graph information" data-title="Copy graph definition" data-graph-id="${id}"></a>
           <a class="move-to-first-graph information" data-title="Move to First"></a>
           <a class="move-to-last-graph information" data-title="Move to Last"></a>
           <a class="delete-custom-graph information" data-title="Remove graph" data-graph-id="${id}"></a>`
        : `<a class="data-custom-graph information" data-title="Show data / graph" data-graph-id="${id}"></a>
           <a class="fullscreen-graph information" id="customGraph-${id}-Fullscreen" data-title="Fullscreen" data-graph-id="${id}"></a>
           <a class="close-graph information" id="customGraph-${id}-Close" data-title="Close" data-graph-id="${id}" hidden></a>`;
    return `<div class="graph-header">
                <h6 id="customGraph-${id}-title">${escape_html(graph.title)}</h6>
                <div class="graph-controls custom-graph-controls">${controls}</div>
            </div>
            <div class="graph-body custom-graph-body" id="customGraph-${id}-body"></div>`;
}

function add_custom_graph_tile(gridStack, graph, editMode, saved = null) {
    const item = document.createElement("div");
    item.classList.add("grid-stack-item");
    item.setAttribute("gs-w", saved ? saved.w : 4);
    item.setAttribute("gs-h", saved ? saved.h : 4);
    if (saved) {
        item.setAttribute("gs-x", saved.x);
        item.setAttribute("gs-y", saved.y);
    }
    item.setAttribute("gs-min-w", 3);
    item.setAttribute("gs-min-h", 3);
    item.setAttribute("gs-max-w", 12);
    item.setAttribute("gs-max-h", 12);
    item.setAttribute("data-gs-id", `customGraph-${graph.id}`);
    item.innerHTML = `<div class="grid-stack-item-content">${build_custom_graph_html(graph, editMode)}</div>`;
    gridStack.makeWidget(item);
    return item;
}

// only places the tiles; the charts are drawn by create_custom_graphs once the grids are laid out
function render_custom_graphs(gridStack, sectionKey, editMode) {
    const gridId = `grid${sectionKey.charAt(0).toUpperCase() + sectionKey.slice(1)}`;
    const savedLayout = settings.layouts?.[gridId] ? JSON.parse(settings.layouts[gridId]) : null;
    for (const graph of get_custom_graphs(sectionKey)) {
        const saved = savedLayout?.find(layout => layout.id === `customGraph-${graph.id}`);
        add_custom_graph_tile(gridStack, graph, editMode, saved);
    }
}

function create_custom_graphs() {
    for (const graph of get_custom_graphs()) draw_custom_graph(graph, true);
}

function update_custom_graphs() {
    for (const graph of get_custom_graphs()) draw_custom_graph(graph, false);
}

function get_custom_graph_grid(sectionKey) {
    return window[`grid${sectionKey.charAt(0).toUpperCase() + sectionKey.slice(1)}`];
}

// saves a spec coming from the builder: replaces the graph with editingId, or adds a new one
function save_custom_graph(spec, sectionKey, editingId = null) {
    const graphs = [...get_custom_graphs()];
    if (editingId) {
        const index = graphs.findIndex(graph => graph.id === editingId);
        if (index === -1) return;
        const graph = { ...spec, id: editingId, section: graphs[index].section };
        graphs[index] = graph;
        set_local_storage_item("customGraphs", graphs);
        const title = document.getElementById(`customGraph-${editingId}-title`);
        if (title) title.textContent = graph.title;
        draw_custom_graph(graph, true);
    } else {
        const graph = { ...spec, id: generate_id(), section: sectionKey };
        graphs.push(graph);
        set_local_storage_item("customGraphs", graphs);
        const grid = get_custom_graph_grid(sectionKey);
        if (grid) {
            const item = add_custom_graph_tile(grid, graph, true);
            apply_widget_control_icons(item);
            draw_custom_graph(graph, true);
        }
    }
    document.dispatchEvent(new CustomEvent("layout-user-action"));
}

function duplicate_custom_graph(id) {
    const source = get_custom_graphs().find(graph => graph.id === id);
    if (!source) return;
    const title = `${source.title} (copy)`.slice(0, 60);
    save_custom_graph({ ...structuredClone(source), title }, source.section);
}

function delete_custom_graph(id, gridStack) {
    destroy_custom_graph_chart(`customGraph-${id}-graph`);
    const item = gridStack?.el?.querySelector(`[data-gs-id="customGraph-${CSS.escape(id)}"]`);
    if (item) gridStack.removeWidget(item);
    set_local_storage_item("customGraphs", get_custom_graphs().filter(graph => graph.id !== id));
    customGraphDataView.delete(id);
    customGraphViews.delete(`customGraph-${id}-graph`);
    document.dispatchEvent(new CustomEvent("layout-user-action"));
}

function copy_custom_graph_definition(id) {
    const graph = get_custom_graphs().find(item => item.id === id);
    if (!graph) return;
    const { id: _id, section: _section, ...definition } = validate_custom_graph_spec(graph).spec;
    const text = JSON.stringify(definition, null, 2);
    if (!navigator.clipboard) {
        add_alert("Copying is not available here; the JSON tab of the edit dialog shows the graph definition", "danger");
        return;
    }
    navigator.clipboard.writeText(text)
        .then(() => add_alert("Graph definition copied to the clipboard", "success"))
        .catch(() => add_alert("Could not copy the graph definition", "danger"));
}

// one delegated listener for every tile button, so tiles added or re-rendered later need no wiring.
// open_builder(sectionKey, graph) opens the edit dialog; it is passed in so this module does not
// import the builder, which imports this module
function setup_custom_graph_buttons(open_builder) {
    document.addEventListener("click", (event) => {
        const button = event.target.closest(".edit-custom-graph, .duplicate-custom-graph, .delete-custom-graph, .data-custom-graph, .copy-custom-graph, .custom-graph-controls .fullscreen-graph, .custom-graph-controls .close-graph");
        if (!button) return;
        const id = button.dataset.graphId;
        if (button.classList.contains("fullscreen-graph") || button.classList.contains("close-graph")) {
            toggle_custom_graph_fullscreen(id, button.classList.contains("fullscreen-graph"));
            return;
        }
        if (button.classList.contains("edit-custom-graph")) {
            const graph = get_custom_graphs().find(item => item.id === id);
            if (graph) open_builder(graph.section, graph);
        } else if (button.classList.contains("duplicate-custom-graph")) {
            duplicate_custom_graph(id);
        } else if (button.classList.contains("delete-custom-graph")) {
            const gridEl = button.closest(".grid-stack");
            delete_custom_graph(id, gridEl ? window[gridEl.id] : null);
        } else if (button.classList.contains("data-custom-graph")) {
            if (customGraphDataView.has(id)) customGraphDataView.delete(id);
            else customGraphDataView.add(id);
            const graph = get_custom_graphs().find(item => item.id === id);
            if (graph) draw_custom_graph(graph, true);
        } else if (button.classList.contains("copy-custom-graph")) {
            copy_custom_graph_definition(id);
        }
    });
    // the built-in section filter listeners update their own graphs; this follows along for the
    // custom graphs (the event bubbles here after those listeners ran)
    document.addEventListener("change", (event) => {
        const filters = event.target.closest("#suiteSectionFilters, #testSectionFilters, #keywordSectionFilters");
        if (filters) update_section_custom_graphs(filters.id.replace("SectionFilters", ""));
    });
}

export {
    normalize_custom_graphs,
    render_custom_graphs,
    create_custom_graphs,
    update_custom_graphs,
    update_section_custom_graphs,
    save_custom_graph,
    draw_custom_graph_into,
    destroy_custom_graph_chart,
    get_custom_graph_data,
    setup_custom_graph_buttons,
};
