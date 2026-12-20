import { t } from "../i18n/i18n.js";

// element id -> the translation key of its tooltip, or a list of keys that each start on a new line
const informationKeys = {
    filters: "filters.filters",
    customizeLayout: "controls.customizeLayout",
    saveLayout: "controls.saveLayout",
    undoLayout: "controls.undoLayout",
    redoLayout: "controls.redoLayout",
    settings: "settings.title",
    themeLight: "settings.tab.theme",
    themeDark: "settings.tab.theme",
    database: "database.databaseSummary",
    notes: "notes.notes",
    settingNotes: "information.settingNotes",
    testNotesInformation: "information.testNotesInformation",
    bug: "information.bug",
    docs: "information.docs",
    amount: "information.amount",
    amountLabel: "information.amount",
    overviewTotalInformation: "information.overviewTotalInformation",
    overviewLatestInformation: "information.overviewLatestInformation",
    overviewLatestSortInfo: "information.overviewLatestSortInfo",
    unifiedStatisticsInformation: "information.unifiedStatisticsInformation",
    suiteStatisticsInformation: "information.suiteStatisticsInformation",
    suiteSectionFolderFilter: "information.suiteSectionFolderFilter",
    suiteSectionSuiteFilter: "information.suiteSectionSuiteFilter",
    suiteSectionPathsFilter: "information.pathsFilter",
    suiteSectionFiltersApplyFilter: "information.suiteSectionFiltersApplyFilter",
    testStatisticsInformation: "information.testStatisticsInformation",
    testSectionSuiteFilter: "information.testSectionSuiteFilter",
    testSectionPathsFilter: "information.pathsFilter",
    testSectionTestFilter: "information.testSectionTestFilter",
    testSectionTagFilter: "information.testSectionTagFilter",
    compareSectionRerunFilter: "information.compareSectionRerunFilter",
    testSectionRerunFilter: "information.testSectionRerunFilter",
    testSectionFiltersApplyFilter: "information.testSectionFiltersApplyFilter",
    keywordStatisticsInformation: "information.keywordStatisticsInformation",
    keywordSectionKeywordFilter: "information.keywordSectionKeywordFilter",
    keywordSectionLibNamesFilter: "information.keywordSectionLibNamesFilter",
    keywordSectionFiltersApplyFilter: "information.keywordSectionFiltersApplyFilter",
    runStatisticsGraphPercentages: "information.runStatisticsGraphPercentages",
    runStatisticsGraphAmount: "information.runStatisticsGraphAmount",
    runStatisticsGraphLine: "information.linePatterns",
    runDonutGraphDonut: "information.runDonutGraphDonut",
    runStatsGraphStats: "information.runStatsGraphStats",
    runDurationGraphBar: "information.runDurationGraphBar",
    runDurationGraphLine: "information.runDurationGraphLine",
    runHeatmapGraphHeatmap: "information.runHeatmapGraphHeatmap",
    suiteFolderDonutGraphDonut: "information.suiteFolderDonutGraphDonut",
    suiteStatisticsGraphPercentages: "information.suiteStatisticsGraphPercentages",
    suiteStatisticsGraphAmount: "information.suiteStatisticsGraphAmount",
    suiteStatisticsGraphLine: "information.linePatterns",
    suiteDurationGraphBar: "information.suiteDurationGraphBar",
    suiteDurationGraphLine: "information.lineTrend",
    suiteMostFailedGraphBar: "information.suiteMostFailedGraphBar",
    suiteMostFailedGraphTimeline: "information.suiteMostFailedGraphTimeline",
    suiteMostTimeConsumingGraphBar: "information.suiteMostTimeConsumingGraphBar",
    suiteMostTimeConsumingGraphTimeline: "information.suiteMostTimeConsumingGraphTimeline",
    testStatisticsGraphTimeline: "information.testStatisticsGraphTimeline",
    testStatisticsGraphLine: "information.testStatisticsGraphLine",
    testDurationGraphBar: "information.testDurationGraphBar",
    testDurationGraphLine: "information.lineTrend",
    testDurationDeviationGraphBar: "information.testDurationDeviationGraphBar",
    testMessagesGraphBar: ["information.testMessagesGraphBar", "information.groupMessages"],
    testMessagesGraphTimeline: ["information.testMessagesGraphTimeline", "information.groupMessages"],
    testMostFlakyGraphBar: ["information.testMostFlakyGraphBar", "information.mostFlakyOptions", "information.clickTestName"],
    testMostFlakyGraphTimeline: ["information.mostFlakyTimeline", "information.mostFlakyOptions", "information.rightClickNote", "information.clickTestName"],
    testRecentMostFlakyGraphBar: ["information.testRecentMostFlakyGraphBar", "information.mostFlakyOptions", "information.clickTestName"],
    testRecentMostFlakyGraphTimeline: ["information.mostFlakyTimeline", "information.mostFlakyOptions", "information.rightClickNote", "information.clickTestName"],
    testMostFailedGraphBar: "information.testMostFailedGraphBar",
    testMostFailedGraphTimeline: "information.testMostFailedGraphTimeline",
    testRecentMostFailedGraphBar: "information.testRecentMostFailedGraphBar",
    testRecentMostFailedGraphTimeline: "information.testRecentMostFailedGraphTimeline",
    testMostTimeConsumingGraphBar: "information.testMostTimeConsumingGraphBar",
    testMostTimeConsumingGraphTimeline: "information.testMostTimeConsumingGraphTimeline",
    keywordStatisticsGraphPercentages: "information.keywordStatisticsGraphPercentages",
    keywordStatisticsGraphAmount: "information.keywordStatisticsGraphAmount",
    keywordStatisticsGraphLine: "information.line",
    keywordTimesRunGraphBar: "information.keywordTimesRunGraphBar",
    keywordTimesRunGraphLine: "information.line",
    keywordTotalDurationGraphBar: "information.keywordTotalDurationGraphBar",
    keywordTotalDurationGraphLine: "information.line",
    keywordAverageDurationGraphBar: "information.keywordAverageDurationGraphBar",
    keywordAverageDurationGraphLine: "information.line",
    keywordMinDurationGraphBar: "information.keywordMinDurationGraphBar",
    keywordMinDurationGraphLine: "information.line",
    keywordMaxDurationGraphBar: "information.keywordMaxDurationGraphBar",
    keywordMaxDurationGraphLine: "information.line",
    keywordMostFailedGraphBar: "information.keywordMostFailedGraphBar",
    keywordMostFailedGraphTimeline: "information.keywordMostFailedGraphTimeline",
    keywordMostTimeConsumingGraphBar: "information.keywordMostTimeConsumingGraphBar",
    keywordMostTimeConsumingGraphTimeline: "information.keywordMostTimeConsumingGraphTimeline",
    keywordMostUsedGraphBar: "information.keywordMostUsedGraphBar",
    keywordMostUsedGraphTimeline: "information.keywordMostUsedGraphTimeline",
    keywordExceptionsGraphBar: "information.keywordExceptionsGraphBar",
    keywordExceptionsGraphTimeline: "information.keywordExceptionsGraphTimeline",
    filterProfileInformation: "information.filterProfileInformation",
    filterRunsInformation: ["information.filterRunsInformation", "information.optionCounts"],
    filterRunTagsInformation: ["information.filterRunTagsInformation", "information.filterActiveDot", "information.optionCounts"],
    filterVersionsInformation: ["information.filterVersionsInformation", "information.filterActiveDot", "information.optionCounts"],
    filterDateHistogramInformation: "information.filterDateHistogramInformation",
    filterFromDateInformation: "information.filterFromDateInformation",
    filterFromTimeInformation: "information.filterFromTimeInformation",
    filterToDateInformation: "information.filterToDateInformation",
    filterToTimeInformation: "information.filterToTimeInformation",
    filterMetadataInformation: ["information.filterMetadataInformation", "information.optionCounts"],
    filterAmountInformation: "information.filterAmountInformation",
    filterSuitePathsInformation: "information.filterSuitePathsInformation",
    compareStatisticsGraphBar: "information.compareStatisticsGraphBar",
    compareSuiteDurationGraphRadar: "information.compareSuiteDurationGraphRadar",
    compareTestsGraphTimeline: "information.compareTestsGraphTimeline",
    settingUnified: "information.settingUnified",
    settingLegends: "information.settingLegends",
    settingAxisTitles: "information.settingAxisTitles",
    settingLabels: "information.settingLabels",
    settingRunLabel: "information.settingRunLabel",
    settingMilliseconds: "information.settingMilliseconds",
    settingAnimations: "information.settingAnimations",
    settingAnimationDuration: "information.settingAnimationDuration",
    settingBarRounding: "information.settingBarRounding",
    settingTimezones: "information.settingTimezones",
    settingConvertTimezone: "information.settingConvertTimezone",
    settingSuiteStatsDefault: "information.settingSuiteStatsDefault",
    settingTestStatsDefault: "information.settingTestStatsDefault",
    settingFilterCounts: "information.settingFilterCounts",
    settingFilterAvailability: "information.settingFilterAvailability",
    settingLatestRuns: "information.settingLatestRuns",
    settingTotalStats: "information.settingTotalStats",
    settingProjectsByName: "information.settingProjectsByName",
    settingProjectsByTag: "information.settingProjectsByTag",
    settingPrefixes: "information.settingPrefixes",
    settingOverviewDurationPercentage: "information.settingOverviewDurationPercentage",
    settingSortFilters: "information.settingSortFilters",
    settingHiddenCustomFiltersOverview: "information.settingHiddenCustomFiltersOverview",
    settingHiddenCustomFiltersDashboard: "information.settingHiddenCustomFiltersDashboard",
    settingHiddenCustomFiltersCompare: "information.settingHiddenCustomFiltersCompare",
    settingHiddenCustomFiltersTables: "information.settingHiddenCustomFiltersTables",
    settingBackgroundColor: "information.settingBackgroundColor",
    settingCardColor: "information.settingCardColor",
    settingHighlightColor: "information.settingHighlightColor",
    settingTextColor: "information.settingTextColor",
    settingCustomTitle: "information.settingCustomTitle",
    settingCustomLogo: "information.settingCustomLogo",
};

// the controls every graph, table and section has
const graphKeys = [
    "runStatistics", "runDonut", "runDuration", "runHeatmap",
    "suiteFolderDonut", "suiteStatistics", "suiteDuration", "suiteMostFailed", "suiteMostTimeConsuming",
    "testStatistics", "testDuration", "testDurationDeviation", "testMessages",
    "testMostFlaky", "testRecentMostFlaky", "testMostFailed", "testRecentMostFailed", "testMostTimeConsuming", "testNotes",
    "keywordStatistics", "keywordTimesRun", "keywordTotalDuration", "keywordAverageDuration",
    "keywordMinDuration", "keywordMaxDuration", "keywordMostFailed", "keywordMostTimeConsuming", "keywordMostUsed",
    "keywordExceptions",
    "compareStatistics", "compareSuiteDuration", "compareTests",
];
graphKeys.forEach(key => {
    informationKeys[`${key}Fullscreen`] = "controls.fullscreen";
    informationKeys[`${key}Close`] = "common.close";
    informationKeys[`${key}MoveToFirst`] = "controls.moveToFirst";
    informationKeys[`${key}MoveToLast`] = "controls.moveToLast";
    informationKeys[`${key}Shown`] = "controls.hideGraph";
    informationKeys[`${key}Hidden`] = "controls.showGraph";
});

["runTable", "suiteTable", "testTable", "keywordTable", "exceptionTable"].forEach(key => {
    informationKeys[`${key}MoveUp`] = "controls.moveUp";
    informationKeys[`${key}MoveDown`] = "controls.moveDown";
    informationKeys[`${key}Shown`] = "controls.hideTable";
    informationKeys[`${key}Hidden`] = "controls.showTable";
});

["runSection", "suiteSection", "testSection", "keywordSection"].forEach(key => {
    informationKeys[`${key}MoveUp`] = "controls.moveUp";
    informationKeys[`${key}MoveDown`] = "controls.moveDown";
    informationKeys[`${key}Shown`] = "controls.hideSection";
    informationKeys[`${key}Hidden`] = "controls.showSection";
});

["run", "suite", "test", "keyword", "unified"].forEach(key => {
    informationKeys[`${key}AddStatWidgetHeader`] = "widgets.addStatWidget";
    informationKeys[`${key}AddLinkWidgetHeader`] = "widgets.addLinkWidget";
    informationKeys[`${key}AddCustomGraphHeader`] = "customGraph.addCustomGraph";
});

informationKeys["unifiedAddSectionHeader"] = "widgets.addCustomSection";

// element id -> tooltip text in the current language
function get_information_texts() {
    const texts = {
        rflogo: "Robot Framework",
        github: "Github",
        versionInformation: '"placeholder_version"',
    };
    for (const [id, keys] of Object.entries(informationKeys)) {
        texts[id] = [].concat(keys).map(key => t(key)).join("\n");
    }
    return texts;
}

export { get_information_texts };