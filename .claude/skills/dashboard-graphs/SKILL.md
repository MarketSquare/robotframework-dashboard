---
name: dashboard-graphs
description: Dashboard pages, Chart.js architecture, which graph_data/graph_creation module owns each graph, and the checklist for adding a graph. Use when adding or changing a graph, chart type, tooltip, or page section.
---

# Dashboard Pages and Charts

## Pages / Tabs

### Overview Page
High-level summary of all test runs. Shows the latest results per project with pass/fail/skip counts, recent trends, and overall performance. Special sections: "Latest Runs" (latest run per project) and "Total Stats" (aggregated stats by project/tag). Projects can be grouped by custom `project_` tags.

### Dashboard Page
Interactive visualizations across four sections — Runs, Suites, Tests, Keywords. Layout is fully customizable via drag-and-drop. Most graphs support multiple display modes. Graphs can be expanded to fullscreen (increases data limits, e.g. Top 10 → Top 50).

### Compare Page
Side-by-side comparison of up to four test runs with statistics, charts (bar, radar, timeline), and summaries to identify regressions or improvements.

### Tables Page
Raw database data in DataTables for runs, suites, tests, keywords, and exceptions. Useful for debugging and ad-hoc analysis.

## Chart.js Architecture

### Central Config: `js/graph_data/graph_config.js`
`get_graph_config(graphType, graphData, graphTitle, xTitle, yTitle)` is the single factory function that returns a complete Chart.js config object. All graphs route through it.

### Supported Chart Types
| Type | Chart.js `type` | Usage |
|---|---|---|
| `line` | `line` | Time-series trends (statistics, durations over time) |
| `bar` | `bar` | Stacked bars (statistics amounts, durations, rankings) |
| `timeline` | `bar` (indexAxis: y) | Horizontal bars for timeline views (test status, most-failed) |
| `boxplot` | `boxplot` | Duration deviation / flaky test detection |
| `donut` | `doughnut` | Run/suite distribution charts |
| `heatmap` | `matrix` | Test execution activity by hour/minute per weekday |
| `radar` | `radar` | Compare suite durations across runs |

### Chart Factory: `chart_factory.js`
- `create_chart(chartId, buildConfigFn)` — destroys existing chart, creates new `Chart` instance, attaches log-click handler.
- `update_chart(chartId, buildConfigFn)` — updates data/options in-place for smooth transitions; falls back to `create_chart` if the chart doesn't exist yet.

### Graph Data Modules (in `js/graph_data/`)
Each module transforms filtered DB data into Chart.js-compatible datasets:
- `statistics.js` — pass/fail/skip counts and percentages for runs, suites, tests, keywords.
- `duration.js` — elapsed time data (total, average, min, max).
- `duration_deviation.js` — boxplot quartile calculations for test duration spread.
- `donut.js` — aggregated donut/doughnut data, including folder-level drill-down for suites.
- `heatmap.js` — matrix data (day × hour/minute) for execution activity.
- `messages.js` — failure message frequency data.
- `exceptions.js` — exception message frequency data, aggregated from keywords caught inside TRY/EXCEPT blocks (`ExceptionProcessor` in `processors.py`, stored in the `exceptions` table).
- `tooltip_helpers.js` — rich tooltip metadata (duration, status, message).
- `helpers.js` — shared utilities (height updates, data exclusions).

### Graph Creation Modules (in `js/graph_creation/`)
Each section has its own module that wires data modules to chart factory calls:
- `overview.js` — Overview page project cards and grouped stats.
- `run.js` — Run statistics, donut, duration, heatmap, stats graphs.
- `suite.js` — Suite folder donut, statistics, duration, most-failed, most-time-consuming.
- `test.js` — Test statistics (timeline), duration, deviation (boxplot), messages, most-flaky, most-failed, most-time-consuming.
- `keyword.js` — Keyword statistics, times-run, duration variants, most-failed, most-time-consuming, most-used, exceptions (bar/timeline).
- `compare.js` — Compare page statistics bar, radar, and timeline graphs.

### Common Patterns
- All graphs use the `settings` object (`js/variables/settings.js`) for display preferences (animation, graph types, date labels, legends, axis titles).
- Graph type switching (e.g. bar ↔ line ↔ percentages) is driven by `settings.graphTypes.<graphName>GraphType`.
- Fullscreen mode changes data limits (e.g. top-N from 10/30 to 50/100) via `inFullscreen` and `inFullscreenGraph` globals.
- Clicking chart data points opens the corresponding Robot Framework log via `open_log_file` / `open_log_from_label`.
- Chart color constants (passed/failed/skipped backgrounds and borders) live in `js/variables/chartconfig.js`.

### Clicks on axis labels and bars: `graph_creation/label_click.js`

Chart.js `onClick` only fires inside the chart area, so a click on an axis label needs a plugin. Do not write another one; use these:

| Function | Use |
|---|---|
| `apply_label_click(config, open, { axis, labels })` | Calls `open(label)` for a click on an axis label, with a pointer cursor over labels. On the x axis (bar views) it also sets `options.onClick` so the bar opens the same thing. `labels` is for charts without `data.labels` (the scatter/line timeline). A timeline point keeps its own click (the log). |
| `apply_test_messages_click(config, tests, labelOf, options)` | A test name opens the **Test Messages** modal (`eventlisteners/test_messages_modal.js`): full message, status and attempts of that test in every run of `tests`, newest first. Bar views get the tooltip footer "Click to see the full messages". |
| `apply_message_tests_click(config, messageTests)` | A message in the Test Messages graph opens the tests that failed with it (`message_tests_modal.js`). |

The plugin reads `chart.data.labelClick`, so it survives `update_chart` (which replaces data and options, not plugins).

**A modal must list what the graph shows.** Feed it the same rows the graph was built from, after the section filters: for test graphs that is `get_test_statistics_rows(filteredTests)` (`graph_data/statistics.js`) or the graph's own filtered array, never raw `filteredTests`. Use `get_test_label` for the label so modal and axis agree when suite paths are off.

**Tooltips stay short.** Messages are stored up to `--messagelength` (default 1000). Cut anything message-like in a tooltip with `truncate_message` (`TOOLTIP_MESSAGE_LENGTH` = 120, attempts 80, `graph_data/helpers.js`), titles included, and point to the full text with a click instead (`TEST_MESSAGES_HINT` in `config_helpers.js`, shown when `has_shortened_message(meta)`).

---

## Adding a New Graph (checklist)

Everything keys off one entry in `js/variables/graphmetadata.js`; the rest of the system derives ids, buttons, sections, and defaults from it. Naming is rigid — get it right once:

| Piece | Convention | Example (`runDuration`) |
|---|---|---|
| `key` | `<section><Name>` camelCase | `runDuration` |
| `label` | `"<Section> <Name>"` — **the leading word decides which section grid it lands in** (`Run`, `Suite`, `Test`, `Keyword`, `Compare`, `Table`) | `"Run Duration"` |
| Canvas id | `<key>Graph` (from `_graphHtml`) | `runDurationGraph` |
| Chart instance | `window["<key>Graph"]` (registered by `graphVars` in `graphs.js`) | `window.runDurationGraph` |
| Type-switch buttons | `<key>Graph<View>` | `runDurationGraphBar`, `runDurationGraphLine` |
| Persisted type | `settings.graphTypes.<key>GraphType` (auto-added by `defaultGraphTypes`) | `runDurationGraphType` |
| Create/update fns | `create_<snake_key>_graph` / `update_<snake_key>_graph` — **must be global**, the type-switch handler calls `window["create_<snake_key>_graph"]()` | `create_run_duration_graph` |
| Config builder | `build_<snake_key>_config` | `build_run_duration_config` |

Steps:

1. **`js/variables/graphmetadata.js`** — add `{ key, label, defaultType, viewOptions: ["Bar", "Line"], hasFullscreenButton, html: _graphHtml(key, "Title", viewOptions) }`. Options: `defaultSize`/`minSize` (`{w, h}`), `defaultHidden: true` to ship hidden, `hasVertical` for vertically scrollable timelines. `viewOptions` must be keys of `viewOptionClassMap`. Insert it where it should appear in the default layout order.
2. **`js/graph_data/<name>.js`** (new or existing) — a pure function `get_<name>_data(...)` that turns `filteredRuns`/`filteredSuites`/… into Chart.js datasets. Keep it DOM-free so it can be unit-tested (`testing` skill → JS).
3. **`js/graph_creation/<section>.js`** — `build_<snake_key>_config()` calling `get_graph_config(type, data, title, xTitle, yTitle)`, then the one-liners `create_*` (`create_chart(id, build_fn)`) and `update_*` (`update_chart`). Respect `settings.graphTypes.<key>GraphType` for each view option and `inFullscreen && inFullscreenGraph.includes(key)` for larger limits. Export both.
4. **`js/graph_creation/all.js`** — import and call `create_*` in `create_dashboard_graphs()` and `update_*` in `update_dashboard_graphs()` inside the right section block.
5. **`js/variables/information.js`** — add `key` to `graphKeys` (generates Fullscreen/Close/Move/Show/Hide tooltips) and one `"<key>Graph<View>": "…"` tooltip per view option.
6. **`js/variables/settings.js`** — nothing for plain graphs (types and show/hide lists are derived). Only add a `settings.switch.*` entry if the graph gets its own toggle (e.g. `ignoreSkips`), wired in `eventlisteners/graph_view_buttons.js` and persisted via `set_local_storage_item`.
7. **Template** — nothing; sections already exist (`#runStatisticsSection` … `#runDataHidden`). Compare/Table graphs are the exception and have their own markup patterns in `graphmetadata.js` (`_tableHtml`).
8. **CSS** — only for a new `viewOptionClassMap` icon class (`css/components/06-graphs.css`).
9. **Tests** — reference screenshot for the section changes: regenerate `dashboard_output/dashboard<Section>Section.png` in Docker and update the data snapshot `__snapshots__/03_dashboard/dashboard<Section>Section.json` (`REFERENCE_RUN`, `testing` skill); add a JS unit test for the `graph_data` function.
10. **Docs** — row in the section table of `docs/graphs-tables.md` (Graph Name / Views / Views Description / Notes).

Verify: regenerate the dashboard (`dev-workflow` skill), open the section, switch every view option, toggle fullscreen, hide/show it in Customize mode, reload — position and type must persist.

---

## Custom graphs (user-built, issue #255)

Not part of `graphmetadata.js`: users build them in the builder modal and they are stored as panel specs in `settings.customGraphs`. Code in `js/customgraphs/`:

| File | Role |
|---|---|
| `fields.js` | Field catalog per source (runs/suites/tests/keywords/exceptions + run fields joined on every source), operators per field type, aggregations with their `sums` / `statusSplit` flags |
| `engine.js` | `run_custom_graph_query(spec, data, {runLabel, rowFilter, suitePaths})` → result table `{xKind, x, xLabels, series[], meta}`; rows normalised once per filtered array (WeakMap cache). `x` and series keys are unique; placeholder groups use `\u0000` keys, so show `xLabels` / `series[].label`, never the keys |
| `spec.js` | `validate_custom_graph_spec` (never trust a json config: unknown keys, newer `v`, unsafe regexes), `sanitize_custom_graph_spec` (repairs the builder draft after each change), the status-grouping and percent rules, viz types / orders |
| `presets.js` | Gallery specs; every preset is run by `tests/javascript/customgraphs/spec.test.js` |
| `viz.js` | Result table → `get_graph_config` config (line/bar/stacked/hbar/donut) or a table |
| `widgets.js` | Grid tiles, `normalize_custom_graphs` (ids/sections, once in `setup_graph_order`), `create_custom_graphs`/`update_custom_graphs` (called from `all.js`), save/duplicate/delete, chart registry. Does not import `builder.js`: `layout.js` passes `open_custom_graph_builder` to `setup_custom_graph_buttons` |
| `builder.js` | The `#customGraphModal` (gallery / builder / JSON tabs, live preview) |

Rules the engine relies on:
- A run/suite/keyword row grouped by status lands in every status it has counts for; only aggregations flagged `statusSplit` (count, passed, failed, skipped) stay correct there, so `get_custom_graph_aggs(source, statusGrouped)` offers only those.
- `percent` needs a split by and a `sums` aggregation (`custom_graph_supports_percent`).
- The heatmap places cells on the keys and maps them to labels in the tick and tooltip callbacks; run labels are not unique.
- `invertOrder` (top-level, only with an X axis, key left out when off): `engine.js` reverses the X keys after ordering and limiting; the line time axis over runs gets `scales.x.reverse` instead, and `get_custom_graph_x_range` keeps `min` before `max`.
- Column scrolling (`viz.columns`, only on `CUSTOM_GRAPH_SCROLL_VIZ_TYPES` with an X axis, key left out when unset): `viz.js` turns a `{ start, count }` view into the x scale `min`/`max` (category indexes, run starts on the line time axis); `widgets.js` keeps the view per chart id in `customGraphViews` and drives it from the `.custom-graph-scrollbar` and shift + wheel.
- Hover details (`viz.details`, a subset of `CUSTOM_GRAPH_DETAILS` in fixed order, not on tables, no `status` for exceptions, key left out when empty): only then `engine.js` adds `details[column]` to every series (`{ runCount, status?, passed?, failed?, skipped?, lists }`, null without rows; lists capped at 10). Tests/suites list their own failed rows; other sources the failures of the runs behind the value; a passed/skipped status group lists none. `viz.js` `get_custom_graph_tooltip_content` builds the lines, `customgraphs/tooltip.js` renders them in the fixed `#customGraphTooltip` element, from `tooltip.external` (`widgets.js`, `interaction` mode `nearest`) and on hovering a run in `custom_graph_runs_modal.js`; for that a value of several runs has `details.byRun[runStart] = { value, details }` (no `value` on percentages).
- Log linking: every result series carries `runs[column]` = `[{ runStart, id }]` (`id` = the one suite/test of that run in the cell, else `""`). `viz.js` drops the built-in `onClick`; `get_custom_graph_clicked_value` maps a clicked element to `{ name, runs }` and `widgets.js` opens it with `open_test_log` (one run) or `eventlisteners/custom_graph_runs_modal.js` (several). Off in the builder preview (`logLinks: false`).

Adding a field: one entry in `fields.js` + the value in `build_custom_graph_rows` (engine.js) + a unit test. Adding a preset: one entry in `presets.js` + a row in `docs/custom-graphs.md`. `viz.js` is unit tested in `viz.test.js`. Robot coverage lives in `08_layout.robot` (`Get Custom Graphs In Grid` reads charts via `Chart.getChart(canvas)`).

