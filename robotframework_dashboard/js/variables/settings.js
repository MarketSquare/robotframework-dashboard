import { 
    defaultGraphTypes,
    overviewSections,
    unifiedSections,
    dashboardSections,
    dashboardGraphs,
    defaultHiddenDashboardGraphs,
    compareSections,
    compareGraphs,
    tableSections,
    tableGraphs
} from './graphs.js';

// settings var
var settings = {
    // "" follows the language the dashboard was generated with (--language)
    language: "",
    switch: {
        runTags: false,
        runName: true,
        totalStats: true,
        latestRuns: true,
        sortFilters: true,
        suitePathsSuiteSection: false,
        suitePathsTestSection: false,
        suitePathsCompareSection: false,
        useLibraryNames: false,
        heatmapStatus: "All",
        heatmapHour: "All",
        onlyFailedFolders: false,
        ignoreSkips: false,
        ignoreSkipsRecent: false,
        testMessagesIncludeSkips: false,
        onlyLastRunSuite: false,
        onlyLastRunTest: false,
        onlyLastRunKeyword: false,
        onlyLastRunKeywordMostUsed: false,
        sectionFiltersApplySuite: true,
        sectionFiltersApplyTest: true,
        sectionFiltersApplyKeyword: true,
        testOnlyChanges: false,
        testStatusFilter: "All",
        testRerunView: "reruns",
        compareRerunView: "reruns",
        compareOnlyChanges: false,
        compareStatusFilter: "All",
    },
    show: {
        overviewDurationPercentage: 20,
        unified: false,
        notes: false,
        dateLabels: true,
        legends: true,
        aliases: "run_start",
        milliseconds: false,
        axisTitles: true,
        animation: true,
        duration: 1500,
        rounding: 6,
        prefixes: true,
        timezones: false,
        convertTimezone: false,
        suitesSelectionInSuiteStats: "First Suite",
        suitesSelectionInTestStats: "First Suite",
        filterAvailability: true,
        filterCounts: true,
        hiddenCustomFiltersOverview: [],
        hiddenCustomFiltersDashboard: [],
        hiddenCustomFiltersCompare: [],
        hiddenCustomFiltersTables: [],
    },
    theme_colors: {
        light: {
            background: '#eee',
            card: '#ffffff',
            highlight: '#3451b2',
            text: '#000000',
        },
        dark: {
            background: '#0f172a',
            card: 'rgba(30, 41, 59, 0.9)',
            highlight: '#a8b1ff',
            text: '#eee',
        },
        custom: {
            light: {},
            dark: {},
        }
    },
    branding: {
        title: "",
        logo: "",
    },
    menu: {
        overview: false,
        dashboard: true,
        compare: false,
        tables: false,
    },
    graphTypes: defaultGraphTypes,
    view: {
        overview: {
            sections: {
                show: overviewSections,
                hide: [],
            },
            graphs: {
                show: [],
                hide: [],
            }
        },
        unified: {
            sections: {
                show: unifiedSections,
                hide: [],
            },
            graphs: {
                show: dashboardGraphs,
                hide: defaultHiddenDashboardGraphs,
            }
        },
        dashboard: {
            sections: {
                show: dashboardSections,
                hide: [],
            },
            graphs: {
                show: dashboardGraphs,
                hide: defaultHiddenDashboardGraphs,
            },
        },
        compare: {
            sections: {
                show: compareSections,
                hide: [],
            },
            graphs: {
                show: compareGraphs,
                hide: [],
            },
        },
        tables: {
            sections: {
                show: tableSections,
                hide: [],
            },
            graphs: {
                show: tableGraphs,
                hide: [],
            },
        },
    }
};

function get_run_label(item) {
    const mode = settings.show.aliases;
    if (mode === "alias") return item.run_alias;
    if (mode === "run_name") return item.run_name ?? item.name;
    return item.run_start;
}

export { 
    settings,
    get_run_label
};