# Changelog

All notable changes to this project are documented in this file.
Every version is also available as a [GitHub Release](https://github.com/MarketSquare/robotframework-dashboard/releases).

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

---

## [2.6.0](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v2.6.0) - 2026-12-18

### Added
- Share filters through the URL — the active page and every global filter that differs from the default (runs, run tags, versions, dates, metadata, amount, suite path and custom filters) are kept in the query string, e.g. `?page=dashboard&run=WebshopUI&tag=dev&amount=3`. Copy the address to share or bookmark a filtered view; a reload keeps the filters. Values that don't exist in the opened dashboard are ignored, so a link never hides every run
- Tests behind a message — click a message in the Test Messages graph (a bar, or the message label in either view) to list the tests that produced it, with the number of runs per test. **Copy All** copies the test names, and with `--uselogs` a test name opens the log of the latest run with that message, at that test
- Full test messages — click a test name in the Test Statistics, Compare Tests, Most Failed and Most Flaky graphs (or a bar in their bar views) to see the full message, status and rerun attempts of that test in every shown run, newest first, with a link to each log. Tooltips keep messages short and point to the click
- `--messagelength` sets how many characters of a test, attempt or exception message are stored (default `1000`, `0` keeps them whole); a clipped message ends in `…`
- **Include Skips** switch on the Test Messages graph — counts the messages of skipped tests as well, shown in the skipped colour: each bar is split into its failed and skipped tests, and a skipped point in the timeline is yellow
- The server credentials can be set with `ROBOTDASHBOARD_SERVER_USER` and `ROBOTDASHBOARD_SERVER_PASSWORD`, to keep them out of the process list

### Fixed
- Names, tags, metadata and messages from `output.xml` are escaped everywhere the dashboard shows them (Overview, Tables, filter modal, settings, alerts and widgets), so they can no longer run script in the dashboard or on the admin page. A test message starting with `*HTML*` is still rendered as HTML, like in the Robot log. Link widgets only accept `http:`, `https:` and relative URLs
- Rerun pipelines that merge each retry onto the failed tests and then merge that result back into the full run (nested `rebot --merge`) store the error of the last attempt instead of part of the merge banner, and list every attempt once
- Tests that `rebot --merge` appended from a later output no longer keep the `Test added from merged output.` wrapper in their message, and URLs in merged messages are stored as plain text instead of HTML links, so the same error groups the same way whether or not the test went through a merge
- Messages were cut to 150 characters, so long assertion failures lost the part that explains them and messages that only differed after character 150 were grouped together
- With the `run_name` label setting, runs that share a run name no longer collapse into one timeline column, and Compare and log links no longer pick the first run with that name
- An uploaded `log.html` is linked to its own run: before, it went to the oldest run with a matching path, so newer runs never got their log
- A failed insert no longer leaves half a run behind that is then rejected as a duplicate forever; every output is stored in one transaction
- A run at exactly `.000000` seconds is no longer skipped as a duplicate of any other run in the same second
- `-o a.xml b.xml` (and `-f`, `-r`) no longer drops every value after the first
- `-r age=6mo` meant 6 minutes; values like `6mo` and `10days` are now rejected
- `-r tag=prod` no longer also removes runs tagged `preprod` or `production`, and test tags keep their inner spaces
- A dashboard title with a quote (`-t "Tim's board"`) no longer breaks the dashboard
- Metadata filters match whole values, so `Env: prod` no longer matches `Env: production`, and the test section matches whole suite names
- A run with only skipped tests counts as skipped everywhere
- Compare radar values are aligned to the right suites
- `/add-log` only replaces an existing log once the database update succeeded, a folder named `ERRORS` no longer fails good uploads, gzip uploads are capped at 1 GiB unpacked, and passwords containing `:` and IPv6 hosts (`[::1]:port`) work with `--server`
- Escape in a fullscreen graph closes only the dialog opened from it, not fullscreen as well

### Changed
- The Test Messages graph counts the messages of failed tests only by default; switch on **Include Skips** for the previous result
- Stored messages are kept up to `--messagelength` (1000 characters by default) instead of 150. Runs already in the database keep their old messages: remove and re-add an output to store it again
- Every error exits with code 1 instead of 0
- `--timezone` must be `+HH:MM`, `--quantity` at least 1, and `--jsonconfig` valid JSON; `-r age=` values must match the documented units
- Non-ASCII server credentials are rejected at startup; before, they gave a 500 error on every request
- Python 3.9 is the minimum supported version
- Faster imports — storing 504 outputs went from 11.0 s to 2.6 s, and an output that is already in the database is skipped after reading only its header
- Closing the filter or settings modal without a change no longer rebuilds the dashboard, and graphs in hidden or collapsed sections are only drawn once they become visible

---

## [2.5.0](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v2.5.0) - 2026-10-17

### Added
- Custom graphs — build your own graph in any dashboard section (Run, Suite, Test, Keyword and Unified) from the **+** in the section header in Customize mode. Start from one of 11 presets (statistics per run, duration trend, most failed, most flaky, slowest tests, pass rate per version or tag, keyword time per library, top failure messages, failure heatmap, retried tests per run) or from scratch. The builder has a live preview and lets you pick the data (runs, suites, tests, keywords or exceptions), filter it, choose the X axis, a split, a metric (count, sum, average, min, max, median, p90, p95, distinct count, pass rate, passed/failed/skipped counts or status flips), order and limit, and the chart type (line, bar, stacked bar, horizontal bar, donut, heatmap or table, optionally as percentages). Graphs can follow the global and section filters, open in fullscreen, switch to a data table, and be edited, duplicated, removed, resized and shared as JSON. They are stored with the layout, so undo/redo and `--jsonconfig` work for them too
- Notes on test results (opt-in, Settings > Defaults > Test Notes) — right-click a test in the test graphs, or use the pencil in the Tests table or the new Test Notes widget, to note why it failed. A note has a text (links become clickable) and an optional category with a color. Graph bars of noted tests get a border in the category color, and the tooltip shows the note. The Notes manager lists every note, deletes them in bulk, manages categories, exports and imports notes as JSON, and keeps notes of other dashboards or removed runs under **Unmatched** until you delete them. Notes are stored in the browser and a banner warns when its storage is nearly full
- Printing and Save as PDF — every page prints as it looks on screen (theme, filters, layout, custom graphs, widgets and notes) without the on-screen controls. Section filters print as plain values, tiles keep their position and are never split over two pages, tables print every row of their current page, and a graph open in fullscreen prints alone. Pages print in landscape on white paper

### Fixed
- `/log` on the server only serves logs from the server's log folder or the log next to an output stored in the database, and log resources only from the log's own folder; before, any file the server could read was served. File names in requests must be plain names, uploads are processed in a private temporary folder so they can never overwrite or delete files in the working folder, the 404 page escapes the requested path, and the database queries for removing runs and updating log paths use bound parameters
- Overview project bars no longer go missing when the overview is first opened with a filter active
- The "Rerun" line on the Overview run cards no longer disappears when the timezone conversion or millisecond settings are on
- Clicking a bar in the date histogram of the filter modal no longer leaves out runs from that bar's last minute
- The **AND** mode of custom filters now keeps only runs that have every selected value, instead of acting like **OR**
- Tests whose `rebot --merge` rerun was skipped keep the attempt history before the skip, and their message no longer contains rebot's `Original message:` prefix and HTML escaping
- Server log files with "report" in their name (e.g. `log-reporting-api.html`) are linked to their run again; only a `report` prefix marks a report
- The listener no longer crashes with `--log NONE` and `uploadlog=true`, gives a clear error with `--output NONE`, and prints its normal error instead of a traceback when `limit=` can't reach the server

### Changed
- Uploads through the listener or `/add-output-file` (and `output_data` on `/add-outputs`) no longer touch the server's working folder. A run uploaded without its log therefore no longer links to a `log.html` that happens to sit in the server's working folder; to link logs, upload them with `uploadlog=true` (listener) or `/add-log-file`, or use `--logurl`
- `/log` returns status 404 instead of 200 for a log it doesn't serve

---

## [2.4.1](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v2.4.1) - 2026-09-28

### Changed
- Much faster filtering on large dashboards — suites, tests and keywords are matched to the filtered runs with a set lookup instead of a scan per row, and the millisecond/timezone versions of the data are computed once per setting instead of on every filter change. On a dashboard with 504 runs and 208k tests, applying the default filter went from 1.2 s to 0.4 s and applying all runs from 9.8 s to 3.6 s
- Faster Most Failed, Most Flaky and Messages timelines — their rows are grouped once by test and run instead of scanning every row for every cell, and the rules of a `--messageconfig` are compiled once
- The Overview page only draws the donut of a run card when the card scrolls into view, so updating an Overview with hundreds of run cards went from about 4 s to under 0.1 s
- Faster Tables page — the column types are set up front instead of DataTables checking every cell on every update (3.9 s to 2.4 s with all runs)
- Faster initial load — the embedded data is decompressed in parallel with the browser's native `DecompressionStream`, and the pako library is no longer needed (also not in `--offlinedependencies` mode). The dashboard now needs Chrome 80+, Firefox 113+ or Safari 16.4+. Loading the 504 run dashboard went from 3.8 s to 2.3 s

### Fixed
- The donut charts of the Overview run cards were never freed when the cards were rebuilt, so the page used more memory with every filter change
- The Messages timeline with a `--messageconfig` relied on an undeclared variable and a block-scoped function that break in strict JavaScript

---

## [2.4.0](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v2.4.0) - 2026-09-26

### Added
- Drag to select time histogram for the date filter — the filter modal now opens with a bar chart of runs per time bucket above the date range, stacked by run status. Drag across the bars to fill the date inputs and zoom in (the chart re-buckets finer on every drag, so a month at a bar per day becomes a week at a bar per 6 hours), click a single bar to select that bucket, or use **Reset Range** for the full span. Hovering a bar lists every run in it with its passed/failed/skipped counts. The histogram follows every other filter but not the date range itself, so widening the range always brings runs back
- Run counts and greying out of impossible filter options — every option of the Runs, Run Tags, Versions, Metadata and custom filter dropdowns shows how many runs remain if that option is selected, and options that can only ever yield zero runs are greyed out (they stay visible and selectable). Counts are computed with every filter except their own applied, and in **NOT** mode a count is what is left over. Both the counts and the greying out can be turned off in Settings > Defaults
- Segmented section tracks in the menu bar — the sections of a page now sit in a rounded track directly after the page itself, with a filled pill marking the section in view, for the Overview (project bars), the Dashboard (`Runs`, `Suites`, `Tests`, `Keywords`) and, for the first time, the Tables page. In the responsive sidebar the pages became collapsible groups: the page you are on is expanded and a chevron folds its sections away
- Custom filter attributes on the Overview run cards — `custom_filter` key/value pairs can be shown on the run cards via Settings > Overview > "Display Custom Filter attributes on run cards"

### Fixed
- The amount filter is applied per project instead of over the combined run list, so a project with a lower run frequency no longer drops out of the Overview entirely. The same holds for retention: `-r limit=N` (and the admin page and `/remove-outputs`) now keeps the N newest runs *per project*, where it could previously wipe a low frequency project's whole history. A run is kept when it is in the last X of at least one of its projects, so the shown total can exceed X — the filter modal label is now **"Amount per project"** and its ⓘ popup explains this
- Navigating back to the Overview after clicking a project card resets the filter that the card applied, unless the filter was changed by hand in the meantime
- The page behind an open modal no longer scrolls — Bootstrap locks `<body>`, but the dashboard's scroll container is `<html>`
- Long information popups near the bottom of the window are no longer cut off; they flip above their icon and are clamped to the window
- The Overview bar settings (*projects by Name*, *projects by Tag*, *latest runs*, *total stats*) now rebuild the section navigation, which kept buttons for bars that had been switched off and missed the ones that appeared
- The filter dropdown panels paint their own opaque surface, so the modal rows underneath no longer show through an open dropdown; the search box inside them is sticky, and `--color-text-muted` now passes WCAG AA contrast on the light theme
- Three JavaScript imports that only resolved because the bundler flattens every module into one scope (`filteredAmount`, the `setup_*_in_select` functions and `set_filter_show_current_version`)

### Changed
- The four largest source files were split along their existing seams: `server.py` into `server.py` + `server_models.py` + `server_routes_outputs.py` + `server_routes_logs.py`, `js/eventlisteners.js` into `js/eventlisteners/` (8 modules), `js/filter.js` into `js/filter/` (8 modules) and `css/components.css` into `css/components/` (8 numbered files, path order is cascade order). `from robotframework_dashboard.server import ...` keeps working for the models, the bundled `<script>` and `<style>` are unchanged, and no user-visible behaviour changed
- The `/dev/` documentation now rebuilds the example dashboard from `main` on every deploy, so it is no longer the example of the last release; `/vX.Y.Z/` keeps serving the example committed with that release
- Pushing a release tag no longer triggers a second docs deploy that could only fail, which left a red cross on every release commit
- The filter dropdowns (Filter Profiles, Run Tags, Versions, custom filters and the hidden custom filter pickers in Settings) open above their select when there is not enough room below and are capped to the available space, so opening one near the bottom of the modal no longer adds a scrollbar and makes the page jump

---

## [2.3.0](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v2.3.0) - 2026-09-22

### Added
- Rerun attempt history — when a merged `output.xml` (`rebot --merge` after `robot --rerunfailed`) is imported, every attempt of a re-executed test is stored. A new **Reruns** select on the Test section (and on the Compare page) switches between *Mark Reruns* (blue border + per-attempt tooltip), *Final Result* and *First Attempt* for the Test Statistics, Most Flaky, Recent Most Flaky, Most Failed, Recent Most Failed and Messages graphs. Most Flaky now counts a pass-on-retry as a flip, Overview run cards show a `Rerun: N (fixed M)` line, the Tables page gained an `attempts` column and three new stat widgets are available: Re-executed Tests, Recovered On Rerun and Failed All Attempts. See the new Reruns docs page
- Exception tracking — exception messages caught by `TRY`/`EXCEPT` blocks are stored in a new `exceptions` table (added automatically to existing databases) and shown in a new **Keyword Exceptions** graph (Bar / Timeline) and an **Exceptions** table
- The global filter (runs, run tags, dates, versions, custom filters, ...) now also applies to the Overview page; an indicator dot on the filter icon shows when a filter is active. The per-project and Latest Runs version dropdowns on the Overview are replaced by the global version filter, and the Overview percentage dropdown moved to Settings > Overview
- Versioned documentation site — the docs are built per release with a version switcher in the navbar; `/` is the latest release, `/dev/` tracks `main` and `/vX.Y.Z/` exists for every release
- The admin page asks for confirmation before removing outputs and refuses an empty remove form

### Fixed
- The Overview page no longer fails to load when a project name contains a character with a special meaning in CSS (e.g. `.`, `:`, `[`, `/`) or starts with a digit
- Clicking the "remove by limit" number input on the admin page no longer sends a remove request by itself; a limit below 1 is now rejected by the admin page, the server (HTTP 422) and the CLI (`-r limit=0` previously removed every run)
- Clicking a project card on the Overview page (with "Display bars with projects by Tag" enabled) now pre-selects the project tag instead of opening an empty Dashboard
- Reset Filters now also resets the Tag Mode to AND
- The Reruns select refreshes every graph that marks re-executed tests, not only Test Statistics
- Modal header buttons are aligned to the right edge again after the Bootstrap upgrade
- `--messageconfig` patterns containing quotes no longer leave the dashboard stuck on the loading spinner
- Run metadata is shown in document order instead of a per-process random order
- Merged suites without a start time in `rebot` output fall back to the earliest test start
- `example/database/sqlite3.py` and `example/database/mysql.py` are brought in line with the current `AbstractDatabaseProcessor` interface (`--databaseclass` reference implementations)

### Changed
- jQuery is no longer bundled: DataTables 3 is jQuery-free and all remaining jQuery calls are rewritten to plain DOM, making every generated dashboard ~90 KB smaller
- Browser libraries upgraded: Chart.js 4.5.0, chartjs-plugin-datalabels 2.2.0, chartjs-adapter-date-fns 3.0.0, chartjs-chart-boxplot 4.4.5, chartjs-chart-matrix 3.1.0, GridStack 13.3.0 (fixes dragging on Chrome 144+), Bootstrap 5.3.8, DataTables 3.0.4, pako 3.0.2; offline copies and `THIRD_PARTY_LICENSES.txt` updated accordingly
- Test fixtures are now generated by `tests/robot/resources/generator/` from two simulated projects so every graph has data; the example dashboard is built with `scripts/example.py`

---

## [2.2.0](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v2.2.0) - 2026-09-14

### Added
- Custom link widgets — add CRUD-managed link cards to the dashboard layout for quick navigation to external resources
- "Move to First" / "Move to Last" controls for graphs, stat widgets, link widgets, and custom sections in Customize view mode
- Section header action icons replace the old "+ Add..." drop tiles, and the Add Stat Widget modal gained a "Multiple" tab for adding several stats at once with shared or random colors
- Tag-scoped output retention — `--limit` and `--age` based run removal can now be scoped to specific tags, keeping trimmed runs limited to the projects/tags you choose
- Runs are now logged to a `.jsonl` file before being removed from the database, preserving a record of pruned runs
- Relative run time on Overview run cards — run timestamps now show a human-readable relative time (e.g. "15 minutes ago") with the exact timestamp available on hover
- The `robotdashboardlistener` now ships inside the `robotframework-dashboard` package itself, and both the listener and `robotdashboardscript.py` accept a host URL without a port
- `log_url` support for the `/add-output-file` server endpoint, matching the existing CLI `--logurl` behavior
- `/add-log-file` now accepts `report*` filenames — the file is saved and a warning (not an error) is returned if no matching log file is found yet

### Fixed
- The Compare page's "Only Changes" filter no longer blanks the Test statistics graph
- Log file links now resolve correctly against `filteredRuns` when local time mode is enabled
- Output XML processing no longer fails on suites/tests that contain no keywords

---

## [2.1.0](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v2.1.0) - 2026-05-25

### Added
- Age-based run removal — configure a maximum run age so that old runs are automatically pruned from the database on import
- Basic authentication for server endpoints — protect the dashboard server with a username and password
- Suite path filtering with breadcrumb navigation — filter the dashboard to a specific suite path and navigate the hierarchy with a breadcrumb trail
- Toggle filters for top graphs in the Suite, Test, and Keyword sections — show or hide individual series directly from the graph area
- Custom sections — add, rename, and delete custom dashboard sections via a modal dialog

---

## [2.0.0](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v2.0.0) - 2026-05-16

### Added
- Statistical widgets for runs, suites, tests, and keywords — summary cards shown across dashboard sections
- Information icon (SVG) added to dashboard labels for contextual hints
- Log URL support — log file links can now be passed and displayed alongside run results
- Standalone script to push existing `output.xml` files to a running dashboard server
- Custom filters in output data processing — pass arbitrary key=value filters at import time
- NOT tag filter — negate tag conditions in the filter dialog
- Undo/redo functionality for layout changes — revert or reapply GridStack layout modifications
- Statistical benchmarking support for performance tracking across runs

### Fixed
- Exit code changed to `1` in `robotdashboardlistener` on error, enabling correct CI failure detection
- Docker Python-test image now hardcodes Ubuntu tag for reproducible builds

### Changed
- Horizontal scrolling enabled for all data tables, improving usability on smaller screens
- Overview bars now ordered correctly across all project sections
- Additional acceptance tests added for the overview page

---

## [1.9.0](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v1.9.0) - 2026-04-15

### Added
- HTTPS support for the dashboard server — pass SSL certificate and key files to serve the dashboard securely
- Relative path support for run/log file links in the generated dashboard, making it more portable across environments
- Run name aliases — configure custom labels on chart axes instead of timestamps via Settings > Run Label Display
- Merge filter profiles — combine any saved filter profile into the current active filter
- Persistent graph view toggles — chart display preferences are now saved to localStorage

### Fixed
- Label positioning on timeline charts — bar labels are now centered correctly
- Missing y-axis labels in top-10 charts

### Changed
- Improved Docker-based test infrastructure with Linux and Windows containers covering all test types (Python, JavaScript, and robot tests)

---

## [1.8.2](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v1.8.2) - 2026-03-29

### Added
- No-autoupdate mode: manual "Refresh Dashboard" button shown in the dashboard when `--noautoupdate` is active
- Custom branding — title and logo configurable in Settings; custom logo syncs with the browser tab favicon
- Settings to toggle which suite is shown in the Test Section suite select and the Suite Section suite select
- Sorting for test names in the Test Statistics filter
- Sorting for run tags in the filter dialog
- Python and JavaScript unit tests added to the project

### Fixed
- Profile bug where `useAndOrTags` was written twice to the settings JSON

### Changed
- Improved suite selection settings and dropdown usability in the statistics tabs

---

## [1.8.1](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v1.8.1) - 2026-03-10

### Fixed
- Timezone handling bug that caused incorrect rendering in line graphs

---

## [1.8.0](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v1.8.0) - 2026-03-08

### Added
- Filter Profiles — save, name, and quickly apply filter configurations; stored in localStorage and pre-configurable via `--jsonconfig` / `--forcejsonconfig`
- Timezone support — timezone stored alongside each run's start time; `--timezone` CLI option; "Convert Timestamps to Local Timezone" toggle in Settings
- `--noautoupdate` server flag — disables dashboard regeneration on every upload
- Manual "Refresh Dashboard" and "Refresh Admin Data" buttons on the admin page (used in combination with `--noautoupdate`)
- When deleting an output via the server, any linked log file is now automatically cleaned up

### Fixed
- Section filter selections no longer reset when entering or exiting fullscreen mode

---

## [1.7.0](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v1.7.0) - 2026-02-28

### Added
- New Theme tab in Settings — customize Background, Card, Highlight, and Text colors for light and dark mode independently, with reset buttons
- Scatter/Line view for Test Statistics — plots test results as colored dots on a time-based axis
- Individual graph loading spinners and a full-page loading overlay for heavy operations
- Fullscreen mode can now be closed by pressing the Escape key
- New Log Linking documentation page

### Fixed
- Ignore Skips toggle in Most Flaky and Recent Most Flaky graphs now correctly applies

### Changed
- Tooltips across all major graphs now show richer information: run duration, pass/fail/skip counts, and failure messages
- CSS refactored into four modular files: `base.css`, `colors.css`, `components.css`, `dark.css`
- Major JS refactor: shared chart factory and config helpers remove ~3,120 lines of duplication

---

## [1.6.2](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v1.6.2) - 2026-02-11

### Changed
- Project transferred from [timdegroot1996/robotframework-dashboard](https://github.com/timdegroot1996/robotframework-dashboard) to [MarketSquare/robotframework-dashboard](https://github.com/MarketSquare/robotframework-dashboard) — all documentation and GitHub links updated

### Fixed
- Overview cards based on `project_` run tags now correctly show the project name without the `project_` prefix

---

## [1.6.1](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v1.6.1) - 2026-02-09

### Fixed
- Hidden overview sections now correctly expand the top visible section on reload
- `project_` prefix correctly removed from project names in the Total Statistics bar and Latest Runs bar

---

## [1.6.0](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v1.6.0) - 2026-02-08

### Added
- Database is now vacuumed on exit to reclaim disk space; disable with `--novacuum`
- `--removeruns` / `-r` accepts `limit=N` — removes all runs except the N most recent
- Server: admin and dashboard endpoints swapped (`/admin` for the admin page, `/` for the dashboard)
- Server: `/add-output-file` and `/add-log-file` endpoints now support `.gzip` / `.gz` compressed uploads
- Server: `/remove-outputs` accepts a `limit` parameter
- Listener: outputs and log files now uploaded as compressed `.gz` multipart files
- Overview page: customizable section ordering (saved to localStorage), test run names shown inside project bars, total statistics bar per project, duration formatting in overview cards

---

## [1.5.0](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v1.5.0) - 2025-12-29

### Added
- Server: `add-output-file` endpoint for multipart file upload (also accessible from the admin page)
- Server: `add-log-file` endpoint for multipart log file upload
- Server: `get-logs` endpoint to list all linked log files
- Server: `remove-outputs` supports `all=true` to remove all outputs at once
- Server: `remove-log` supports `all=true` to remove all log files at once
- Server: version tags can be provided to outputs via admin page and endpoints
- Overview page: orderable sections (order saved to localStorage)
- Overview page: sort projects by most recent / oldest / most fails / most skips / most passed

### Fixed
- Overview card color was incorrectly shown when a run contained only skipped tests

### Removed
- `admin_json_config` removed from the admin page; use `--jsonconfig` with `--forcejsonconfig` instead

---

## [1.4.0](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v1.4.0) - 2025-12-09

### Added
- Same-status filter in test statistics and compare test statistics (filter by passed / failed / skipped)
- Unified Dashboard Sections toggle — merges all dashboard sections into one (title configurable via `--dashboardtitle`)
- Version tag syntax for `--output` and `--folder` arguments: `output.xml:version_v1.0`
- `--forcejsonconfig` CLI option — forces the JSON config to apply on every load instead of only when no localStorage config exists

### Fixed
- First donut graph on the overview page displayed incorrect statistics

### Changed
- Styling improvements: clearer active graph indication and clickable icon feedback
- Improved popup list styling for consistency
- New loading icon

---

## [1.3.1](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v1.3.1) - 2025-12-03

### Added
- FastAPI-offline replaces FastAPI — enables offline usage of the `/docs` route and better integration with `--offlinedependencies`
- ReDoc documentation button on the admin page
- Dashboard HTML/JS/CSS fully modularized in the package (+10,150 / −9,379 lines) — enables a much cleaner development workflow

### Fixed
- `--dashboardtitle` now works correctly when the dashboard server is active

---

## [1.3.0](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v1.3.0) - 2025-11-28

First version published as a GitHub Release at release time; releases for older versions were backfilled from this changelog.

### Added
- Dedicated [documentation website](https://marketsquare.github.io/robotframework-dashboard/) built with VitePress
- Overview page: project bars show each project as a separate bar with all its runs
- Overview page: version tags on run level via `--projectversion` CLI option, with version filter in the dashboard
- New graphs: Most Time Consuming Suite, Most Time Consuming Test, Most Time Consuming Keyword, Most Used Keyword
- Offline mode: `--offlinedependencies` bundles all external JS/CSS into the HTML for fully offline use
- Slim package: server is now optional — install with `pip install robotframework-dashboard[server]` or `[all]`

### Changed
- Dashboard HTML size reduced ~30% by minifying whitespace
- Improved localStorage forward/backward compatibility between versions

---

## [1.2.2](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v1.2.2) - 2025-11-04

### Added
- Keyword library owner filter in Settings — ignore specific libraries in the keyword section; display keyword owner/library on graphs
- `CONTRIBUTING.md` added to the project

### Fixed
- First row of bar graphs was not displayed correctly when bar rounding was enabled
- Times Run graph axis

> **Note:** The keyword owner column is not backward compatible — you need to re-add existing outputs for this data to be populated.

---

## [1.2.1](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v1.2.1) - 2025-09-25

### Changed
- Duration unit auto-conversion (d/h/m/s) now also applied in the run statistics graph

---

## [1.2.0](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v1.2.0) - 2025-09-24

### Added
- Bar graph edge rounding configurable from 0 to 8 pixels in Settings
- Overview tab: toggle to show all runs for a project instead of only the latest
- Server admin page authentication: `--server default:username:password` or `--server host:port:user:pass`
- URL page parameter for direct tab linking: `?page=overview`, `?page=dashboard`, `?page=compare`, `?page=tables`
- Duration graphs now auto-convert units to d/h/m/s
- Relative file paths in log links are now handled

### Fixed
- Run tags no longer overflow when many tags are present
- Opening the dashboard through the overview page did not work
- Python 3.8 support restored (incompatible syntax removed; uvicorn pinned to ≥0.33)

---

## [1.1.3](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v1.1.3) - 2025-07-22

### Fixed
- Scroll-into-view behavior when entering/exiting edit mode no longer causes disorienting jumps when many graphs are hidden
- Resizing graphs in edit mode now always triggers an immediate chart redraw
- Fullscreen mode page scrollbar no longer appears
- `output_tags` is now actually optional in server POST messages

### Changed
- Settings gear icon split into two tabs: Graphs and JSON
- Suite filter "All Suites" renamed to "All Suites Separate" and new "All Suites Combined" option added

---

## [1.1.2](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v1.1.2) - 2025-07-09

### Fixed
- Admin localStorage config is now applied on the server on load; previously the dashboard could get stuck on load

---

## [1.1.1](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v1.1.1) - 2025-07-09

### Fixed
- Server crash when `admin_json_config` was empty
- Scrollbar width twitching when the layout changed

### Changed
- README documents the GridStack-based layout; example screenshot updated

---

## [1.1.0](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v1.1.0) - 2025-07-07

### Added
- Customizable layout completely reworked with an edit mode (powered by GridStack): show/hide sections and graphs directly on the page, drag-and-drop resize to any size
- `--jsonconfig` / `-j` CLI option for setting a default config (layout, settings, theme); applied only when no existing localStorage config is present
- Section filters remain visible in fullscreen mode
- Graph type buttons replaced with icons to save canvas space in the customized layout
- Alert and confirmation popups

### Fixed
- Use Suite Path toggles now apply correctly across all relevant graphs
- Donut Total Status graph sometimes mixed up passed/failed/skipped statuses
- Event listeners were added repeatedly on redraw
- Suite names and fullscreen edge cases

### Changed
- All settings unified into a single localStorage settings object accessible via the Settings icon (copy, edit, update)
- Information popups (tooltips) moved to graph type icons to reduce layout height

---

## [1.0.2](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v1.0.2) - 2025-06-27

### Added
- "Set Amount to All Runs" button in the run amount filter popup
- Setting to disable graph axis titles

### Fixed
- Suite folder drill-down was matching incorrectly — now resolved
- Very long suite names are shown with multiline tooltips instead of being truncated

### Changed
- Suite folder bars now have a hover effect to indicate drill-down is available
- Section filters on small screens no longer break to the next row
- Initial grid view and icon changes

---

## [1.0.1](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v1.0.1) - 2025-06-21

### Fixed
- Log file links on the overview page were not opening correctly

### Changed
- Compare graph default order

---

## [1.0.0](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v1.0.0) - 2025-06-20

### Added
- **Overview Page** — new top-level page showing all projects; projects determined by root suite name or `project_` run tags
- **Compare Page** — three new comparison graphs (including a radar graph); compare up to 4 runs side by side
- Icons throughout the UI: filters, customize view, graph settings, theme, database summary, version, bug report, GitHub/docs links
- Metadata filter — supports both run-level and suite-level metadata key/value pairs; treated as run-level when used in filters
- Complete menu overhaul for easier navigation

### Fixed
- Dashboard printing now renders at the correct scale (recommended: 75–90%, landscape mode)
- Log file opening from graphs and labels fixed in various edge cases
- Admin page menu and version display

---

## [0.9.4](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.9.4) - 2025-06-05

### Added
- Graph animation enable/disable toggle in Settings
- Animation duration setting (default: 1500 ms)

### Changed
- General code cleanup

---

## [0.9.3](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.9.3) - 2025-06-04

### Added
- Heatmap graph in the Run section (with minute-level detail)

### Fixed
- Clicking donut graphs didn't always trigger a redraw — now fixed

### Changed
- Duplicate run detection now runs before full output processing (significant performance improvement for large output files)
- `AbstractDatabaseProcessor` now requires a `run_start_exists(self, run_start: str) -> bool` method for early duplicate detection

---

## [0.9.2](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.9.2) - 2025-05-31

### Added
- `AbstractDatabaseProcessor` abstract base class for custom database implementations
- Maximum Graphs Per Row setting (1–4) in Settings
- Numerical run statistics block added to the Run section
- Top navigation menu for switching between and scrolling to sections, with section indication

---

## [0.9.1](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.9.1) - 2025-05-28

### Fixed
- Donut charts not rendering correctly in Firefox

---

## [0.9.0](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.9.0) - 2025-05-27

### Added
- New donut graphs: Last Run Status and Total Run Status in the Run section; All Folder Statistics and Last Run Failed Folders (with drill-down) in the Suite section
- Most Failed Keywords graph in the Keyword section
- Fullscreen of Top 10 graphs now shows Top 50
- Tooltip icons on every graph describing what the graph shows
- Settings panel: theme (light/dark), toggle graph legends, run labels, aliases, and milliseconds display — deprecates the `--aliases` and `--excludemilliseconds` CLI options
- Dashboard HTML now encoded as base64 + gzip (~80% size reduction compared to previous versions)
- Graph animations

### Fixed
- Log file opening for the new graphs
- Scrolling and aliases in the Most Failed graphs

### Changed
- Major UI styling and theme makeover
- Label length capped at 40 characters
- Customize View renamed to Settings
- Acceptance tests now run with pabot

---

## [0.8.6](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.8.6) - 2025-05-14

### Added
- Top 10 Recent Most Failed Tests graph
- Use Suite Paths toggle in the Suite and Test filter sections

### Fixed
- Reset Filters button now also resets the Run Amount to its initial value

### Changed
- "Show Only Test" switch removed — this behavior is now always enabled by default
- Timeline graph performance greatly improved (tested with 30,000+ tests across 200+ runs)

> **Note:** Customize view configuration will be reset when upgrading from a version before 0.8.6, because a new graph was added to the stored layout.

---

## [0.8.5](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.8.5) - 2025-05-13

### Added
- Log file deep linking — clicking a suite or test in any graph opens `log.html` at the correct suite/test location (requires re-adding outputs to populate the new ID columns)
- Clicking suite/test labels (including aliases) opens the corresponding log file
- Suite statistics graph tooltips now show the suite name
- Timeline graphs now always show all x-axis labels

### Fixed
- Log file opening now works correctly for server deployments, file hosting servers, and direct `file:///` usage

---

## [0.8.4](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.8.4) - 2025-05-13

### Added
- Suite and test `id` columns in the database (used for log deep linking in 0.8.5)

### Fixed
- Improvements for opening log files from the dashboard

---

## [0.8.3](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.8.3) - 2025-05-08

### Fixed
- Log file paths when the dashboard is hosted on a file server

---

## [0.8.2](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.8.2) - 2025-05-08

### Fixed
- Relative log paths on file servers and better handling of backslashes in Windows paths
- Small bugs found while improving CLI logging

### Changed
- Improved CLI logging output

---

## [0.8.1](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.8.1) - 2025-05-07

### Added
- `--uselogs true` flag (replaces `--userlogfolder`) — output path saved in the database and used to automatically locate `log.html`
- Server: `add-log` endpoint to upload log files
- Server: `remove-log` endpoint to delete log files

---

## [0.8.0](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.8.0) - 2025-05-05

### Added
- `-u` / `--userlogfolder` argument — links Robot Framework `log.html` files from within the dashboard
- Log linking works in server mode, file hosting mode, and direct file usage
- Log file naming convention: based on the run alias, replacing `output` with `log` and using `.html` extension

### Changed
- Improved localStorage handling, also on the server
- Updated Robot Framework compatibility details

---

## [0.7.1](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.7.1) - 2025-05-01

### Added
- Sticky top navigation menu — always visible while scrolling
- Loading spinner shown while graphs are rendering
- Selected graph type saved to localStorage
- Run amount filter at the top of the page (default: 20 runs; configurable with `-q` / `--quantity`)
- Run count indicator in each section showing how many runs are currently displayed

### Fixed
- Sections that were hidden in the customized view were sometimes still shown

---

## [0.7.0](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.7.0) - 2025-04-27

### Added
- Dashboard sections can now be rearranged (drag-and-drop) in addition to being hidden or shown; graphs stay grouped when moved
- Top 10 Recent Most Flaky Tests graph — ranks by most recent failure; supports the ignore-skips toggle
- Improved version link in the dashboard: now links to documentation and the GitHub issue tracker

### Fixed
- First load with an empty localStorage
- Ignore-skips event listeners; enabled graphs are highlighted better in the customize view

### Changed
- Server admin config can set customization defaults for all users
- Server types coerced to strings to prevent `None` type issues

---

## [0.6.8](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.6.8) - 2025-04-25

### Added
- `--messageconfig` / `-m` argument — path to a text file with message templates using `${variable}` placeholders to group similar failure messages in the Top 10 Fail Messages graph
- GitHub link on the server admin page

### Changed
- When a section is hidden, its graphs are disabled for performance
- Listener example updated for pabot usage; README gained a working listener example

---

## [0.6.7](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.6.7) - 2025-04-04

### Changed
- Reworked the admin localStorage implementation for customization defaults
- Code cleanup and performance improvements

### Fixed
- Small bug in the customization view

---

## [0.6.6](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.6.6) - 2025-04-02

### Added
- Admin can pre-set customization defaults in server usage
- Dashboard version displayed in the top-right corner of the HTML

### Changed
- Run tag filter now supports AND / OR logic toggle (previously AND only)

---

## [0.6.5](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.6.5) - 2025-04-02

### Added
- Dashboard customization — show/hide individual sections and graphs; configuration saved to localStorage and applied on every load

### Changed
- Acceptance tests run headless

---

## [0.6.4](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.6.4) - 2025-03-29

### Added
- Multiple run tag filtering — filter by more than one tag simultaneously (AND logic)

---

## [0.6.3](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.6.3) - 2025-03-28

### Added
- Robot Framework listener example (`example/listener/`) with `robot.toml` — uploads results to the server automatically after a run
- `--removerun` / `-r` extended: delete runs by index, `run_start` timestamp, alias, or tag
- Server: `/get-outputs` now returns aliases and tags for each run
- Server: `/add-outputs` now supports setting an alias
- Server: `/remove-outputs` now has the same selection capabilities as the CLI

### Changed
- Legend removed from the Most Flaky Tests bar graph

---

## [0.6.2](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.6.2) - 2025-03-18

### Added
- "Ignore Skips" checkbox in the Most Flaky Test graph — excludes status flips caused by skips from the flakiness count

---

## [0.6.1](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.6.1) - 2025-03-18

### Fixed
- Python 3.9.x compatibility issues (e.g., `str | None` type union syntax)

---

## [0.6.0](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.6.0) - 2025-03-16

### Added
- Server mode: `robotdashboard --server default` or `robotdashboard --server yourhost:yourport`
  - GET / POST / DELETE endpoints for managing outputs in the database
  - FastAPI auto-generated documentation with examples
  - Admin page for manual interaction
  - Dashboard served at a URL and auto-updated after every upload
- Top 10 Most Flaky Tests graph — tests with the most pass/fail status flips across runs
- Duration Deviation (BoxPlot) graph — shows test duration distributions to identify outliers
- `--aliases true` / `-a true` — use output-filename-derived aliases instead of `run_start` timestamps across all graphs
- Server interaction examples and an sqlite3 custom database example

### Fixed
- Filtering of suites with similar names
- Encoding issue when processing outputs

### Changed
- Default server port lowered
- Default test graphs changed

---

## [0.5.0](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.5.0) - 2025-03-08

### Added
- Custom database class support via `--databaseclass ./path/to/db.py` — implement `AbstractDatabaseProcessor` to use any backend
- MySQL example implementation added to the GitHub repository

---

## [0.4.6](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.4.6) - 2025-03-07

### Added
- "All" option in the suite selection dropdowns (Suite section and Tests section)

### Changed
- README and PyPI description updated with the newest features

---

## [0.4.5](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.4.5) - 2025-02-19

### Added
- `--excludemilliseconds` / `-e` — hide milliseconds in duration graphs
- `--dashboardtitle` / `-t` — custom title for the generated dashboard
- Example dashboard, database and screenshot linked from the README

### Changed
- Acceptance tests made portable across machines; filter tests added

---

## [0.4.4](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.4.4) - 2025-02-09

### Added
- Robot Framework acceptance test suite (CLI, database and dashboard tests) and batch scripts to run it

No user-facing changes.

---

## [0.4.3](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.4.3) - 2025-02-01

### Added
- Tag-based filter in the Test section

> **Note:** The tests table is extended with a `tags` column. Databases from v0.4.2 and earlier are automatically migrated on first run.

---

## [0.4.2](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.4.2) - 2025-02-01

### Added
- ASCII art banner in the CLI output

### Fixed
- Pathing issues on macOS
- Python 3.8 compatibility issues

---

## [0.4.1](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.4.1) - 2024-11-15

### Fixed
- Output paths with run tags (`path:tag1:tag2`) are now parsed with a regex, fixing paths that contain colons

---

## [0.4.0](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.4.0) - 2024-11-14

### Added
- `--outputfolderpath` / `-f` — recursively process all `output.xml` files in a folder

---

## [0.3.8](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.3.8) - 2024-11-02

### Changed
- Test status graph capped at 30 bars for performance

---

## [0.3.7](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.3.7) - 2024-11-02

### Changed
- Axis label rotation limited with min/max values
- Graph animations disabled for performance

---

## [0.3.6](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.3.6) - 2024-11-02

### Fixed
- Test message data
- Graph sizing

### Changed
- Simplified test status graph implementation; code cleanup

---

## [0.3.5](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.3.5) - 2024-11-01

### Changed
- Performance improvement for the test status graph

---

## [0.3.4](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.3.4) - 2024-11-01

### Added
- Vertical test status graph with vertical scroll
- Fullscreen improvements

---

## [0.3.3](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.3.3) - 2024-10-31

### Changed
- Test messages truncated to 40 characters on the x and y axes

---

## [0.3.2](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.3.2) - 2024-10-30

### Added
- Fullscreen option for graphs

---

## [0.3.1](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.3.1) - 2024-10-30

### Added
- Support for older Robot Framework versions (6.0 and up)

---

## [0.3.0](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.3.0) - 2024-10-30

### Added
- Test message graph

---

## [0.2.6](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.2.6) - 2024-10-30

### Added
- Collapsible tables
- Test messages stored in the database

### Fixed
- Suite filtering
- README paths

---

## [0.2.5](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.2.5) - 2024-10-29

### Changed
- README links to the dedicated `#robotframework-dashboard` Slack channel

---

## [0.2.4](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.2.4) - 2024-10-29

### Changed
- Durations rounded to 3 decimals

---

## [0.2.3](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.2.3) - 2024-10-28

### Fixed
- Active state of the bar view button

---

## [0.2.2](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.2.2) - 2024-10-28

### Fixed
- Test status labels

---

## [0.2.1](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.2.1) - 2024-10-28

### Added
- Timeline graphs for most failed tests and suites

---

## [0.2.0](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.2.0) - 2024-10-25

### Added
- Most failed tests and most failed suites graphs
- Collapsible sections

---

## [0.1.5](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.1.5) - 2024-10-22

### Fixed
- Data fixes for the test graphs

---

## [0.1.4](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.1.4) - 2024-10-22

### Fixed
- Test filtering based on suites

### Changed
- Performance improvements

---

## [0.1.3](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.1.3) - 2024-10-21

### Added
- DataTables for the tables section
- Database summary
- Improved buttons

---

## [0.1.2](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.1.2) - 2024-10-21

### Changed
- Large JavaScript refactor and code improvements
- Release scripts added

---

## [0.1.1](https://github.com/MarketSquare/robotframework-dashboard/releases/tag/v0.1.1) - 2024-10-21

First release published to PyPI.

### Added
- `robotdashboard` CLI: `-o` / `--outputpath`, `-d` / `--databasepath`, `-n` / `--namedashboard`, `-r` / `--removeruns`, `-l` / `--listruns`, `-g` / `--generatedashboard`
- `output.xml` processing into an SQLite database (runs, suites, tests, keywords)
- Single self-contained HTML dashboard with Run, Suite, Test and Keyword sections: status and duration graphs, tests over time, timeline chart
- Run tag and date filters
- Bootstrap styling
