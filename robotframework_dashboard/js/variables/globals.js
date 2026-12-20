import { escape_html } from '../escape.js';
import { t } from "../i18n/i18n.js";
// UI defaults
const CARDS_PER_ROW = 3;

// populated by prepare_overview()
const projects_by_tag = {};
const projects_by_name = {};
const latestRunByProjectTag = {};
const latestRunByProjectName = {};
const versionsByProject = {};
let areGroupedProjectsPrepared = false;

// filtered data vars
var filteredRuns;
var filteredSuites;
var filteredTests;
var filteredKeywords;
var filteredExceptions;

// vars to keep track of grids
var gridUnified = null
var gridRun = null
var gridSuite = null
var gridTest = null
var gridKeyword = null
var gridCompare = null
var gridEditMode = false; // used to check how the graphs should be shown when rendered

// global vars for switching between overview and dashboard
var selectedRunSetting = '';
var selectedTagSetting = '';
// holds the project (and version) of the filter that was applied by clicking an overview
// project card, so returning to the overview page can drop that filter again and show all
// projects instead of the single clicked one (issue #348)
let overviewProjectNavFilter = { project: '', version: '' };

// some global vars for various functionalities
var showingRunTags = false; // used to keep track if the runtags popup is showing and determine if it should be closed when clicked outside
let showingProjectVersionDialogue = false; // used to keep track if the projectVersion popup is showing and determine if it should be closed when clicked outside
var inFullscreen = false; // used to keep track if fullscreen view is being shown
var inFullscreenGraph = ""; // used to keep track of the graph being shown in fullscreen
var heatMapHourAll = true; // used to keep track of the heatmap setting, is it set to an hour or all
var previousFolder = ""; // used to update the suite folder donut to the previous folder with the button
var lastScrollY = 0; // used to scroll back to where you were previously
var ignoreSkips = false; // test most flaky graph
var ignoreSkipsRecent = false; // test recent most flaky graph
var onlyFailedFolders = false; // suite folder donut

// Merge profiles modal
let lastMergeResult = {};

// Each entry describes one checkbox row in the merge settings panel
const filterRows = [
    {
        key: 'runs',
        labelKey: 'common.run',
        fields: ['runs'],
        present: p => p.runs !== undefined,
        valueHtml: p => escape_html(p.runs),
    },
    {
        key: 'runTags',
        labelKey: 'filters.runTags',
        fields: ['runTags', 'tagMode'],
        present: p => p.runTags !== undefined,
        valueHtml: p => {
            const checked = (p.runTags || []).filter(tag => tag.checked).map(tag => escape_html(tag.id));
            const mode = p.tagMode ?? (p.useOrTags ? 'OR' : 'AND');
            return (checked.length ? checked.join(', ') : `<em>${t("filters.none")}</em>`) + ` <em>(${mode})</em>`;
        },
    },
    {
        key: 'projectVersions',
        labelKey: 'filters.versions',
        fields: ['projectVersions'],
        present: p => p.projectVersions !== undefined,
        valueHtml: p => {
            const checked = (p.projectVersions || []).filter(v => v.checked).map(v => escape_html(v.value));
            return checked.length ? checked.join(', ') : `<em>${t("filters.none")}</em>`;
        },
    },
    {
        key: 'fromDate',
        labelKey: 'filters.from',
        fields: ['fromDate', 'fromTime'],
        present: p => p.fromDate !== undefined || p.fromTime !== undefined,
        valueHtml: p => escape_html(`${p.fromDate || ''} ${p.fromTime || ''}`.trim()),
    },
    {
        key: 'toDate',
        labelKey: 'filters.to',
        fields: ['toDate', 'toTime'],
        present: p => p.toDate !== undefined || p.toTime !== undefined,
        valueHtml: p => escape_html(`${p.toDate || ''} ${p.toTime || ''}`.trim()),
    },
    {
        key: 'metadata',
        labelKey: 'filters.metadata',
        fields: ['metadata'],
        present: p => p.metadata !== undefined,
        valueHtml: p => escape_html(p.metadata),
    },
    {
        key: 'amount',
        labelKey: 'filters.amount',
        fields: ['amount'],
        present: p => p.amount !== undefined,
        valueHtml: p => escape_html(String(p.amount)),
    },
    {
        key: 'suitePath',
        labelKey: 'filters.suitePath',
        fields: ['suitePath'],
        present: p => p.suitePath !== undefined,
        valueHtml: p => escape_html(!p.suitePath || p.suitePath === 'All' ? t("common.all") : String(p.suitePath)),
    },
    {
        key: 'customFilters',
        labelKey: 'filters.customFilters',
        fields: ['customFilters', 'customFilterModes'],
        present: p => p.customFilters !== undefined && Object.keys(p.customFilters || {}).length > 0,
        valueHtml: p => {
            const modes = p.customFilterModes || {};
            const parts = Object.entries(p.customFilters || {}).map(([dim, items]) => {
                const checked = (items || []).filter(v => v.checked).map(v => escape_html(v.value));
                const mode = modes[dim] || 'OR';
                return `${escape_html(dim)}: ${checked.length ? checked.join('|') : `<em>${t("filters.none")}</em>`} <em>(${mode})</em>`;
            });
            return parts.length ? parts.join(', ') : `<em>${t("filters.none")}</em>`;
        },
    },
];

// Track overview nav listeners so we can cleanly remove them when leaving Overview
let overviewNavStore = {
    scrollHandler: null,
    resizeHandler: null,
};

let tablesNavStore = {
    scrollHandler: null,
    resizeHandler: null,
};

// assigning an imported binding only works once the bundler has stripped the imports, so the
// fullscreen state is changed here, in the module that owns it
function set_fullscreen_state(active, graphId) {
    inFullscreen = active;
    inFullscreenGraph = graphId;
}

var defaultFaviconHref = (() => {
    const link = document.querySelector("link[rel~='icon']");
    return link ? link.getAttribute('href') : null;
})();

export {
    CARDS_PER_ROW,
    projects_by_tag,
    projects_by_name,
    latestRunByProjectTag,
    latestRunByProjectName,
    versionsByProject,
    areGroupedProjectsPrepared,
    filteredRuns,
    filteredSuites,
    filteredTests,
    filteredKeywords,
    filteredExceptions,
    gridUnified,
    gridRun,
    gridSuite,
    gridTest,
    gridKeyword,
    gridCompare,
    gridEditMode,
    selectedRunSetting,
    selectedTagSetting,
    overviewProjectNavFilter,
    showingRunTags,
    showingProjectVersionDialogue,
    inFullscreen,
    inFullscreenGraph,
    heatMapHourAll,
    previousFolder,
    lastScrollY,
    ignoreSkips,
    ignoreSkipsRecent,
    onlyFailedFolders,
    overviewNavStore,
    tablesNavStore,
    lastMergeResult,
    filterRows,
    defaultFaviconHref,
    set_fullscreen_state
};