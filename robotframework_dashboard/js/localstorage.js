import { add_alert, get_project_names } from "./common.js";
import { escape_html } from "./escape.js";
import { overviewSections } from "./variables/graphs.js";
import { graphMetadata } from "./variables/graphmetadata.js";
import { settings } from "./variables/settings.js";
import { force_json_config, json_config, runs } from "./variables/data.js";
import { t } from "./i18n/i18n.js";

// function to setup localstorage on first load
function setup_local_storage() {
    let storedSettings = null;
    try {
        storedSettings = localStorage.getItem('settings');
    } catch {
        // blocked storage (some private modes and file:// policies): run on the defaults, unsaved
    }
    const hasJsonConfig = typeof json_config !== "string";

    const mergeWithDefaults = (config) => merge_deep(config, settings);
    let resolvedSettings = settings;

    try {
        if (force_json_config && hasJsonConfig) {
            // 1) Force use provided json_config when requested
            resolvedSettings = mergeWithDefaults(json_config);
            // picking a language reloads the page, so a forced config that sets none keeps the picked one
            if (json_config.language === undefined) resolvedSettings.language = stored_language(storedSettings);
        } else if (storedSettings) {
            // 2) Prefer existing localStorage when not forcing a config
            const parsedSettings = JSON.parse(storedSettings);
            // Migrate legacy boolean show.aliases to string values
            if (parsedSettings?.show?.aliases === true) parsedSettings.show.aliases = "alias";
            else if (parsedSettings?.show?.aliases === false) parsedSettings.show.aliases = "run_start";
            resolvedSettings = mergeWithDefaults(parsedSettings);
        } else if (!force_json_config && hasJsonConfig) {
            // 3) Use provided json_config when not forcing and no localStorage present
            resolvedSettings = mergeWithDefaults(json_config);
        } else {
            // 4) Final fallback: existing defaults
            resolvedSettings = settings;
        }
    } catch (e) {
        add_alert(t("alerts.settingsFailed", { error: escape_html(e) }), "danger");
        resolvedSettings = settings;
    }

    settings = resolvedSettings;
    sanitize_graph_types(settings.graphTypes);
    write_settings();
}

function stored_language(storedSettings) {
    try {
        const language = JSON.parse(storedSettings)?.language;
        return typeof language === "string" ? language : "";
    } catch {
        return "";
    }
}

// a graph type that is not one of the graph's view options (an old or hand-edited json config) would leave
// the graph builders without a config, so it falls back to the graph's default type
function sanitize_graph_types(graphTypes) {
    if (!graphTypes || typeof graphTypes !== "object") return graphTypes;
    for (const graph of graphMetadata) {
        const key = `${graph.key}GraphType`;
        const allowed = [graph.defaultType, ...graph.viewOptions.map(option => option.toLowerCase())];
        if (!allowed.includes(graphTypes[key])) graphTypes[key] = graph.defaultType;
    }
    return graphTypes;
}

// the settings stay in memory when they can't be written, so the open dashboard keeps working
function write_settings() {
    try {
        localStorage.setItem('settings', JSON.stringify(settings));
    } catch (error) {
        const messageKey = error?.name === "QuotaExceededError" ? "alerts.settingsStorageFull" : "alerts.settingsStorageUnavailable";
        add_alert(t(messageKey), "danger");
    }
}

// every write stringifies all settings (layouts, the logo), so code that sets several items at
// once wraps them in with_batched_settings_write and the settings are written once at the end
let batchedWriteDepth = 0;
let batchedWritePending = false;

function with_batched_settings_write(change) {
    batchedWriteDepth++;
    try {
        return change();
    } finally {
        batchedWriteDepth--;
        if (batchedWriteDepth === 0 && batchedWritePending) {
            batchedWritePending = false;
            write_settings();
        }
    }
}

// function to set an item in localstorage based on a dot-separated path
function set_local_storage_item(path, value) {
    set_nested_setting(settings, path, value);
    if (batchedWriteDepth > 0) batchedWritePending = true;
    else write_settings();
}

// function to set a nested setting based on a dot-separated path
function set_nested_setting(obj, path, value) {
    const keys = path.split('.');
    const lastKey = keys.pop();
    let deep = obj;
    keys.forEach(k => {
        if (!deep.hasOwnProperty(k) || typeof deep[k] !== 'object') {
            deep[k] = {};
        }
        deep = deep[k];
    });
    deep[lastKey] = value;
}

// settings that only exist in localstorage (not in the defaults) and must survive merge_deep
const LOCAL_ONLY_SETTINGS = new Set([
    "layouts", "libraries", "theme", "filterProfiles", "statWidgets", "customSections", "linkWidgets", "customGraphs",
]);

// function to merge two settings objects deeply, removing keys missing from defaults
function merge_deep(local, defaults) {
    const result = {};
    for (const key of new Set([...Object.keys(defaults), ...Object.keys(local)])) {
        const defaultVal = defaults[key];
        const localVal = local[key];
        // Removed key: exists in local but not in defaults, except the localstorage-only settings
        if (!LOCAL_ONLY_SETTINGS.has(key) && defaultVal === undefined && localVal !== undefined) {
            continue;
        }
        // Added key: exists in defaults but not local: add defaults
        if (defaultVal !== undefined && localVal === undefined) {
            result[key] = structuredClone(defaultVal);
            continue;
        }
        // Present in both - use local, but merge where required
        if (key === "view") {
            result[key] = merge_view(localVal, defaultVal);
        }
        else if (key === "layouts") {
            result[key] = merge_layout(localVal, defaults);
        }
        else if (key === "theme_colors") {
            result[key] = merge_theme_colors(localVal, defaultVal);
        }
        else if (isObject(localVal) && isObject(defaultVal)) {
            result[key] = merge_objects_base(localVal, defaultVal);
        }
        else {
            result[key] = structuredClone(localVal);
        }
    }
    return result;
}

function isObject(v) {
    return v && typeof v === "object" && !Array.isArray(v);
}

// function to merge two objects recursively, removing keys missing from defaults
function merge_objects_base(local, defaults) {
    const merged = {};
    for (const key of new Set([...Object.keys(defaults), ...Object.keys(local)])) {
        if (!(key in defaults)) continue;
        if (!(key in local)) {
            merged[key] = structuredClone(defaults[key]);
            continue;
        }
        if (isObject(local[key]) && isObject(defaults[key])) {
            merged[key] = merge_objects_base(local[key], defaults[key]);
        } else {
            merged[key] = structuredClone(local[key]);
        }
    }
    return merged;
}

// function to merge view from localstorage with defaults from settings
function merge_view(localView, defaultView) {
    const result = {};
    for (const page of Object.keys(defaultView)) {
        const defaultPage = defaultView[page];
        const localPage = localView[page] || {};
        result[page] = {
            sections: merge_view_section_or_graph(
                localPage.sections || {},
                defaultPage.sections,
                page
            ),
            graphs: merge_view_section_or_graph(
                localPage.graphs || {},
                defaultPage.graphs
            )
        };
    }
    return result;
}

// function to merge view sections or graphs from localstorage with defaults from settings
function merge_view_section_or_graph(local, defaults, page = null) {
    const result = { show: [], hide: [] };
    const isOverview = page === "overview";
    const allowed = new Set([
        ...defaults.show,
        ...defaults.hide
    ]);
    const localShow = new Set(local.show || []);
    const localHide = new Set(local.hide || []);
    // 1. Remove values not in defaults (allowed)
    // For overview, preserve additional dynamic items in SHOW (added later),
    // but still clean up HIDE to avoid hiding unknown entries.
    for (const val of [...localShow]) {
        if (!allowed.has(val) && !isOverview) {
            localShow.delete(val);
        }
    }
    for (const val of [...localHide]) {
        if (!allowed.has(val)) {
            localHide.delete(val);
        }
    }
    // 2. Add missing defaults: add to SHOW if in defaults.show, else add to HIDE
    for (const val of (defaults.show || [])) {
        if (!localShow.has(val) && !localHide.has(val)) {
            localShow.add(val);
        }
    }
    for (const val of (defaults.hide || [])) {
        if (!localShow.has(val) && !localHide.has(val)) {
            localHide.add(val);
        }
    }
    // 3. Keep original placement of values already present
    result.show = [...localShow];
    result.hide = [...localHide];
    return result;
}

// function to merge theme_colors from localstorage with defaults, preserving custom colors
function merge_theme_colors(local, defaults) {
    const result = merge_objects_base(local, defaults);
    // Preserve the custom key from local since its sub-keys (user-chosen colors)
    // won't exist in the empty defaults and would be stripped by merge_objects_base
    if (local.custom) {
        result.custom = structuredClone(local.custom);
    }
    return result;
}

// function to merge layout from localstorage with allowed graphs from settings
function merge_layout(localLayout, mergedDefaults) {
    if (!localLayout) return localLayout;
    const result = structuredClone(localLayout);
    const allowedGraphs = collect_allowed_graphs(mergedDefaults);
    for (const key of Object.keys(result)) {
        try {
            const arr = JSON.parse(result[key]);
            // keep only entries whose IDs still exist
            const filtered = arr.filter(item =>
                allowedGraphs.has(item.id) ||
                (typeof item.id === 'string' && item.id.startsWith('customStatWidget-')) ||
                (typeof item.id === 'string' && item.id.startsWith('customLinkWidget-')) ||
                (typeof item.id === 'string' && item.id.startsWith('customGraph-')) ||
                (typeof item.id === 'string' && item.id.startsWith('customSection-'))
            );
            result[key] = JSON.stringify(filtered);
        } catch (e) {
            console.warn("Invalid layout JSON for section:", key, e);
            delete result[key];
        }
    }
    return result;
}

// collect all allowed graph IDs from the settings
function collect_allowed_graphs(settings) {
    const allowed = new Set();
    const extract = (obj) => {
        if (!obj) return;
        for (const key of ["show", "hide"]) {
            if (Array.isArray(obj[key])) {
                for (const g of obj[key]) allowed.add(g);
            }
        }
    };
    if (settings.view.dashboard) extract(settings.view.dashboard.graphs);
    if (settings.view.compare) extract(settings.view.compare.graphs);
    return allowed;
}

// function to update the localstorage and graphs for the suitepath switches
function update_switch_local_storage(key, state, firstLoad = false) {
    const id = key.split('.').map((part, index) => {
        if (index === 0) return part;
        return part.charAt(0).toUpperCase() + part.slice(1);
    }).join('');
    const currentState = key.split('.').reduce((o, i) => o[i], settings)
    if (firstLoad) {
        if (currentState !== undefined) {
            set_local_storage_item(key, currentState);
            document.getElementById(id).checked = currentState;
        } else {
            set_local_storage_item(key, state);
            document.getElementById(id).checked = state;
        }
    } else {
        set_local_storage_item(key, state);
    }
}

// function to update the localstorage of the graphtypes
function update_graph_type(graph, type) {
    settings.graphTypes[graph] = type;
    set_local_storage_item('graphTypes', settings.graphTypes);
}

// function to setup the overview sections that are dynamically created
function setup_overview_localstorage() {
    const staticSections = ["overviewLatestRuns", "overviewTotalStats"];
    // every project in the data, not only the ones the active filter leaves on the overview
    const projectNames = get_project_names(runs);
    // Populate overviewSections used elsewhere
    projectNames.forEach(name => overviewSections.push(name));

    const isSameRef = settings.view.overview.sections.show === overviewSections;
    const currentShow = isSameRef ? [...staticSections] : settings.view.overview.sections.show;

    // Dynamic sections currently stored (non-static), preserving the user's saved order
    const storedDynamic = currentShow.filter(s => !staticSections.includes(s));
    const storedDynamicSet = new Set(storedDynamic);

    // Update localStorage only when new projects have appeared since the last save
    const newProjects = projectNames.filter(n => !storedDynamicSet.has(n));
    if (newProjects.length > 0) {
        const sortedNew = [...newProjects].sort((a, b) => a.localeCompare(b));
        const newList = [
            ...currentShow,   // preserve existing order (including any user reordering)
            ...sortedNew,     // append new projects alphabetically
        ];
        set_local_storage_item("view.overview.sections.show", newList);
    }
}

export {
    with_batched_settings_write,
    sanitize_graph_types,
    setup_local_storage,
    set_local_storage_item,
    set_nested_setting,
    update_switch_local_storage,
    update_graph_type,
    setup_overview_localstorage
};