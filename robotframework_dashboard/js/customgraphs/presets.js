// starting points offered in the gallery; picking one loads it into the builder.
// focusFilter is the index of a where-condition the user still has to fill in.
// Tests are grouped on "test", which follows the suite paths switch like the built-in test graphs,
// so two tests with the same name in different suites are not merged when suite paths are on
// The texts of a preset are the translations presets.<key>.label, .description and .title (the graph title)
const CUSTOM_GRAPH_PRESETS = [
    {
        key: "statisticsPerRun",
        spec: {
            source: "tests",
            where: [{ field: "tags", op: "has", value: "" }],
            x: { field: "run" }, series: { field: "status" },
            metric: { agg: "count" }, viz: { type: "stacked_bar" },
        },
        focusFilter: 0,
    },
    {
        key: "durationTrend",
        spec: {
            source: "tests",
            where: [{ field: "test", op: "is", value: "" }],
            x: { field: "run" }, series: null,
            metric: { agg: "avg", field: "elapsed_s" }, viz: { type: "line" },
        },
        focusFilter: 0,
    },
    {
        key: "mostFailed",
        spec: {
            source: "tests", where: [],
            x: { field: "test" }, series: null,
            metric: { agg: "fail_count" }, order: "value_desc", limit: 10, viz: { type: "hbar" },
        },
    },
    {
        key: "mostFlaky",
        spec: {
            source: "tests", where: [],
            x: { field: "test" }, series: null,
            metric: { agg: "flips" }, order: "value_desc", limit: 10, viz: { type: "hbar" },
        },
    },
    {
        key: "slowestTests",
        spec: {
            source: "tests", where: [],
            x: { field: "test" }, series: null,
            metric: { agg: "avg", field: "elapsed_s" }, order: "value_desc", limit: 10, viz: { type: "hbar" },
        },
    },
    {
        key: "passRatePerVersion",
        spec: {
            source: "runs", where: [],
            x: { field: "project_version" }, series: null,
            metric: { agg: "pass_rate" }, order: "label", viz: { type: "bar" },
        },
    },
    {
        key: "passRatePerTag",
        spec: {
            source: "tests", where: [],
            x: { field: "tags" }, series: null,
            metric: { agg: "pass_rate" }, order: "value_asc", limit: 10, viz: { type: "hbar" },
        },
    },
    {
        key: "keywordTimePerLibrary",
        spec: {
            source: "keywords", where: [],
            x: { field: "library" }, series: null,
            metric: { agg: "sum", field: "total_time_s" }, viz: { type: "donut" },
        },
    },
    {
        key: "topFailureMessages",
        spec: {
            source: "tests",
            where: [{ field: "status", op: "is", value: "failed" }],
            x: { field: "message" }, series: null,
            metric: { agg: "count" }, order: "value_desc", limit: 10, viz: { type: "hbar" },
        },
    },
    {
        key: "failureHeatmap",
        spec: {
            source: "tests", where: [],
            x: { field: "run" }, series: { field: "test" },
            metric: { agg: "fail_count" }, limit: 30, viz: { type: "heatmap" },
        },
    },
    {
        key: "retriedTestsPerRun",
        spec: {
            source: "tests",
            where: [{ field: "attempts", op: "gt", value: "1" }],
            x: { field: "run" }, series: null,
            metric: { agg: "count" }, viz: { type: "bar" },
        },
    },
];

export { CUSTOM_GRAPH_PRESETS };
