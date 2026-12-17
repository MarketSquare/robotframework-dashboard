---
outline: deep
---

# Graphs & Tables

Discover the graphs and tables included in the Dashboard. This page explains how each visualization works, the data it represents, and the filtering or interaction options available.

## Overview Tab

The Overview tab provides a high-level summary of all test runs across projects. It consists of special sections and a statistics graph. The visibility of each element can be controlled via [Settings - Overview Tab](/settings#overview-settings-overview-tab).

### Sections

| Section | Description |
|---------|-------------|
| **Latest Runs** | Displays the most recent run for each project as a card. Each card shows pass/fail/skip counts, duration (color-coded to indicate performance relative to previous runs) and how long ago the run was executed (hover it to see the exact run timestamp). Clicking a project card filters the Overview to that project. |
| **Total Stats** | Shows aggregate statistics across all runs grouped by project: total passed, failed, skipped runs, average duration, and average pass rate. |

### Graphs

| Graph Name          | Views       | Views Description                                                                                                | Notes |
| ------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------- | ----- |
| Run Donut           | Percentages | Displays the distribution of passed, failed, skipped tests per run.                                              | -     |

### Display Toggles

The Overview page supports several display toggles (configured in [Settings - Overview Tab](/settings#overview-settings-overview-tab)):

| Toggle | Description |
|--------|-------------|
| **Projects by Name** | Groups runs by their project name. |
| **Projects by Tag** | Groups runs by `project_` tags instead of name. See [Project Tagging](/advanced-cli-examples#project-tagging). |
| **Prefixes** | Shows or hides the `project_` prefix text on tag-based names. |
| **Duration comparison percentage** | Threshold used to color-code run durations (faster/slower than average). |
| **Sort Filters** | Enables sort controls on the Overview page. |

## Graph Switch Persistence

Many graphs include toggle switches and dropdown filters (e.g. *Ignore Skips*, *Only Last Run*, *Only Failed Tests*, *Status*, *Only Changes*, *Hour*). All of these graph-level switches are **automatically saved to localStorage** and restored when the dashboard is reopened. This means your per-graph preferences are remembered across browser sessions without any manual action.

The persisted graph switches include:

| Switch | Graph(s) | Default |
|--------|----------|--------|
| **Ignore Skips** | Test Most Flaky | Off |
| **Ignore Skips** | Test Recent Most Flaky | Off |
| **Include Skips** | Test Messages | Off |
| **Only Failed Tests** | Suite Folder Donut | Off |
| **Only Last Run** | Suite Most Time-Consuming | Off |
| **Only Last Run** | Test Most Time-Consuming | Off |
| **Only Last Run** | Keyword Most Time-Consuming | Off |
| **Only Last Run** | Keyword Most Used | Off |
| **Only Changes** | Test Statistics | Off |
| **Status** | Test Statistics | All |
| **Only Changes** | Compare Tests | Off |
| **Status** | Compare Tests | All |
| **Status** | Run Heatmap | All |
| **Hour** | Run Heatmap | All |
| **Suite Paths** | Suite Statistics | Off |
| **Suite Paths** | Test Statistics | Off |
| **Suite Paths** | Compare Tests | Off |

These switches are stored alongside the other dashboard settings and can also be viewed or edited via the [JSON Settings tab](/settings#json-settings-json-tab) under the `switch` key.

## Dashboard Tab

### Run Section
| Graph Name     | Views                         | Views Description                                                                                                                                                                                                                                        | Notes |
| -------------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| Run Statistics | Percentages<br>Amount<br>Line | Percentages: Displays the distribution of passed, failed, skipped tests per run.<br>Amount: Displays the actual number of passed, failed, skipped tests per run.<br>Line: Displays the same data over a time axis, useful for spotting failure patterns. | -     |
| Run Donut      | Donut                         | Two donut charts: first for the most recent run, second for totals across all runs.                                                                                                                                                                      | -     |
| Run Duration   | Bar<br>Line                   | Bar: Displays total run durations represented as vertical bars.<br>Line: Displays run durations over a time axis for trend analysis.                                                                                                                     | -     |
| Run Heatmap    | Heatmap<br>Status<br>Hour     | Heatmap: Shows how many tests ran during hours/minutes of weekdays.                                                         | Status: Filters to display only tests with the selected status (persisted).<br>Hour: Zoom in on a specific hour to see activity per minute (persisted).    |
| Run Stats | Stats                              | High-level summary of projects and associated runs, including duration, pass rates, and custom project grouping.                                                                                                                                         | -     |


### Suite Section

| Graph Name                | Views                         | Views Description                                                                                                                                                                                              | Notes                                                                                      |
| ------------------------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Suite Folder Donut        | Donut                         | First donut: top-level folders and number of tests.<br>Second donut: only most recent run, failed tests.<br>Clicking navigates subfolders.                                                                     | Go Up, Only Failed Tests (persisted)                                                                   |
| Suite Statistics          | Percentages<br>Amount<br>Line | Percentages: Displays pass/fail/skip rate of test suites per run.<br>Amount: Displays actual number of passed, failed, skipped suites per run.<br>Line: Displays suite statistics over a time axis for trends. | -                                                                                          |
| Suite Duration            | Bar<br>Line                   | Bar: Shows total suite durations represented as vertical bars.<br>Line: Shows suite durations over a time axis for trend analysis.                                                                             | -                                                                                          |
| Suite Most Failed         | Bar<br>Timeline               | Bar: Ranks suites by number of failures.<br>Timeline: Shows when failures occurred over time.                                                                                                                  | Top 10 default, Top 50 fullscreen                                                          |
| Suite Most Time-Consuming | Bar<br>Timeline               | Bar: Displays suites ranked by how often they were the slowest (most time-consuming) suite in a run.<br>Timeline: Displays the slowest suite for each run on a timeline.                                       | Top 10 default, Top 50 fullscreen; "Only Last Run" option for showing only latest run data (persisted) |

### Test Section

| Graph Name               | Views                    | Views Description                                                                                                                  | Notes                                                                         |
| ------------------------ | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Test Statistics          | Timeline<br>Line | Timeline: Displays statistics of tests in timeline format.<br>Line: Displays test results as a scatter plot with a timestamp-based x-axis and one row per test, colored by status (pass/fail/skip). Useful for spotting patterns across many runs.  | Status: Displays only tests that don't have any status changes and have the selected status (persisted).<br>Only Changes: Displays only tests that changed status at some point (persisted).<br>Reruns (section filter): Mark Reruns (default) / Final Result / First Attempt for tests with a rerun history from merged `--rerunfailed` outputs, see [Reruns](reruns.md) (persisted).<br>Tip: Don't use Status and Only Changes at the same time as it will result in an empty graph.                                        |
| Test Duration            | Bar<br>Line              | Bar: Displays test durations represented as vertical bars.<br>Line: Displays test durations over a time axis.                      | -                                                                             |
| Test Duration Deviation  | Boxplot                  | Shows deviations of test durations from average, highlighting flaky tests.                                                         | -                                                                             |
| Test Messages            | Bar<br>Timeline          | Bar: Displays messages ranked by frequency.<br>Timeline: Displays when messages occurred to reveal spikes.                         | Top 10 default, Top 50 fullscreen, messages of failed tests only unless Include Skips is on (persisted), timeline marks re-executed tests and lists their attempts ([Reruns](reruns.md)), click a message to list the tests behind it ([below](#test-messages-tests-behind-a-message)) |
| Test Most Flaky          | Bar<br>Timeline          | Bar: Tests ranked by frequency of status changes.<br>Timeline: Shows when status changes occurred over runs.                       | Top 10 default, Top 50 fullscreen, Ignore Skips option (persisted), a recovery on rerun counts as a flip ([Reruns](reruns.md)) |
| Test Recent Most Flaky   | Bar<br>Timeline          | Bar: Recent tests ranked by frequency of status changes.<br>Timeline: Shows when recent status changes occurred.                   | Top 10 default, Top 50 fullscreen, Ignore Skips option (persisted), a recovery on rerun counts as a flip ([Reruns](reruns.md)) |
| Test Most Failed         | Bar<br>Timeline          | Bar: Tests ranked by total number of failures.<br>Timeline: Displays when failures occurred across runs.                           | Top 10 default, Top 50 fullscreen                                             |
| Test Recent Most Failed  | Bar<br>Timeline          | Bar: Recent tests ranked by total number of failures.<br>Timeline: Shows when most recent failures occurred.                       | Top 10 default, Top 50 fullscreen                                             |
| Test Most Time-Consuming | Bar<br>Timeline          | Bar: Ranked by how often a test was the slowest in a run.<br>Timeline: Slowest test per run shown on timeline.                     | Top 10 default, Top 50 fullscreen; "Only Last Run" option for latest run only (persisted) |
| Test Notes               | Table                    | Only while [notes](notes.md) are turned on. Lists the failed tests and the tests with a note of the filtered runs, newest first, with their status, message and note. A summary above the table counts the failures, the failures without a note and the notes per category. | Pencil button to add or edit a note; follows the section filters like Test Most Failed |

### Keyword Section

| Graph Name                  | Views                         | Views Description                                                                                                          | Notes                                                                         |
| --------------------------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Keyword Statistics          | Percentages<br>Amount<br>Line | Percentages: Displays pass/fail/skip rate per run.<br>Amount: Shows raw counts.<br>Line: Displays keyword stats over time. | -                                                                             |
| Keyword Times Run           | Bar<br>Line                   | Bar: Number of times each keyword ran per run.<br>Line: Keyword execution counts over a time axis.                         | -                                                                             |
| Keyword Total Duration      | Bar<br>Line                   | Bar: Cumulative time each keyword ran per run.<br>Line: Displays cumulative keyword durations over time.                   | -                                                                             |
| Keyword Average Duration    | Bar<br>Line                   | Bar: Shows average duration per keyword.<br>Line: Displays average duration over a time axis.                              | -                                                                             |
| Keyword Min Duration        | Bar<br>Line                   | Bar: Displays minimum durations per keyword.<br>Line: Minimum durations over a time axis.                                  | -                                                                             |
| Keyword Max Duration        | Bar<br>Line                   | Bar: Displays maximum durations per keyword.<br>Line: Maximum durations over a time axis.                                  | -                                                                             |
| Keyword Most Failed         | Bar<br>Timeline               | Bar: Keywords ranked by total failures.<br>Timeline: Shows when failures occurred across runs.                             | Top 10 default, Top 50 fullscreen                                             |
| Keyword Most Time-Consuming | Bar<br>Timeline               | Bar: Ranked by how often a keyword was the slowest in a run.<br>Timeline: Slowest keyword per run on timeline.             | Top 10 default, Top 50 fullscreen; "Only Last Run" option for latest run only (persisted) |
| Keyword Most Used           | Bar<br>Timeline               | Bar: Ranked by how frequently keywords were used.<br>Timeline: Shows keyword usage trends over time.                       | Top 10 default, Top 50 fullscreen; "Only Last Run" option for latest run only (persisted) |
| Keyword Exceptions          | Bar<br>Timeline               | Bar: Exception messages caught by TRY/EXCEPT blocks, ranked by occurrence count across all runs.<br>Timeline: Shows which runs each exception message occurred in. | Top 10 default, Top 50 fullscreen                                             |


## Compare Tab
| Graph Name             | Views                    | Views Description                                                     | Notes                                  |
| ---------------------- | ------------------------ | ----------------------------------------------------------------------| -------------------------------------- |
| Compare Statistics     | Bar                      | Displays overall statistics of the selected runs.                     | -                                      |
| Compare Suite Duration | Radar                    | Shows suite durations in radar format for multiple runs.              | -                                      |
| Compare Tests          | Timeline                 | Timeline: Displays test statistics over time.                         | Status: Displays only tests that don't have any status changes and have the selected status (persisted).<br>Only Changes: Displays only tests that changed status at some point (persisted).<br>Reruns (section filter): Mark Reruns (default) / Final Result / First Attempt, see [Reruns](reruns.md) (persisted).<br>Tip: Don't use Status and Only Changes at the same time as it will result in an empty graph. |


## Tooltips

Many graphs include enhanced tooltips that display additional information when hovering over data points:

- **Run Statistics & Run Duration**: Tooltips show total run duration and pass/fail/skip status.
- **Suite Statistics & Suite Duration**: Tooltips show suite duration and pass/fail/skip status.
- **Test Statistics (Timeline)**: Tooltips show the run label, test status, duration, failure messages (if any) and the attempt history of re-executed tests (see [Reruns](reruns.md)).
- **Test Statistics (Line)**: Tooltips show the test name, status, run start, duration, failure messages and the attempt history of re-executed tests.
- **Test Duration**: Tooltips show the test status and failure messages.
- **Compare Tests**: Tooltips show the run label, test status, duration, failure messages and the attempt history of re-executed tests.
- **Notes**: With [notes](notes.md) turned on, the test graphs also show the note and category of a test.

These enhanced tooltips make it easier to understand test results without needing to navigate to individual log files. They shorten long messages; a tooltip that does says **Click the test name for the full message**.

## Full test messages

Click a test name on the test axis of **Test Statistics** (Timeline and Line), **Compare Tests**, **Test Most Failed**, **Test Recent Most Failed**, **Test Most Flaky** or **Test Recent Most Flaky** to see the full messages of that test; in the Bar view of the most failed and most flaky graphs a click on a bar does the same. A point of a timeline still opens the log of its run.

A dialog lists every run of the test in the graph that has a message or a rerun history, newest first: the run, its status, the full message and, for a re-executed test, every attempt with its own message (see [Reruns](reruns.md)).

- Messages are shown as plain text, also a message that starts with `*HTML*`.
- With `--uselogs` enabled, clicking a run opens its `log.html` at that test.
- How much of a message is stored is set with [`--messagelength`](/basic-command-line-interface-cli#message-length) (default 1000 characters).

## Test Messages: tests behind a message

Click a message in the **Test Messages** graph to see which tests produced it: a bar in the Bar view, or the message label on the axis in either view (a point of the Timeline view still opens the log of its run). A dialog shows the full message and one row per test with the number of runs it got the message in, most runs first. Messages grouped with a [message config](advanced-cli-examples.md#message-config-details) list the tests of every message in the group.

By default the graph counts the messages of failed tests only. Skips are often intentional or caused by the environment, and their messages would crowd out the failures. Switch on **Include Skips** to count the messages of skipped tests as well. They show in the skipped colour: a bar is split into its failed and skipped tests, and a timeline point is yellow for a skipped test (a run where a failed and a skipped test share the message shows the failure). The dialog then lists the skipped tests behind a message too.

::: info Changed in v2.6.0
Earlier versions always counted the messages of skipped tests.
:::

- The dialog stays open, so the test names can be selected and copied; **Copy All** copies every test name, one per line.
- With `--uselogs` enabled, clicking a test name opens the `log.html` of the latest run in which that test got the message, at that test.
- The full suite path of a test shows when hovering its row.

## Tables Tab
| Table Name | Columns                                                                                                                     | Description                                                                   | Notes |
| ---------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ----- |
| Runs       | run_start, full_name, name, total, passed, failed, skipped, elapsed_s, start_time, tags, run_alias, path, metadata          | Contains run-level data.                                                      | -     |
| Suites     | run_start, full_name, name, total, passed, failed, skipped, elapsed_s, start_time, run_alias, id                            | Contains suite-level data.                                                    | -     |
| Tests      | run_start, full_name, name, passed, failed, skipped, elapsed_s, start_time, message, tags, run_alias, id, attempts, note    | Contains test-level data.                                                     | `attempts` lists the status of every attempt of a re-executed test, see [Reruns](reruns.md). `note` (only while [notes](notes.md) are turned on) shows your note on the test, with a pencil button to add or edit it. |
| Keywords   | run_start, name, passed, failed, skipped, times_run, total_time_s, average_time_s, min_time_s, max_time_s, run_alias, owner | Contains keyword-level data.                                                  | -     |
| Exceptions | run_start, message, amount, run_alias                                                                                      | Contains exception messages caught by TRY/EXCEPT blocks, aggregated per run.  | -     |
