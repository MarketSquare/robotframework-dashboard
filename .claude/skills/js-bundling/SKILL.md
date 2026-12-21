---
name: js-bundling
description: How Python's DependencyProcessor bundles JS/CSS into the single HTML (import graph, topo sort), CDN vs offline libraries, zlib+base64 data. Use when adding a JS/CSS file, upgrading a library, or a module is missing from the HTML.
---

# JavaScript and CSS Bundling

## Overview

There is **no Node.js bundler** (no webpack, Vite, Rollup, or esbuild) for the dashboard. All JS and CSS bundling happens in Python at dashboard generation time inside `robotframework_dashboard/dependencies.py`, executed by `DashboardGenerator` in `robotframework_dashboard/dashboard.py`.

The result is a single `<script>` block and a single `<style>` block inlined into the generated HTML. The browser receives one file with everything inside it.

---

## File Locations

| Source | Directory |
|---|---|
| Dashboard JS modules | `robotframework_dashboard/js/` |
| Dashboard CSS | `robotframework_dashboard/css/` |
| Admin page JS/CSS | `robotframework_dashboard/js/admin_page/` |
| Third-party local copies | `robotframework_dashboard/dependencies/` |
| HTML templates | `robotframework_dashboard/templates/` |

---

## How JS Modules Are Bundled (`DependencyProcessor`)

The class `DependencyProcessor` in `dependencies.py` performs these steps for dashboard JS:

### Step 1 — Collect
All `.js` files under `robotframework_dashboard/js/` are collected recursively, **excluding** the `admin_page/` subdirectory (that has its own separate bundle).

### Step 2 — Parse the Dependency Graph
Each file is scanned for `import ... from '...'` statements. The relative paths in those imports are resolved to build an adjacency list representing which file depends on which other file.

### Step 3 — Topological Sort (DFS)
A depth-first topological sort determines the correct concatenation order so that every module is defined before the files that depend on it. `js/main.js` is the root that everything ultimately imports from.

### Step 4 — Strip Module Syntax
Because the output is a plain `<script>` block (not an ES module), all `import`, `export`, and `export default` statements are stripped with regex. Variables and functions that were exported remain in the global script scope, accessible to all other code in the same block.

### Step 5 — Concatenate and Wrap
All files are concatenated with `// === filename.js ===` section comments between them, then wrapped:

```html
<script>
// MERGED MODULES
// === variables/data.js ===
...
// === main.js ===
...
</script>
```

This block replaces `<!-- placeholder_javascript -->` in `templates/dashboard.html`.

---

## How CSS Is Bundled

`DependencyProcessor._inline_css_files()` reads all `.css` files under `robotframework_dashboard/css/` recursively in **path order** (`base.css`, `colors.css`, `components/01-cards.css` … `components/08-section-filters-modal.css`, `dark.css`) and concatenates them into a single `<style>` block that replaces `<!-- placeholder_css -->`.

---

## Third-Party Dependencies

The `DEPENDENCIES` dict in `dependencies.py` declares every third-party library. Each entry specifies:
- A CDN URL (jsdelivr, cdnjs, datatables.net) — always version-pinned
- A local file path under `dependencies/` for offline fallback
- Whether it is CSS or JS
- Whether it is also needed on the admin page (`admin_page: True` — Bootstrap and DataTables). **Every** entry is loaded by the dashboard itself; the flag only selects the admin bundle's subset

**Upgrading a library** — always change all four together: the CDN URL in `DEPENDENCIES`, the offline copy in `dependencies/` (download the exact CDN file), the URL table in `docs/advanced-cli-examples.md`, and the entry in `robotframework_dashboard/licenses/THIRD_PARTY_LICENSES.txt` (upstream LICENSE text at the pinned version, with the version recorded; shipped in the wheel via `MANIFEST.in`). A bundle that embeds another library (the date-fns adapter embeds date-fns, the old DataTables bundle embedded jQuery) needs an entry for the embedded library too.

### Online Mode (default)
Emits `<script src="cdn-url">` or `<link rel="stylesheet" href="cdn-url">` tags that replace `<!-- placeholder_dependencies -->`. The browser fetches these from the CDN.

### Offline Mode (`--offlinedependencies`)
Reads each local file from `robotframework_dashboard/dependencies/` and embeds it inline as a `<script>` or `<style>` block. The dashboard works with no internet access.

Current third-party libraries:

| Library | Purpose |
|---|---|
| Chart.js | All charts |
| chartjs-plugin-datalabels | Data label annotations on charts |
| chartjs-adapter-date-fns | Date/time axis formatting |
| @sgratzl/chartjs-chart-boxplot | Box plot chart type |
| chartjs-chart-matrix | Matrix/heatmap chart type |
| GridStack | Drag-and-drop dashboard layout |
| Bootstrap | Modals, layout, admin page UI |
| DataTables (3.x, no jQuery) | Tables page, admin page tables |

---

## JS Module Structure

The per-file layout of `js/` is documented in the `coding-standards` skill (kept in one place so it cannot drift). `js/main.js` is the root of the import graph; `js/admin_page/` is a separate bundle.

---

## Adding a New JS Module

1. Create the `.js` file anywhere under `robotframework_dashboard/js/` (except `admin_page/` unless it is admin-only).
2. Add `import { something } from './your-module.js'` in an existing module that should use it (e.g. `main.js` or one of the `graph_creation/` files).
3. Use `export` or `export default` for any symbols other files need.
4. `DependencyProcessor` includes every `.js` file under `js/` (Step 1) and uses the import graph only for the order. A file nobody imports is still bundled (after its own imports) as dead code; importing it is what makes the rest of the code use it.

**Do not** manually list JS files anywhere. The dependency graph is the only required registration.

The built JS, CSS and offline-dependency blocks are cached per process, keyed on the path, modification time and size of every source file (`_cached_block` in `dependencies.py`). Editing a file while the server runs is picked up on the next regeneration.

---

## Data Encoding (Python → HTML → Browser)

Robot Framework data is embedded in the HTML as compressed strings (`json.dumps` → `zlib.compress` → `base64`):

| Payload | Where | Decoded |
|---|---|---|
| runs | `"placeholder_runs"` literal in `js/variables/data.js` | at startup, all runs |
| run details index (columns, suite names per run, keyword owners, row totals, decoded size per run) | `"placeholder_run_details_index"` literal in `data.js` | at startup |
| suites/tests/keywords/exceptions, **one payload per run** | `<script>runDetailPayloads.push(...)</script>` blocks of ≤ 8 MB that replace `<!-- placeholder_run_details -->`, before the main script | only for the runs the filters select |

`robotframework_dashboard/run_details.py` builds the per-run payloads: values every row of a run shares (`run_start`, `run_alias`, ...) are stored once (`"c"`), the other values as one array per row (`"r"`) in the column order of the index; rows without one shared set of keys fall back to objects (`"o"`). `js/run_details.js` expands them again.

**Browser:** `await load_data()` (in `main()`) decodes the runs and the index. `ensure_run_details(runStarts)` decodes the details of runs not decoded yet and rebuilds `suites/tests/keywords/exceptions` from the decoded runs; `setup_filtered_data_and_filters()` (async) calls it with the runs its run filters selected. A memory budget (`RUN_DETAILS_MEMORY_BUDGET`, 512 MiB of decoded JSON) caps what is kept: a selection that needs more shows the newest runs that fit plus an alert. So the detail arrays only hold the decoded runs — code that needs every run (suite path filter, library list, database stats) reads `runDetailsIndex` instead.

Why scripts and not one string or inert tags: one big string hits Chrome's ~512 MiB string limit (the original failure), and Chromium parses hundreds of `<script type="application/octet-stream">` tags several times slower than small executable scripts.

Decoding needs no library: the browser's `DecompressionStream` inflates the zlib payload. It is async, so the data arrays are empty `let` bindings until `load_data()` resolves — never read them at module load time, only from code that runs after `main()` awaited it.
