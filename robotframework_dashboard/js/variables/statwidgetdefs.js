// Definitions of all available stat widget data sources, grouped by section.
// Used to populate the "Add Stat Widget" modal and to resolve stat values at render time.
// The text of a stat is the translation stats.<key>, see get_stat_label in statwidgets.js.

const STAT_WIDGET_DEFS = [
    // Run scope
    { key: "run.totalRuns", section: "Run" },
    { key: "run.passedRuns", section: "Run" },
    { key: "run.failedRuns", section: "Run" },
    { key: "run.skippedRuns", section: "Run" },
    { key: "run.totalRunTime", section: "Run" },
    { key: "run.averageRunTime", section: "Run" },
    { key: "run.averagePassRate", section: "Run" },
    // Suite scope
    { key: "suite.totalSuites", section: "Suite" },
    { key: "suite.uniqueSuites", section: "Suite" },
    { key: "suite.passedSuites", section: "Suite" },
    { key: "suite.failedSuites", section: "Suite" },
    { key: "suite.skippedSuites", section: "Suite" },
    { key: "suite.passRate", section: "Suite" },
    { key: "suite.totalTime", section: "Suite" },
    { key: "suite.avgTime", section: "Suite" },
    // Test scope
    { key: "test.totalTests", section: "Test" },
    { key: "test.uniqueTests", section: "Test" },
    { key: "test.passedTests", section: "Test" },
    { key: "test.failedTests", section: "Test" },
    { key: "test.skippedTests", section: "Test" },
    { key: "test.passRate", section: "Test" },
    { key: "test.totalTime", section: "Test" },
    { key: "test.avgTime", section: "Test" },
    { key: "test.reranTests", section: "Test" },
    { key: "test.recoveredOnRerun", section: "Test" },
    { key: "test.failedAllAttempts", section: "Test" },
    // Keyword scope
    { key: "keyword.totalExecutions", section: "Keyword" },
    { key: "keyword.uniqueKeywords", section: "Keyword" },
    { key: "keyword.passedKeywords", section: "Keyword" },
    { key: "keyword.failedKeywords", section: "Keyword" },
    { key: "keyword.skippedKeywords", section: "Keyword" },
    { key: "keyword.passRate", section: "Keyword" },
    { key: "keyword.totalTime", section: "Keyword" },
    { key: "keyword.avgTime", section: "Keyword" },
];

const STAT_WIDGET_COLORS = [
    { value: "white-text",  labelKey: "colors.default" },
    { value: "blue-text",   labelKey: "colors.blue" },
    { value: "green-text",  labelKey: "colors.green" },
    { value: "red-text",    labelKey: "colors.red" },
    { value: "yellow-text", labelKey: "colors.yellow" },
];

const STAT_WIDGET_BG_COLORS = [
    { value: "",          labelKey: "colors.default" },
    { value: "blue-bg",   labelKey: "colors.blue" },
    { value: "green-bg",  labelKey: "colors.green" },
    { value: "red-bg",    labelKey: "colors.red" },
    { value: "yellow-bg", labelKey: "colors.yellow" },
];

// Stat-widget property names whose values are raw seconds and must be passed through format_duration
const TIME_PROPS = new Set([
    'totalRunTime', 'averageRunTime', 'averageTestTime', // run scope
    'totalTime', 'avgTime',                               // suite / test / keyword scope
]);

export { STAT_WIDGET_DEFS, STAT_WIDGET_COLORS, STAT_WIDGET_BG_COLORS, TIME_PROPS };
