---
outline: deep
---

# Advanced CLI & Examples

Explore advanced CLI features such as combined options, tagging strategies, linking log.html files, customizing dashboard behavior, and grouping error messages. This section provides practical examples and real-world usage patterns.

## Combining Multiple Options in a Single Command

Often you want to perform several actions at once: process new XMLs, remove old runs, use log linking, and use a different database file.

Example of a combined workflow:

```bash
robotdashboard -o output1.xml:tag1 -o output2.xml:tag2 \
               -r index=0:2 -u true -n robot_dashboard.html \
               -t "Cool Robot Dashboard" -d ./data/robot_results.db
```

This command:

- Imports two XML files, each with its own tags  
- Removes the oldest 3 (first 3 added, so index 0, 1, 2) runs  
- Uses the log linking feature enable log opening through graphs
- Uses a custom report name and title
- Uses a custom database path  

Useful when integrating into automation pipelines.

## Advanced Tagging Strategies

Tags can be used to group and categorize runs. These strategies help organize large test repositories or CI environments.
Within the filters it is possible to use AND or OR logic and select these **run tags**.

### Tag multiple XML files differently

```bash
robotdashboard -o output1.xml:chrome \
               -o output2.xml:firefox:nightly \
               -o output3.xml:edge:smoke
```

### Tag entire folder of outputs

```bash
robotdashboard -f ./results:nightly:linux
```

### Project tagging

It is possible to create custom views in the Overview tab. By default runs in this tab are grouped by project name.
However if you want to combine differently and create custom project tags you can do that by prefixing your tag with **project_**.
```bash
robotdashboard -o output.xml:project_custom_name
robotdashboard -f ./results:project_1
```

When using `project_` tags:
- Each unique `project_` tag creates a **separate project section** on the Overview page
- The Overview will group and display runs under the tag name instead of the run name
- You can toggle between project-by-name and project-by-tag views in [Settings - Overview Tab](/settings#overview-settings-overview-tab)
- The `project_` prefix text can be shown or hidden using the **Prefixes** toggle in Settings
- Multiple `project_` tags on different outputs allow comparing different projects side by side on the Overview page

## Custom Filters

Custom filters let you attach arbitrary key=value metadata to runs and filter on them in the Dashboard's **Filters** modal. Each unique key becomes its own filter dropdown, independent of Run Tags.

```bash
robotdashboard -o output.xml --customfilters "Environment=staging:ComponentA=2.0"
robotdashboard -f ./results --customfilters "ProductVersion=1.1:Region=EU"
```

- The argument takes a **colon-separated** list of `key=value` pairs.
- Each run can carry a different set of values.
- In the Dashboard, each key produces a dropdown with checkboxes for all unique values observed across runs, plus **All** (default) and **None** (runs with no value for that key).
- A **Mode** dropdown per dimension lets you switch between **OR** (default), **AND**, and **NOT** logic.
- Custom filter dropdowns are hidden when no runs in the database have custom filter data.

> When using the [Listener](/listener-integration) or [Server Admin](/dashboard-server#adding-outputs) to push results, pass the same `key=value:key=value` string via the `customfilters` listener argument or the Custom Filters field in the admin page.

## Aliases for Clean Dashboard Identification

Aliases help replace long timestamps with clean, readable names. They also significantly improve clarity in comparison views and general dashboard readability.

### How aliases work

- By default, the dashboard identifies runs using their `run_start` timestamp.
- The **Run Label Display** setting in **Dashboard Settings** controls which label is shown across all graphs, tooltips, axes, and comparison selects. Three options are available:
  - **Run Start** (default) — raw `run_start` timestamp
  - **Alias** — label derived from the output filename (described below)
  - **Run Name** — the Robot Framework suite name from the output file; duplicate names are automatically numbered (e.g. *Tests*, *Tests 2*, *Tests 3*)
- Aliases are generated **during processing** when output files are added to the database.
- The alias is derived from the output filename by removing only:
  - the prefix `output_`
  - the suffix `.xml`
- If no meaningful alias can be generated (e.g., all files are simply `output.xml`), the dashboard will generate fallback aliases such as **Alias 1**, **Alias 2**, etc.

### Important details

- Only the exact strings `output_` and `.xml` are removed.  
- Variations such as `output.xml`, `output-file.xml`, `output-123.xml`, etc. **will keep their prefix in their alias** (`output` or `output-`).

### Apply alias to a single output

- The example below will result in **my_alias1** and **my_alias2**

```bash
robotdashboard -o output_my_alias1.xml
robotdashboard -o output_my_alias2.xml
```

### Apply alias when importing a folder

- The example below will search **all subfolders** of `nightly_runs` and process every file matching `*output*.xml`.
- Aliases are generated from each filename using:
  `{filename}.replace("output_", "").replace(".xml", "")`

```bash
robotdashboard -f ./nightly_runs    
```

## Log Linking

The `--uselogs` (`-u`) flag enables interactive log navigation directly from dashboard graphs. When enabled, clicking on a graph element opens the corresponding `log.html` file.

```bash
robotdashboard -u true
```

For the full guide covering file naming conventions, local vs. server usage, and remote log uploads, see the dedicated [Log Linking](/log-linking.md) page.

## Message Config Details

Message configuration allows grouping similar test error messages.
It is especially useful for grouping recurring errors with changing error messages.

- By default, each message is grouped **only when it is an exact match**.
- Using placeholders enables grouping messages that follow the same pattern, even when certain values differ.
- Placeholder values are not visible in the dashboard graphs.
- Messages are compared as stored, up to [`--messagelength`](/basic-command-line-interface-cli#message-length) characters (default 1000). Messages that only differ after that length are grouped; use a placeholder such as `${details}` at the end of a line to group messages that only share their start.

There are two formats: a `.txt` file with one template per line, and a `.json` file with labelled rules. The file extension decides which one is read.

### Templates (.txt)

Every line is a message template. `${name}` placeholders and `*` match any text, the rest of the line has to match literally, and the template has to match the whole message. The template is also the name of the group in the graphs.

Example `message_config.txt` contents:

```bash
Expected ${x} but received: ${y}
The test Normal Test ${number} has failed for some strange reason
This test failed on date: ${date}
```

### Labelled rules with regexes (.json)

A `.json` file groups messages under a label of your own. Use it to sort failures by cause, for example to separate infrastructure problems from real failures. It holds a list of rules:

- `label`: the name of the group in the graphs. Several rules can use the same label, their messages end up in one group.
- `message`: a template like a `.txt` line, matched against the whole message.
- `regex`: a regular expression (JavaScript syntax), searched for **anywhere** in the message. Use `^` and `$` to match the whole message.

Every rule needs a `label` and a `message` and/or a `regex`; with both, both have to match. A message goes to the label of the **first** rule it matches. Messages that match no rule keep their own text, as without a config. Clicking a group in the Test Messages graph still lists the tests behind it, and the timeline tooltip shows the real message.

Example `message_config.json` contents:

```json
[
    {"label": "Infrastructure down", "regex": "502 Bad Gateway|503 Service Unavailable|unreachable|ERR_CONNECTION_RESET"},
    {"label": "Server error (500)", "message": "Expected status ${expected} but got 500 (request-id ${id})"},
    {"label": "Element not visible", "regex": "^Element '.*' not visible after \\d+ms$"},
    {"label": "Element not interactable", "regex": "is (not clickable|not editable|covered by another element)$"},
    {"label": "Wait timeout", "message": "Timeout ${ms}ms exceeded waiting for '${selector}' to be visible"}
]
```

- A backslash in a regex is written twice in JSON: `\\d+` is the regex `\d+`.
- A file that is not valid (no list, a rule without `label`, an unknown key, ...) stops the CLI with an error that names the rule and the problem.
- A rule with an invalid regex is skipped; the dashboard shows a warning with the label of that rule.

### Use message config

```bash
robotdashboard -m message_config.txt
robotdashboard -m message_config.json
```

## Using a Custom Dashboard Config (JSON)

When you open the dashboard, a `settings` entry is automatically created in **localStorage**.  
This object stores various user preferences, including:

- Theme (dark or light)
- Default Graph View (e.g., timeline or bar)
- Last Opened Tab (e.g., Overview or Dashboard)
- Last Saved Toggle Settings (e.g., suite paths, project tags)
- Graph Settings (e.g., animations, legends, axis titles)
- Customized Layout Configuration (e.g., size and position of graphs and sections)

You can export this configuration from:  
**Settings -> JSON -> Copy settings JSON**

After saving it as a file such as `dashboard_config.json`, you can supply it to the dashboard using the `--jsonconfig` flag.

### Settings Logic

1. If `--forcejsonconfig` is set and a `json_config` was provided, use that (merged with defaults).
2. If a `settings` item exists in localStorage, use it (merged with defaults). If it fails to parse, fall back to defaults and show an alert.
3. If not forcing and a `json_config` is provided, use it (merged with defaults).
4. Otherwise, keep the built-in defaults.

This order lets you pin a forced config, otherwise prefer what’s already stored, and finally fall back to defaults.

### Load a custom config on first dashboard load
```bash
robotdashboard -j ./configs/dashboard_config.json --forcejsonconfig
```
This ensures a consistent dashboard experience for all users.
```bash
robotdashboard -j ./configs/dashboard_config.json
```
With above command, the config is only applied on first load if no localStorage exists yet.

## Offline Dependencies

To accommodate environments with no internet access or very strict firewall rules, the dashboard can be generated using prepackaged JavaScript and CSS resources. When enabled, the `--offlinedependencies` option embeds these files directly into the generated `dashboard.html` instead of referencing external CDNs. The size of the dashboard.html will increase by about 1 MB when using this option.

The following dependencies are bundled with the package and will be used offline automatically:

| Name | Type | CDN URL | Used For |
|------|------|---------|----------|
| **chartjs** | JS | https://cdn.jsdelivr.net/npm/chart.js@4.5.0/dist/chart.umd.min.js | Core charting library |
| **datalabels** | JS | https://cdn.jsdelivr.net/npm/chartjs-plugin-datalabels@2.2.0 | Chart.js plugin for data labels |
| **adapter_date_fns** | JS | https://cdn.jsdelivr.net/npm/chartjs-adapter-date-fns@3.0.0/dist/chartjs-adapter-date-fns.bundle.min.js | Date handling adapter for time-based charts |
| **date_fns_locale_fr** | JS | https://cdn.jsdelivr.net/npm/date-fns@4.1.0/locale/fr/cdn.min.js | French month and day names on time axes |
| **date_fns_locale_de** | JS | https://cdn.jsdelivr.net/npm/date-fns@4.1.0/locale/de/cdn.min.js | German month and day names on time axes |
| **date_fns_locale_nl** | JS | https://cdn.jsdelivr.net/npm/date-fns@4.1.0/locale/nl/cdn.min.js | Dutch month and day names on time axes |
| **boxplot** | JS | https://cdn.jsdelivr.net/npm/@sgratzl/chartjs-chart-boxplot@4.4.5/build/index.umd.min.js | Boxplot chart support |
| **matrix** | JS | https://cdn.jsdelivr.net/npm/chartjs-chart-matrix@3.1.0/dist/chartjs-chart-matrix.min.js | Matrix/heatmap charts |
| **gridstack_css** | CSS | https://cdn.jsdelivr.net/npm/gridstack@13.3.0/dist/gridstack.min.css | Layout grid styling |
| **gridstack_js** | JS | https://cdn.jsdelivr.net/npm/gridstack@13.3.0/dist/gridstack-all.min.js | Grid-based dashboard layout engine |
| **bootstrap_css** | CSS | https://cdnjs.cloudflare.com/ajax/libs/twitter-bootstrap/5.3.8/css/bootstrap.min.css | General UI styling |
| **datatables_css** | CSS | https://cdn.datatables.net/v/bs5/dt-3.0.4/datatables.min.css | Table component styling |
| **bootstrap_js** | JS | https://cdnjs.cloudflare.com/ajax/libs/twitter-bootstrap/5.3.8/js/bootstrap.bundle.min.js | Bootstrap interactive components |
| **datatables_js** | JS | https://cdn.datatables.net/v/bs5/dt-3.0.4/datatables.min.js | DataTables functionality |

### Behaviour

- When **not** using `--offlinedependencies`, the dashboard loads JS/CSS from the CDN URLs above and network access is required.
- When `--offlinedependencies` **is** enabled, the generator embeds the full content of each dependency directly into the HTML, ensuring zero external network requests.

For basic CLI documentation see [Basic Command Line Interface (CLI)](/basic-command-line-interface-cli.md) and for more advanced usage, the [Dashboard Server](/dashboard-server.md) and [Custom Database Class](/custom-database-class.md) pages
