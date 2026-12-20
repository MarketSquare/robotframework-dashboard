---
outline: deep
---

# Settings

RobotFramework Dashboard includes a fully customizable configuration system that controls how the dashboard looks and behaves.  

## General

The settings modal is divided into **seven tabs**:

1. **Appearance** – chart visual appearance (legends, axes, animations, bar style)
2. **Labels & Time** – run label format and timestamp display
3. **Defaults** – default dashboard behavior and initial selections
4. **Keywords** – which keyword libraries appear in keyword graphs
5. **Overview** – controls for the Overview page layout and toggles
6. **Theme** – custom color overrides for light and dark mode, plus custom title and logo branding
7. **JSON** – direct editing of the full JSON config for advanced users

## Theme Toggle

The dashboard can be displayed in **light mode** or **dark mode**.  
This setting is applied globally across all dashboard pages and graphs.
This can be set through the sun/moon icon in the menu bar.

## Appearance Settings (Appearance Tab)

The **Appearance** tab controls the visual style of charts across the dashboard.

### Details

| Setting | Description |
|--------|-------------|
| **Display Legends** | Show or hide graph legends. Useful to disable this when graphs contain many series. |
| **Display Axis Titles** | Shows axis labels (e.g., *Run Time*, *Pass/Fail Count*). Disable for a cleaner look. |
| **Display Drawing Animations** | Enables animated graph rendering. |
| **Animation Duration (Milliseconds)** | Length of animation, e.g. `1500` ms. |
| **Language** | The language of the dashboard, see [Language](#language). |
| **Bar Graph Edge Rounding (Pixels)** | Controls rounding of bar edges (e.g., `0` = square, `8` = softer). |

### Language

The dashboard is available in English, French (Français), German (Deutsch) and Dutch (Nederlands).

- **Default (…)** follows the language the dashboard was generated with (`--language`, see [Basic CLI](/basic-command-line-interface-cli#set-the-default-language)), English when none was given.
- Picking a language saves it in the browser; the page reloads when the settings close.
- A link can open the dashboard in a language without changing the saved choice: add `?language=fr` to the url. Region codes use their base language (`?language=nl-BE` -> Dutch).
- The language can also be set for everyone with `"language": "de"` in a [JSON config](#json-settings-json-tab).
- Menus, settings, tables, and the dates and numbers on graph axes follow the language. Test data (suite, test and keyword names, messages) is never translated.
- A text that is not translated yet is shown in English.
- A language that is not available (from the url, the JSON config or the browser storage) shows the dashboard in English with a message that links to a request for it.
- In [server mode](/dashboard-server) the admin page uses the language picked in the dashboard as well.

### Saving Settings

- Press **Close** or click outside the modal -> **settings are saved automatically**

## Labels & Time Settings (Labels & Time Tab)

The **Labels & Time** tab controls how runs are labelled across the dashboard and how timestamps are displayed.

### Details

| Setting | Description |
|--------|-------------|
| **Display Run Start/Alias Labels On Axes** | Enables labels directly on graph axes. Disable for a cleaner look. |
| **Run Label Display** | Controls which label is used to identify runs across graphs, tooltips, axes, and comparison selects. Three options are available: **Run Start** (default) — uses the raw `run_start` timestamp; **Alias** — uses the alias derived from the output filename (see [Aliases](/advanced-cli-examples#aliases-for-clean-dashboard-identification)); **Run Name** — uses the Robot Framework suite name recorded in the output file. When multiple runs share the same name, a numeric suffix is appended automatically (e.g. *Tests*, *Tests 2*, *Tests 3*). |
| **Display Milliseconds Run Start Labels** | Adds millisecond precision to run_start timestamps. |
| **Display Timezone Offsets** | Show or hide the timezone offset suffix (e.g. `+02:00`) appended to `run_start` timestamps in graphs and tables. Only has a visible effect on runs that have a stored timezone offset. Runs without an offset are unchanged. |
| **Convert Timestamps to Local Timezone** | Converts stored `run_start` timestamps from their recorded timezone to the **viewer's browser timezone**. Only applies to runs that have a stored timezone offset — runs without an offset are left unchanged. Useful when runs were recorded in a different timezone than the person viewing the dashboard. |

### Saving Settings

- Press **Close** or click outside the modal -> **settings are saved automatically**

## Defaults Settings (Defaults Tab)

The **Defaults** tab controls initial dashboard behavior and default graph selections.

### Details

| Setting | Description |
|--------|-------------|
| **Unified Dashboard Sections** | Show all dashboard sections in a single unified view (instead of separate run/suite/test/keyword sections). |
| **Test Notes** | Off by default. Turns on your own [notes](notes.md) on test results: the Notes button in the menu bar, the right-click menu on test graphs, the Test Notes widget and the note column of the Test table. |
| **Suite Statistics – Default suite selection (dropdown)** | Selects which suite(s) are shown by default in the Suite Statistics tab. Options: `All Suites Separate`, `All Suites Combined`, or any individual suite. If the selected suite is removed from the data, the first available suite is used automatically. |
| **Test Statistics – Default suite selection (dropdown)** | Selects which suite is shown by default in the Test Statistics tab. Options: `All` or any individual suite. If the selected suite is removed from the data, the first available suite is used automatically. |
| **Display Run Counts in Filter Options** | Show behind every filter option how many runs it matches with the other filters applied. See [Filtering](filtering.md#run-counts-and-unavailable-options). |
| **Grey Out Filter Options Without Runs** | Dim the filter options that match no runs with the other filters applied. They stay visible and selectable. |

### Saving Settings

- Press **Close** or click outside the modal -> **settings are saved automatically**

## Keyword Settings (Keywords Tab)

The **Keywords** tab controls which libraries appear inside the Keyword Graphs.  
This allows you to include or exclude specific libraries based on your dashboard needs.

### Details

- A list of discovered libraries is shown  
- Each library has an **enable/disable toggle**  
- Disabled libraries will **not** appear in the keyword section  
- Enabled libraries remain fully visible and included in statistics  

### Saving Keyword Settings

- Closing the modal **automatically saves** your keyword selections  
- No need to press additional buttons in this tab

## Overview Settings (Overview Tab)

The **Overview** tab controls which sections are visible on the Overview page and how projects are grouped and color-coded. These toggles let you tailor the Overview layout to your needs.

### Details

| Setting | Default | Description |
|---------|---------|-------------|
| **Latest Runs** | On | Show the Latest Runs bar displaying the most recent run per project with color-coded durations. |
| **Total Stats** | On | Show the Total Stats bar with aggregate pass/fail/skip counts and average pass rates across all runs per project. |
| **Projects by Name** | On | Group and display projects by their run name on the Overview. |
| **Projects by Tag** | Off | Group and display projects by custom `project_` tags. See [Project Tagging](/advanced-cli-examples#project-tagging). |
| **Display Prefixes** | On | Show the `project_` prefix text on tag-based project names. |
| **Duration comparison percentage** | 20% | Threshold for color-coding run durations on all project bars: green if a run is at least X% faster than average, red if X% slower. |
| **Sort Filters** | On | Show the sort filter controls on the Overview. |

### Saving Overview Settings

- Closing the modal **automatically saves** your overview selections  
- No need to press additional buttons in this tab

## Filter Settings (Filters Tab)

The **Filters** tab hides [custom filter](/filtering#global-filters) attributes per page. By default every custom filter attribute found in the run data is shown everywhere: it gets a dropdown in the Filters dialog on all pages, and its `key: value` is printed on every Overview run card that has one. With many attributes that quickly becomes noisy, so each page has its own list of attributes to leave out.

### Details

| Setting | Default | Description |
|---------|---------|-------------|
| **Hide Custom Filters on Overview** | None | Attributes to hide on the Overview page. |
| **Hide Custom Filters on Dashboard** | None | Attributes to hide on the Dashboard page. |
| **Hide Custom Filters on Compare** | None | Attributes to hide on the Compare page. |
| **Hide Custom Filters on Tables** | None | Attributes to hide on the Tables page. |

Each dropdown only lists the attributes found in the run data, so the lists are empty when no run was processed with `--customfilters`.

Hiding an attribute on a page means:

- its dropdown is left out of the Filters dialog while that page is active
- its selection is **not applied** on that page, so the runs are filtered as if the attribute were not set, and it is left out of the [run counts](/filtering#run-counts-and-unavailable-options) of the other filters
- on the Overview it is also left off the run cards

The selection you made in the dropdown is kept, so the attribute filters again as soon as you switch to a page where it is still shown.

### Saving Filter Settings

- Closing the modal **automatically saves** your filter selections  
- No need to press additional buttons in this tab

## Theme Settings (Theme Tab)

The **Theme** tab allows you to override the default colors used by the dashboard in both light and dark modes, and to set custom branding (title and logo) for the menu bar. Each mode has independent color customization.

### Color Details

| Color | Description |
|-------|-------------|
| **Background** | The main page background color. |
| **Card** | The background color for graph cards and content panels. |
| **Highlight** | The accent color used for hover states and interactive elements. |
| **Text** | The primary text color across the dashboard. |

### Branding Details

| Setting | Description |
|---------|-------------|
| **Custom Title** | A text label shown in the navigation bar next to the logo. Type any text to set it; leave blank to hide it. If `-t` / `--dashboardtitle` was set when generating the dashboard, that value takes **priority** and cannot be overridden from the UI. |
| **Custom Logo** | Upload a PNG image to replace the default Robot Framework logo in the navigation bar. Images of any size or aspect ratio are accepted — the image is automatically scaled and padded to a square so it fits neatly in the logo slot. The logo is also applied as the browser tab **favicon** (at 48 × 48 px). Click **Reset** to restore the default. |

### Usage

- Select **Light** or **Dark** mode to edit the colors for that theme  
- Use the color pickers to set custom values  
- Each color has a **Reset** button to restore its default value  
- Type into the **Custom Title** field to display a branded label in the menu bar  
- Upload a PNG via **Custom Logo** to replace the Robot Framework logo; click **Reset** to restore the default  
- Changes apply immediately — no need to close the modal  

### Saving Theme Settings

- Closing the modal **automatically saves** your theme selections  
- Theme colors and branding are stored in localStorage alongside other settings  
- Export via the JSON tab to share custom themes with your team

## Graph-Level Switches

In addition to the settings modal, individual graphs have their own toggle switches and dropdown filters (e.g. *Ignore Skips*, *Only Last Run*, *Only Failed Tests*, *Status*, *Only Changes*, *Hour*). These graph-level switches are **automatically saved to localStorage** and restored when the dashboard is reopened — your per-graph preferences are remembered across browser sessions.

See [Graphs & Tables – Graph Switch Persistence](/graphs-tables#graph-switch-persistence) for the full list of persisted switches and their defaults. All graph switches are stored under the `switch` key in the settings JSON.

## JSON Settings (JSON Tab)

For advanced use cases, you can directly edit the internal settings JSON.  
This allows complete control over:

- Section ordering  
- Graph ordering  
- Graph sizes  
- Switch toggles (including graph-level switches like *Ignore Skips*, *Only Last Run*, etc.)  
- Display toggles  
- Keyword configuration  
- Animation settings  
- Theme and visual preferences  

> **Tip:** See [Advanced CLI](/advanced-cli-examples.html#using-a-custom-dashboard-config-json) for sharing a default config with team members!

### Details

- The “Current Settings JSON” textfield shows the current configuration  
- You may edit it directly to modify any setting  
- Available options:
  - **Copy Settings JSON** — copies the settings JSON to clipboard
  - **Apply Settings JSON** — applies the content of the JSON box  
  - **Reset Settings JSON** — resets the JSON to default values
- Pressing **Close** will *not* apply changes in this tab
