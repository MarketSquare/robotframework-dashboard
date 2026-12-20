import { settings } from "./variables/settings.js";
import { set_local_storage_item, with_batched_settings_write } from "./localstorage.js";
import { graphMetadata } from "./variables/graphmetadata.js";
import { space_to_camelcase, add_alert } from "./common.js";
import { gridEditMode } from "./variables/globals.js";
import {
    gridUnified,
    gridRun,
    gridSuite,
    gridTest,
    gridKeyword,
    gridCompare
} from "./variables/globals.js"; // they are used in the window[grid] references
import { setup_data_and_graphs } from "./menu.js";
import {
    render_custom_stat_widgets,
    setup_add_stat_widget_modal,
    wire_delete_buttons,
    open_add_stat_widget_modal,
} from "./statwidgets.js";
import {
    render_custom_link_widgets,
    setup_add_link_widget_modal,
    wire_link_delete_buttons,
    open_add_link_widget_modal,
} from "./linkwidgets.js";
import {
    render_custom_sections,
    setup_add_custom_section_modal,
    wire_delete_section_buttons,
    open_add_custom_section_modal,
} from "./customsections.js";
import { normalize_custom_graphs, render_custom_graphs, setup_custom_graph_buttons } from "./customgraphs/widgets.js";
import { open_custom_graph_builder, setup_custom_graph_builder } from "./customgraphs/builder.js";
import { t, translate_element } from "./i18n/i18n.js";

// Layout history state for undo/redo in edit mode
let layoutHistory = [];
let layoutHistoryIndex = -1;
let applyingSnapshot = false;

function capture_settings_snapshot() {
    return {
        layouts: JSON.parse(JSON.stringify(settings.layouts || {})),
        statWidgets: JSON.parse(JSON.stringify(settings.statWidgets || [])),
        linkWidgets: JSON.parse(JSON.stringify(settings.linkWidgets || [])),
        customSections: JSON.parse(JSON.stringify(settings.customSections || [])),
        customGraphs: JSON.parse(JSON.stringify(settings.customGraphs || [])),
        view: {
            dashboard: {
                graphs: {
                    show: [...(settings.view.dashboard.graphs.show || [])],
                    hide: [...(settings.view.dashboard.graphs.hide || [])],
                },
                sections: {
                    show: [...(settings.view.dashboard.sections.show || [])],
                    hide: [...(settings.view.dashboard.sections.hide || [])],
                },
            },
            unified: {
                graphs: {
                    show: [...(settings.view.unified.graphs.show || [])],
                    hide: [...(settings.view.unified.graphs.hide || [])],
                },
            },
            compare: {
                graphs: {
                    show: [...(settings.view.compare.graphs.show || [])],
                    hide: [...(settings.view.compare.graphs.hide || [])],
                },
            },
            tables: {
                graphs: {
                    show: [...(settings.view.tables.graphs.show || [])],
                    hide: [...(settings.view.tables.graphs.hide || [])],
                },
            },
            overview: {
                sections: {
                    show: [...(settings.view.overview.sections.show || [])],
                },
            },
        },
    };
}

function capture_dom_snapshot() {
    const snapshot = {
        layouts: {},
        statWidgets: JSON.parse(JSON.stringify(settings.statWidgets || [])),
        linkWidgets: JSON.parse(JSON.stringify(settings.linkWidgets || [])),
        customSections: JSON.parse(JSON.stringify(settings.customSections || [])),
        customGraphs: JSON.parse(JSON.stringify(settings.customGraphs || [])),
        view: {
            dashboard: { graphs: { show: [], hide: [] }, sections: { show: [], hide: [] } },
            unified: { graphs: { show: [], hide: [] } },
            compare: { graphs: { show: [], hide: [] } },
            tables: { graphs: { show: [], hide: [] } },
            overview: { sections: { show: [] } },
        },
    };

    // GridStack graph positions and show/hide state
    const grids = document.querySelectorAll(".grid-stack");
    grids.forEach(grid => {
        const nodes = window[grid.id]?.engine?.nodes;
        if (nodes) {
            const layout = nodes.map(w => {
                const id = w.el?.getAttribute('data-gs-id');
                return id ? { x: w.x, y: w.y, w: w.w, h: w.h, id } : null;
            }).filter(Boolean);
            if (layout.length > 0) {
                snapshot.layouts[grid.id] = JSON.stringify(layout);
            }
        }
        document.querySelectorAll(`#${grid.id} .shown-graph:not([hidden])`).forEach(btn => {
            const label = graphMetadata.find(g => g.key === btn.id.replace("Shown", ""))?.label;
            if (!label) return;
            if (grid.id.includes("Compare")) snapshot.view.compare.graphs.show.push(label);
            else if (grid.id.includes("Unified")) snapshot.view.unified.graphs.show.push(label);
            else snapshot.view.dashboard.graphs.show.push(label);
        });
        document.querySelectorAll(`#${grid.id} .hidden-graph:not([hidden])`).forEach(btn => {
            const label = graphMetadata.find(g => g.key === btn.id.replace("Hidden", ""))?.label;
            if (!label) return;
            if (grid.id.includes("Compare")) snapshot.view.compare.graphs.hide.push(label);
            else if (grid.id.includes("Unified")) snapshot.view.unified.graphs.hide.push(label);
            else snapshot.view.dashboard.graphs.hide.push(label);
        });
    });

    // Table show/hide and order
    const shownTables = [...document.querySelectorAll("#gridTable .shown-graph:not([hidden])")]
        .map(el => graphMetadata.find(g => g.key === el.id.replace("Shown", ""))?.label).filter(Boolean);
    const hiddenTables = [...document.querySelectorAll("#gridTable .hidden-graph:not([hidden])")]
        .map(el => graphMetadata.find(g => g.key === el.id.replace("Hidden", ""))?.label).filter(Boolean);
    if (shownTables.length + hiddenTables.length > 0) {
        snapshot.view.tables.graphs.show = shownTables;
        snapshot.view.tables.graphs.hide = hiddenTables;
    }

    // Inactive mode's grids are empty in the DOM, so the scan above leaves their show/hide
    // arrays as []. Preserve the current settings for whichever mode is not active so that
    // undo/redo in one mode doesn't wipe the graph visibility of the other mode.
    if (settings.show.unified) {
        // Unified is active: dashboard section grids are empty, preserve their graph settings
        snapshot.view.dashboard.graphs.show = JSON.parse(JSON.stringify(settings.view.dashboard.graphs.show || []));
        snapshot.view.dashboard.graphs.hide = JSON.parse(JSON.stringify(settings.view.dashboard.graphs.hide || []));
    } else {
        // Dashboard is active: unified grid is empty, preserve its graph settings
        snapshot.view.unified.graphs.show = JSON.parse(JSON.stringify(settings.view.unified.graphs.show || []));
        snapshot.view.unified.graphs.hide = JSON.parse(JSON.stringify(settings.view.unified.graphs.hide || []));
    }

    // Dashboard section order and show/hide
    const shownDashSections = [...document.querySelectorAll("#dashboard .shown-section:not([hidden])")]
        .map(el => {
            let key = el.id.replace("SectionShown", "");
            key = key.charAt(0).toUpperCase() + key.slice(1);
            return `${key} Statistics`;
        });
    const hiddenDashSections = [...document.querySelectorAll("#dashboard .hidden-section:not([hidden])")]
        .map(el => {
            let key = el.id.replace("SectionHidden", "");
            key = key.charAt(0).toUpperCase() + key.slice(1);
            return `${key} Statistics`;
        });
    if (shownDashSections.length + hiddenDashSections.length > 0) {
        snapshot.view.dashboard.sections.show = shownDashSections;
        snapshot.view.dashboard.sections.hide = hiddenDashSections;
    }

    // Overview section order
    const shownOverviewSections = [...document.querySelectorAll("#overview .move-up-section")]
        .map(el => el.id === "overviewSectionMoveUp" ? "Overview Statistics" : el.id.replace("SectionMoveUp", ""));
    if (shownOverviewSections.length > 0) {
        snapshot.view.overview.sections.show = shownOverviewSections;
    }

    return snapshot;
}

function push_layout_snapshot(snapshot) {
    if (applyingSnapshot) return;
    layoutHistory = layoutHistory.slice(0, layoutHistoryIndex + 1);
    layoutHistory.push(snapshot);
    layoutHistoryIndex = layoutHistory.length - 1;
    update_history_buttons();
}

function apply_layout_snapshot(snapshot) {
    applyingSnapshot = true;
    settings.layouts = JSON.parse(JSON.stringify(snapshot.layouts));
    set_local_storage_item('statWidgets', JSON.parse(JSON.stringify(snapshot.statWidgets || [])));
    set_local_storage_item('linkWidgets', JSON.parse(JSON.stringify(snapshot.linkWidgets || [])));
    set_local_storage_item('customSections', JSON.parse(JSON.stringify(snapshot.customSections || [])));
    set_local_storage_item('customGraphs', JSON.parse(JSON.stringify(snapshot.customGraphs || [])));
    settings.view.dashboard.graphs.show = [...snapshot.view.dashboard.graphs.show];
    settings.view.dashboard.graphs.hide = [...snapshot.view.dashboard.graphs.hide];
    settings.view.dashboard.sections.show = [...snapshot.view.dashboard.sections.show];
    settings.view.dashboard.sections.hide = [...snapshot.view.dashboard.sections.hide];
    settings.view.unified.graphs.show = [...snapshot.view.unified.graphs.show];
    settings.view.unified.graphs.hide = [...snapshot.view.unified.graphs.hide];
    settings.view.compare.graphs.show = [...snapshot.view.compare.graphs.show];
    settings.view.compare.graphs.hide = [...snapshot.view.compare.graphs.hide];
    settings.view.tables.graphs.show = [...snapshot.view.tables.graphs.show];
    settings.view.tables.graphs.hide = [...snapshot.view.tables.graphs.hide];
    settings.view.overview.sections.show = [...snapshot.view.overview.sections.show];
    setup_data_and_graphs();
    const on_finalized = () => {
        applyingSnapshot = false;
        document.removeEventListener("graphs-finalized", on_finalized);
    };
    document.addEventListener("graphs-finalized", on_finalized);
}

function update_history_buttons() {
    const undoBtn = document.getElementById("undoLayout");
    const redoBtn = document.getElementById("redoLayout");
    if (!undoBtn || !redoBtn) return;
    const canUndo = layoutHistoryIndex > 0;
    const canRedo = layoutHistoryIndex < layoutHistory.length - 1;
    undoBtn.classList.toggle("layout-history-disabled", !canUndo);
    redoBtn.classList.toggle("layout-history-disabled", !canRedo);
}

function capture_dom_snapshot_and_push() {
    if (applyingSnapshot) return;
    push_layout_snapshot(capture_dom_snapshot());
}

// function to order the sections according to the config
function setup_section_order() {
    // Show unified when dashboard menu is active AND unified mode is on
    document.getElementById("unified").hidden = !(settings.menu.dashboard && settings.show.unified);
    document.getElementById("overview").hidden = !settings.menu.overview;
    document.getElementById("dashboard").hidden = !(settings.menu.dashboard && !settings.show.unified);
    document.getElementById("compare").hidden = !settings.menu.compare;
    document.getElementById("tables").hidden = !settings.menu.tables;
    const order_sections = (sectionsConfig, topAnchorId) => {
        let prevEl = document.getElementById(topAnchorId);
        // Show
        for (const section of sectionsConfig.show) {
            let sectionId;
            if (topAnchorId !== "topOverviewSection") {
                // 1. Keep overview statistics as-is (camel-cased id)
                sectionId = space_to_camelcase(section + "Section");
            } else {
                // 2. For overview non-defaults, use raw id pattern: section+"Section"
                sectionId = section + "Section";
            }
            const sectionEl = document.getElementById(sectionId);
            if (!sectionEl) continue;
            if (topAnchorId === "topDashboardSection") {
                sectionEl.hidden = false;
            }
            prevEl.after(sectionEl);
            prevEl = sectionEl;
        }
        // Hide
        for (const section of sectionsConfig.hide) {
            const sectionId = space_to_camelcase(section + "Section");
            const sectionEl = document.getElementById(sectionId);
            if (!sectionEl) continue;
            if (gridEditMode) {
                sectionEl.hidden = false;
                prevEl.after(sectionEl);
                prevEl = sectionEl;
            } else {
                sectionEl.hidden = true;
            }
        }
    };

    order_sections(settings.view.dashboard.sections, "topDashboardSection");
    order_sections(settings.view.overview.sections, "topOverviewSection");

    // expand only the top section in the overview page
    const overviewBars = document.querySelectorAll("#overview .overview-bar:not([hidden])");
    overviewBars.forEach((bar, i) => {
        const btn = bar.querySelector(".collapse-icon");
        const isExpanded = !!btn.querySelector(".lucide-chevron-down-icon");
        const isCollapsed = !!btn.querySelector(".lucide-chevron-right-icon");
        if (i === 0) {
            if (isCollapsed) {
                btn.click();
            }
            return;
        }
        if (isExpanded) {
            btn.click();
        }
    });

    if (gridEditMode) {
        document.querySelectorAll(".add-stat-widget-header").forEach(btn => { btn.hidden = false })
        document.querySelectorAll(".add-link-widget-header").forEach(btn => { btn.hidden = false })
        document.querySelectorAll(".add-custom-graph-header").forEach(btn => { btn.hidden = false })
        document.querySelectorAll(".add-section-header").forEach(btn => { btn.hidden = false })
        document.querySelectorAll(".move-up-section").forEach(btn => { btn.hidden = false })
        document.querySelectorAll(".move-down-section").forEach(btn => { btn.hidden = false })
        document.querySelectorAll(".shown-section, .hidden-section").forEach(btn => {
            // the section name save_layout stores for this button: runSectionShown -> "Run Statistics"
            const key = btn.id.replace(/Section(Shown|Hidden)$/, "");
            const sectionName = `${key.charAt(0).toUpperCase()}${key.slice(1)} Statistics`;
            // Decide context: dashboard or overview based on the containing section/card
            const isOverview = !!btn.closest('#overview');
            const showList = isOverview
                ? settings.view.overview.sections.show
                : settings.view.dashboard.sections.show;

            const shouldShow = showList.includes(sectionName);

            if (btn.classList.contains("shown-section")) {
                btn.hidden = !shouldShow;
            } else if (btn.classList.contains("hidden-section")) {
                btn.hidden = shouldShow;
            }
        });
    } else {
        document.querySelectorAll(".add-stat-widget-header").forEach(btn => { btn.hidden = true })
        document.querySelectorAll(".add-link-widget-header").forEach(btn => { btn.hidden = true })
        document.querySelectorAll(".add-custom-graph-header").forEach(btn => { btn.hidden = true })
        document.querySelectorAll(".add-section-header").forEach(btn => { btn.hidden = true })
        document.querySelectorAll(".move-up-section").forEach(btn => { btn.hidden = true })
        document.querySelectorAll(".move-down-section").forEach(btn => { btn.hidden = true })
        document.querySelectorAll(".shown-section").forEach(btn => { btn.hidden = true })
        document.querySelectorAll(".hidden-section").forEach(btn => { btn.hidden = true })
    }
}

// function to order the grphs according to the localstorage config
function setup_graph_order() {
    normalize_custom_graphs()
    setup_grid_graphs("Unified")
    setup_grid_graphs("Run")
    setup_grid_graphs("Suite")
    setup_grid_graphs("Test")
    setup_grid_graphs("Keyword")
    setup_grid_graphs("Compare")
    setup_tables()
}

function setup_grid_graphs(section) {
    const grid = `grid${section}`;
    const gridConfig = {
        cellHeight: 100,
        float: false,
        resizable: { handles: 'all' }
    };

    const initialize_grid = () => {
        const gridElement = document.getElementById(grid);
        return GridStack.init(gridConfig, gridElement);
    };

    if (!window[grid] || typeof window[grid].destroy !== 'function') {
        window[grid] = initialize_grid();
    } else {
        window[grid].destroy();
        const parentElement = document.getElementById(`${section.toLowerCase()}StatisticsSection`);
        parentElement.insertAdjacentHTML('beforeend', `<div class="card-body grid-stack" id="${grid}"></div>`);
        window[grid] = initialize_grid();
    }

    if (!gridEditMode) {
        window[grid].disable();
    } else {
        window[grid].on('dragstop resizestop', () => capture_dom_snapshot_and_push());
    }

    const sectionDataHidden = document.getElementById(`${section.toLowerCase()}DataHidden`);
    if (sectionDataHidden?.children.length > 0) {
        sectionDataHidden.innerHTML = "";
    }

    // Determine which graphs to show/hide based on mode and section
    const is_unified = settings.show.unified;
    let graph_show = [];
    let graph_hide = [];
    if (section === "Compare") {
        // Compare graphs always render in their own grid
        graph_show = [...settings.view.compare.graphs.show];
        graph_hide = [...settings.view.compare.graphs.hide];
    } else if (is_unified && section === "Unified") {
        // Unified mode: show all dashboard graphs in the unified grid
        graph_show = [...settings.view.unified.graphs.show];
        graph_hide = [...settings.view.unified.graphs.hide];
    } else if (!is_unified && section !== "Unified") {
        // Dashboard mode: show only section-specific graphs in their respective grids
        graph_show = [...settings.view.dashboard.graphs.show];
        graph_hide = [...settings.view.dashboard.graphs.hide];
    } else {
        // Skip processing if unified mode but not unified section, or vice versa
        return;
    }

    const saved_layout = settings.layouts?.[grid] ? JSON.parse(settings.layouts[grid]) : null;
    const default_size = { w: 4, h: 4 };
    const max_columns = 12;
    let current_x = 0;
    let current_y = 0;

    const get_next_position = (w = default_size.w) => {
        const pos = { x: current_x, y: current_y };
        current_x += w;
        if (current_x >= max_columns) {
            current_x = 0;
            current_y += default_size.h;
        }
        return pos;
    };

    const graph_enabled = (graph) => settings.show.notes === true || !graphMetadata.find(g => g.label === graph)?.requiresNotes;
    const process_graphs_with_layout = (graphs, is_visible) => {
        graphs
            .filter(graph => graph.startsWith(section === "Unified" ? "" : section))
            .filter(graph_enabled)
            .forEach(graph => {
                const graphMeta = graphMetadata.find(g => g.label === graph);
                const size = graphMeta?.defaultSize || default_size;
                const layout = saved_layout?.find(g => g.id === graph);
                if (saved_layout && layout) {
                    add_graph(layout.id, layout.x, layout.y, layout.w, layout.h, is_visible);
                } else {
                    const pos = get_next_position(size.w);
                    add_graph(graph, pos.x, pos.y, size.w, size.h, is_visible);
                }
            });
    };

    if (gridEditMode) {
        process_graphs_with_layout(graph_show, true);
        process_graphs_with_layout(graph_hide, false);
    } else {
        process_graphs_with_layout(graph_show, true);
        graph_hide
            .filter(graph => graph.startsWith(section === "Unified" ? "" : section))
            .filter(graph_enabled)
            .forEach(graph => add_hidden_graph(graph));
    }

    function add_graph(id, x, y, w, h, shown = true) {
        const item = document.createElement("div");
        item.classList.add("grid-stack-item");
        item.setAttribute("gs-x", x);
        item.setAttribute("gs-y", y);
        item.setAttribute("gs-w", w);
        const graphConfig = graphMetadata.find(g => g.label == id);
        const minW = graphConfig?.minSize?.w ?? 3;
        const minH = graphConfig?.minSize?.h ?? 3;
        item.setAttribute("gs-min-w", minW);
        item.setAttribute("gs-max-w", 12);
        item.setAttribute("gs-h", h);
        item.setAttribute("gs-min-h", minH);
        item.setAttribute("gs-max-h", 12);
        item.setAttribute("data-gs-id", id);

        // showGraphHidden, hideGraphHidden
        var html = `<div class="grid-stack-item-content">${graphConfig.html}</div>`;
        if (gridEditMode) {
            if (shown) {
                html = html.replace("showGraphHidden", "")
                html = html.replace("hideGraphHidden", "hidden")
            } else {
                html = html.replace("showGraphHidden", "hidden")
                html = html.replace("hideGraphHidden", "")
            }
            html = html.replace("moveToFirstHidden", "")
            html = html.replace("moveToLastHidden", "")
        } else {
            html = html.replace("showGraphHidden", "hidden")
            html = html.replace("hideGraphHidden", "hidden")
            html = html.replace("moveToFirstHidden", "hidden")
            html = html.replace("moveToLastHidden", "hidden")
        }
        item.innerHTML = html
        translate_element(item);
        window[grid].makeWidget(item);
        if (settings.show.unified && section === "Unified") {
            document.getElementById(`${graphConfig.key}Title`).innerText = t(`graphs.${graphConfig.key}`);
        }
    }

    function add_hidden_graph(id) {
        sectionDataHidden.insertAdjacentHTML("beforeend", graphMetadata.find(g => g.label == id).html);
        translate_element(sectionDataHidden);
    }

    if (section !== "Compare") {
        const sectionKey = section.toLowerCase();
        render_custom_stat_widgets(window[grid], sectionKey, gridEditMode);
        if (gridEditMode) {
            wire_delete_buttons(window[grid], sectionKey);
        }
        render_custom_link_widgets(window[grid], sectionKey, gridEditMode);
        if (gridEditMode) {
            wire_link_delete_buttons(window[grid], sectionKey);
        }
        render_custom_graphs(window[grid], sectionKey, gridEditMode);
    }

    if (section === "Unified") {
        render_custom_sections(window[grid], gridEditMode);
        if (gridEditMode) {
            wire_delete_section_buttons(window[grid]);
        }
    }
}

function setup_tables() {
    const tableGrid = document.getElementById("gridTable")
    const tableHidden = document.getElementById("tableDataHidden")
    tableGrid.innerHTML = ''
    tableHidden.innerHTML = ''
    settings.view.tables.graphs.show.forEach(table => {
        var html = graphMetadata.find(g => g.label == table).html
        if (gridEditMode) {
            html = html
                .replace("showGraphHidden", "")
                .replace("hideGraphHidden", "hidden")
                .replace("moveUpHidden", "")
                .replace("moveDownHidden", "")
        } else {
            html = html
                .replace("showGraphHidden", "hidden")
                .replace("hideGraphHidden", "hidden")
                .replace("moveUpHidden", "hidden")
                .replace("moveDownHidden", "hidden")
        }
        tableGrid.insertAdjacentHTML('beforeend', html);
    });
    settings.view.tables.graphs.hide.forEach(table => {
        var html = graphMetadata.find(g => g.label == table).html
        if (gridEditMode) {
            html = html.replace("showGraphHidden", "hidden")
            html = html.replace("hideGraphHidden", "")
            html = html.replace("moveUpHidden", "")
            html = html.replace("moveDownHidden", "")
            tableGrid.insertAdjacentHTML('beforeend', html);
        } else {
            html = html.replace("showGraphHidden", "hidden")
            html = html.replace("hideGraphHidden", "hidden")
            html = html.replace("moveUpHidden", "hidden")
            html = html.replace("moveDownHidden", "hidden")
            tableHidden.insertAdjacentHTML('beforeend', html);
        }
    })
    translate_element(tableGrid);
    translate_element(tableHidden);
}

function customize_layout() {
    document.getElementById("customizeLayout").hidden = true;
    document.getElementById("saveLayout").hidden = false;
    document.getElementById("mainNavItems").classList.add("navbar-disabled");
    document.querySelectorAll("#iconNavItems > li").forEach(li => {
        if (!li.querySelector("#saveLayout")) li.classList.add("navbar-disabled");
    });
    // the undo/redo buttons sit centred over the navbar, so the tracks step aside while editing
    document.getElementById("navigation").classList.add("nav-tracks-hidden");
    document.getElementById("layoutHistoryNavItems").hidden = false;
    layoutHistory = [capture_settings_snapshot()];
    layoutHistoryIndex = 0;
    update_history_buttons();
    add_alert(t("alerts.layoutEditing"), "info")
}

// one settings write for the whole layout instead of one per grid and list
function save_layout() {
    with_batched_settings_write(save_layout_settings);
    add_alert(t("alerts.layoutSaved"), "success")
}

function save_layout_settings() {
    document.getElementById("customizeLayout").hidden = false;
    document.getElementById("saveLayout").hidden = true;
    document.getElementById("mainNavItems").classList.remove("navbar-disabled");
    document.querySelectorAll("#iconNavItems > li").forEach(li => li.classList.remove("navbar-disabled"));
    document.getElementById("navigation").classList.remove("nav-tracks-hidden");
    document.getElementById("layoutHistoryNavItems").hidden = true;
    layoutHistory = [];
    layoutHistoryIndex = -1;
    const shownDashboardItems = [];
    const hiddenDashboardItems = [];
    const shownUnifiedItems = [];
    const hiddenUnifiedItems = [];
    const shownCompareItems = [];
    const hiddenCompareItems = [];
    // save dashboard/unified/compare graph layout
    const grids = document.querySelectorAll(".grid-stack");
    grids.forEach(grid => {
        const layout = window[`${grid.id}`].engine.nodes.map(w => {
            const id = w.el?.getAttribute('data-gs-id');
            return {
                x: w.x,
                y: w.y,
                w: w.w,
                h: w.h,
                id
            };
        }).filter(w => w.id);
        if (layout.length > 0) {
            set_local_storage_item(`layouts.${grid.id}`, JSON.stringify(layout));
        }
        const shown = document.querySelectorAll(`#${grid.id} .shown-graph:not([hidden])`);
        const hidden = document.querySelectorAll(`#${grid.id} .hidden-graph:not([hidden])`);
        shown.forEach(btn => {
            if (grid.id.includes("Compare")) {
                shownCompareItems.push(graphMetadata.find(graph => graph.key == btn.id.replace("Shown", "")).label)
            } else if (grid.id.includes("Unified")) {
                shownUnifiedItems.push(graphMetadata.find(graph => graph.key == btn.id.replace("Shown", "")).label)
            } else {
                shownDashboardItems.push(graphMetadata.find(graph => graph.key == btn.id.replace("Shown", "")).label)
            }
        })
        hidden.forEach(btn => {
            if (grid.id.includes("Compare")) {
                hiddenCompareItems.push(graphMetadata.find(graph => graph.key == btn.id.replace("Hidden", "")).label)
            } else if (grid.id.includes("Unified")) {
                hiddenUnifiedItems.push(graphMetadata.find(graph => graph.key == btn.id.replace("Hidden", "")).label)
            } else {
                hiddenDashboardItems.push(graphMetadata.find(graph => graph.key == btn.id.replace("Hidden", "")).label)
            }
        })
        if (shownDashboardItems.length + hiddenDashboardItems.length > 0) {
            set_local_storage_item("view.dashboard.graphs.show", shownDashboardItems)
            set_local_storage_item("view.dashboard.graphs.hide", hiddenDashboardItems)
        }
        if (shownUnifiedItems.length + hiddenUnifiedItems.length > 0) {
            set_local_storage_item("view.unified.graphs.show", shownUnifiedItems)
            set_local_storage_item("view.unified.graphs.hide", hiddenUnifiedItems)
        }
        if (shownCompareItems.length + hiddenCompareItems.length > 0) {
            set_local_storage_item("view.compare.graphs.show", shownCompareItems)
            set_local_storage_item("view.compare.graphs.hide", hiddenCompareItems)
        }
    });
    // save table section layout
    const shownTables = [...document.querySelectorAll("#gridTable .shown-graph:not([hidden])")]
        .map(el => {
            const key = el.id.replace("Shown", "");
            return graphMetadata.find(graph => graph.key === key)?.label;
        });

    const hiddenTables = [...document.querySelectorAll("#gridTable .hidden-graph:not([hidden])")]
        .map(el => {
            const key = el.id.replace("Hidden", "");
            return graphMetadata.find(graph => graph.key === key)?.label;
        });
    if (shownTables.length + hiddenTables.length > 0) {
        set_local_storage_item("view.tables.graphs.show", shownTables)
        set_local_storage_item("view.tables.graphs.hide", hiddenTables)
    }
    // save dashboard section layout
    const shownDashboardSections = [...document.querySelectorAll("#dashboard .shown-section:not([hidden])")]
        .map(el => {
            var key = el.id.replace("SectionShown", "");
            key = String(key).charAt(0).toUpperCase() + String(key).slice(1);
            return `${key} Statistics`
        });
    const hiddenDashboardSections = [...document.querySelectorAll("#dashboard .hidden-section:not([hidden])")]
        .map(el => {
            var key = el.id.replace("SectionHidden", "");
            key = String(key).charAt(0).toUpperCase() + String(key).slice(1);
            return `${key} Statistics`
        });
    if (shownDashboardSections.length + hiddenDashboardSections.length > 0) {
        set_local_storage_item("view.dashboard.sections.show", shownDashboardSections)
        set_local_storage_item("view.dashboard.sections.hide", hiddenDashboardSections)
    }
    // save overview section layout always shown
    const shownOverviewSections = [...document.querySelectorAll("#overview .move-up-section")]
        .map(el => {
            if (el.id === "overviewSectionMoveUp") {
                return "Overview Statistics"
            }
            return el.id.replace("SectionMoveUp", "");
        });
    if (shownOverviewSections.length > 0) {
        set_local_storage_item("view.overview.sections.show", shownOverviewSections)
    }
}

function setup_edit_mode_icons(hidden) {
    document.querySelectorAll(".bar-graph").forEach(btn => btn.hidden = hidden)
    document.querySelectorAll(".line-graph").forEach(btn => btn.hidden = hidden)
    document.querySelectorAll(".timeline-graph").forEach(btn => btn.hidden = hidden)
    document.querySelectorAll(".radar-graph").forEach(btn => btn.hidden = hidden)
    document.querySelectorAll(".pie-graph").forEach(btn => btn.hidden = hidden)
    document.querySelectorAll(".percentage-graph").forEach(btn => btn.hidden = hidden)
    document.querySelectorAll(".stats-graph").forEach(btn => btn.hidden = hidden)
    document.querySelectorAll(".boxplot-graph").forEach(btn => btn.hidden = hidden)
    document.querySelectorAll(".heatmap-graph").forEach(btn => btn.hidden = hidden)
    document.querySelectorAll(".fullscreen-graph").forEach(btn => btn.hidden = hidden)
    if (hidden) {
        document.querySelector('.navbar-nav').classList.add('navbar-disabled');
        document.querySelectorAll('.navbar-disabled').forEach(el => {
            el.classList.add("information")
            el.setAttribute("data-title", t("alerts.saveLayoutFirst"));
        });
    } else {
        const mainNav = document.getElementById("mainNavItems");
        mainNav.classList.remove("information");
        mainNav.removeAttribute("data-title");
        document.querySelectorAll("#iconNavItems > li").forEach(el => {
            el.classList.remove("information");
            el.removeAttribute("data-title");
        });
        document.querySelector('.navbar-nav').classList.remove('navbar-disabled');
    }
}

function move_widget_in_grid(gridStack, itemEl, toFirst) {
    const target = gridStack.engine.nodes.find(n => n.el === itemEl);
    if (!target) return;
    const ordered = gridStack.engine.nodes.slice().sort((a, b) => (a.y - b.y) || (a.x - b.x));
    const others = ordered.filter(n => n !== target);
    const sequence = toFirst ? [target, ...others] : [...others, target];

    // Compute the final row-flow positions up front
    const maxColumns = 12;
    let x = 0, y = 0, rowHeight = 0;
    const positions = sequence.map(node => {
        if (x + node.w > maxColumns) {
            x = 0;
            y += rowHeight;
            rowHeight = 0;
        }
        const pos = { node, x, y };
        x += node.w;
        rowHeight = Math.max(rowHeight, node.h);
        return pos;
    });

    gridStack.batchUpdate();
    try {
        // Phase 1: move every widget into a non-overlapping holding area below the grid,
        // so the final placements in phase 2 can't collide with stale positions and
        // trigger GridStack's own (unpredictable) collision-avoidance shuffling.
        const maxY = Math.max(0, ...ordered.map(node => node.y + node.h));
        let holdY = maxY;
        sequence.forEach(node => {
            gridStack.update(node.el, { x: 0, y: holdY, w: node.w, h: node.h });
            holdY += node.h;
        });
        // Phase 2: place every widget at its intended final position
        positions.forEach(({ node, x, y }) => {
            gridStack.update(node.el, { x, y, w: node.w, h: node.h });
        });
    } finally {
        gridStack.batchUpdate(false);
    }
    capture_dom_snapshot_and_push();
}

function attach_section_order_buttons(containerId) {
    const root = `#${containerId}`;
    // Toggle shown/hidden buttons
    document.querySelectorAll(`${root} .shown-section`).forEach(btn => {
        btn.addEventListener("click", () => {
            btn.hidden = true;
            const target = document.getElementById(`${btn.id.replace("Shown", "Hidden")}`);
            if (target) target.hidden = false;
            capture_dom_snapshot_and_push();
        });
    });
    document.querySelectorAll(`${root} .hidden-section`).forEach(btn => {
        btn.addEventListener("click", () => {
            btn.hidden = true;
            const target = document.getElementById(`${btn.id.replace("Hidden", "Shown")}`);
            if (target) target.hidden = false;
            capture_dom_snapshot_and_push();
        });
    });
    // Move cards up/down within the container
    document.querySelectorAll(`${root} .move-up-section`).forEach(btn => {
        btn.addEventListener("click", () => {
            const card = btn.closest(".card");
            const previousCard = card?.previousElementSibling;
            if (previousCard && !previousCard.hidden && previousCard.classList.contains("card")) {
                card.parentNode.insertBefore(card, previousCard);
                capture_dom_snapshot_and_push();
            }
        });
    });
    document.querySelectorAll(`${root} .move-down-section`).forEach(btn => {
        btn.addEventListener("click", () => {
            const card = btn.closest(".card");
            const nextCard = card?.nextElementSibling;
            if (nextCard && !nextCard.hidden && nextCard.classList.contains("card")) {
                card.parentNode.insertBefore(nextCard, card);
                capture_dom_snapshot_and_push();
            }
        });
    });
}

// function to add the layout eventlisteners
function setup_dashboard_section_layout_buttons() {
    document.addEventListener("graphs-finalized", () => {
        if (gridEditMode) {
            setup_edit_mode_icons(true);
        } else {
            setup_edit_mode_icons(false);
        }
    });
    document.getElementById("customizeLayout").addEventListener("click", (e) => {
        gridEditMode = !gridEditMode;
        customize_layout();
        setup_data_and_graphs();
    });
    document.getElementById("saveLayout").addEventListener("click", (e) => {
        gridEditMode = !gridEditMode;
        save_layout()
        setup_data_and_graphs();
    });
    document.getElementById("undoLayout").addEventListener("click", () => {
        if (layoutHistoryIndex > 0) {
            layoutHistoryIndex--;
            apply_layout_snapshot(layoutHistory[layoutHistoryIndex]);
            update_history_buttons();
        }
    });
    document.getElementById("redoLayout").addEventListener("click", () => {
        if (layoutHistoryIndex < layoutHistory.length - 1) {
            layoutHistoryIndex++;
            apply_layout_snapshot(layoutHistory[layoutHistoryIndex]);
            update_history_buttons();
        }
    });
    // Capture DOM snapshot when graph show/hide buttons are toggled (dispatched from eventlisteners/graph_view_buttons.js)
    document.addEventListener("layout-user-action", () => capture_dom_snapshot_and_push());
    attach_section_order_buttons("dashboard");

    // Move widget to first/last position in its grid (delegated so it works after grid re-renders)
    document.addEventListener("click", (e) => {
        const firstBtn = e.target.closest(".move-to-first-graph");
        const lastBtn = e.target.closest(".move-to-last-graph");
        const btn = firstBtn || lastBtn;
        if (!btn || btn.hidden) return;
        const item = btn.closest(".grid-stack-item");
        const gridEl = btn.closest(".grid-stack");
        if (!item || !gridEl) return;
        const gridStack = window[gridEl.id];
        if (!gridStack) return;
        move_widget_in_grid(gridStack, item, !!firstBtn);
    });

    // Open the Add Stat Widget / Add Link Widget / Add Custom Graph / Add Custom Section modals from the section header icons
    document.addEventListener("click", (e) => {
        const statBtn = e.target.closest(".add-stat-widget-header");
        const linkBtn = e.target.closest(".add-link-widget-header");
        const graphBtn = e.target.closest(".add-custom-graph-header");
        const sectionBtn = e.target.closest(".add-section-header");
        const btn = statBtn || linkBtn || graphBtn || sectionBtn;
        if (!btn || btn.hidden) return;
        if (sectionBtn) {
            open_add_custom_section_modal();
            return;
        }
        const sectionKey = btn.dataset.section;
        if (!sectionKey) return;
        if (statBtn) {
            open_add_stat_widget_modal(sectionKey);
        } else if (graphBtn) {
            open_custom_graph_builder(sectionKey);
        } else {
            open_add_link_widget_modal(sectionKey);
        }
    });

    setup_add_stat_widget_modal();
    setup_add_link_widget_modal();
    setup_add_custom_section_modal();
    setup_custom_graph_builder();
    setup_custom_graph_buttons(open_custom_graph_builder);
}

// function to separately add the eventlisteners for overview section layout buttons
// this happens on first render of overview section only
function setup_overview_section_layout_buttons() {
    attach_section_order_buttons("overview");
}

export {
    setup_section_order,
    setup_graph_order,
    setup_tables,
    setup_dashboard_section_layout_buttons,
    setup_overview_section_layout_buttons,
};
