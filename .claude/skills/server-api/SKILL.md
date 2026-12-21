---
name: server-api
description: "The optional FastAPI server (--server): every REST endpoint, HTTP Basic Auth on /admin and the mutating endpoints, log linking (/add-log, /log), auto-update behaviour, and the admin page bundle. Use when adding or changing endpoints, debugging uploads from the listener, or touching server.py / templates/admin.html."
---

# Server API

## Overview

The server is an optional FastAPI application started with `robotdashboard --server` (or `-s host:port:user:pass`). It wraps a persistent `RobotDashboard` instance and exposes REST endpoints for managing outputs and serving the dashboard. Implementation is split across these modules:

| File | Holds |
|---|---|
| `server.py` | `ApiServer`: app + auth setup, the HTML serving routes (`/`, `/admin`, `/log`, `/refresh-dashboard`, catch-all), `run()` |
| `server_models.py` | The Pydantic models (`AddOutput`, `RemoveOutputs`, `AddLog`, …), their `*_model_config` OpenAPI examples and `model_examples()` |
| `auth.py` | Hashing (`hash_secret`, `configured_hash`), `User`/`UploadToken`/`Access`, and `AccessPolicy` that checks a login. Standard library only, the CLI imports it |
| `server_auth.py` | `RouteAccess`: the FastAPI dependencies per route; `check_team_upload` |
| `server_routes_outputs.py` | `register_output_routes(server, access)` — `/get-outputs`, `/add-outputs`, `/add-output-file`, `/remove-outputs` |
| `server_routes_logs.py` | `register_log_routes(server, access)` — `/get-logs`, `/add-log`, `/add-log-file`, `/remove-log` |

The route modules are plain functions that take the `ApiServer` instance (they read `server.robotdashboard`, `server.log_dir`, `server.no_autoupdate`) and the `RouteAccess` of the server. A new endpoint goes in the matching route module; a new model goes in `server_models.py`. `server.py` re-exports the models, so `from robotframework_dashboard.server import ResponseMessage` keeps working.

---

## Sub-paths: relative URLs and `--basepath` (#403)

- **Every URL the dashboard, admin page and docs pages use is relative** (`admin`, `log?path=…`, `add-outputs`, `docs`, `./`, Swagger's `openapi.json` + `static-offline-docs/…`, OpenAPI `servers=[{"url": "."}]`). That alone makes the server work behind a proxy that strips a prefix. Never add a leading `/` to a link or `fetch()` in `js/` or the templates.
- `/docs` and `/redoc` are our own routes in `_setup_docs_routes` (FastAPIOffline's build absolute URLs from `root_path`).
- `--basepath /x` (proxies that keep the prefix): routes stay on `self.app`; `_mount_under_basepath` mounts it on an outer app (`self.asgi_app`, what `run()` serves) and redirects `/x` and `/` to `/x/` with a path-only `Location` (no scheme/host, so TLS-terminating proxies get no `http://` back). Unit tests use `TestClient(server.asgi_app)`.
- `server_paths.normalize_basepath` → `/a/b` or `''`; rejects `.`/`..`/empty segments and `?#%\` whitespace.
- Robot: `Start Dashboard Server    basepath=/x` (then `${SERVER_URL}` ends in the prefix, `${SERVER_ROOT}` doesn't); `Start Strip Prefix Proxy    /x` runs `tests/robot/resources/scripts/strip_prefix_proxy.py` in front.

## Teams mode (`--teams`, #404)

- `teams.py`: reads and validates the teams file (`load_teams` → `Team(name, title, access)`), fills `{team}` in paths. Unknown keys and duplicate names are errors.
- `server_teams.py` `TeamsServer`: root app with the team list at `/`; every team is a **complete `ApiServer`** (own app, `RobotDashboard`, database, `log_dir`, `latest_log_dir`) mounted at `{basepath}/{team}`. Endpoints need no team parameter, so new endpoints work per team automatically. `main._prepare_server(arguments, team)` builds one.
- Files: `robot_dashboards/<team>.html`, `robot_logs/<team>/`, `-d` with `{team}`.
- Stored run paths are chosen by the uploader (`log_url`), so anything that serves a file from disk has to refuse `_belongs_to_another_team(path)`.
- Unit tests use real databases (`tests/python/test_teams.py`). Robot: `Start Dashboard Server    teams=<json>`, then `Use Team    team-b` points all server keywords at a team.

## Starting the Server

```bash
robotdashboard --server                         # localhost:8000, no auth
robotdashboard -s 0.0.0.0:9000:admin:secret    # custom host:port:user:pass
```

Served with **uvicorn** via `fastapi_offline.FastAPIOffline`.

---

## Authentication

Every route uses one of the three dependencies of `RouteAccess` (`self.route_access`, #406):

| Dependency | Routes | Accepts |
|---|---|---|
| `dependencies=access.read_dependencies` | `/`, `/log`, `/get-*`, `/docs`, `/redoc`, catch-all | everyone, or with `protect_reads`: reader, writer, admin |
| `Depends(access.write)` | `/admin`, `/refresh-dashboard` | writer, admin |
| `Depends(access.upload)` | `/add-*`, `/remove-*` | writer, admin, upload token (`Authorization: Bearer`) |

- **A new endpoint needs one of them.** `test_protect_dashboard_covers_every_route` walks the routes and fails on one without a check.
- No login configured at all → everything is open (`ANONYMOUS_LOGIN`). Every refusal is a 401 with `WWW-Authenticate: Basic realm="<team>"`, also for a valid login without the role, so the browser asks again.
- Without teams: the user of `--server` (a writer, plain password), `--protectdashboard`, `--uploadtoken <hash>`. With teams: `Team.access` from the teams file; the login of `--server` becomes the admin of every team. `ApiServer(user, password, team=…)` raises.
- Logins of a team may not reach files on the server's disk: `check_team_upload` refuses `output_path`, `output_folder_path` and a `log_url` that isn't http(s), except for the admin. Call it in any new endpoint that takes a path.
- Secrets are stored as `scrypt$n$r$p$salt$key` (`robotdashboard --hashpassword`), or `env:NAME`. scrypt takes about 50 ms, so `AccessPolicy` remembers verified secrets as a keyed digest, and the dependencies are not `async` (FastAPI runs them in a thread).
- Unit tests: `tests/python/test_auth.py`. Robot: `Start Dashboard Server With Team Logins`, `Hash Secret`, `Log In The Browser As`.

---

## All Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/` | read | Serves `robot_dashboard.html` from the working directory |
| `GET` | `/admin` | write | Serves the admin page HTML (generated from `templates/admin.html`) |
| `POST` | `/refresh-dashboard` | write | Manually triggers `robotdashboard.create_dashboard()` without adding data |
| `GET` | `/get-outputs` | read | Returns list of `{run_start, name, alias, tags}` for all stored runs |
| `POST` | `/add-outputs` | upload | Add output(s) from a path, raw XML string, or folder. See body fields below. |
| `POST` | `/add-output-file` | upload | Multipart upload of `output.xml` (or `.gz`/`.gzip`). Form fields: `tags` (colon-separated), `version`, `custom_filters`, `log_url`. |
| `DELETE` | `/remove-outputs` | upload | Remove runs by various selectors. See body fields below. |
| `GET` | `/get-logs` | read | Lists filenames in `robot_logs/` |
| `POST` | `/add-log` | upload | Saves HTML log content to `robot_logs/<log_name>` and links it to the matching run in the DB |
| `POST` | `/add-log-file` | upload | Same as `/add-log` but via multipart file upload (supports `.gz`/`.gzip`). Filenames containing `report` are saved as-is with no DB matching — see Report Handling below. |
| `DELETE` | `/remove-log` | upload | Removes one log by `log_name`, or all logs with `all: True` |
| `GET` | `/log` | read | Serves a log HTML file by `?path=` query param, only if it is inside `log_dir` or is the log of a stored run path (`server_paths.log_path_from_run_path`); otherwise 404 with the path HTML-escaped. Stores parent dir for subsequent resource requests |
| `GET` | `/{full_path:path}` | read | Catch-all: serves static resources (screenshots, etc.) relative to the last served log's directory. Path-traversal protected (`server_paths.is_within`) and limited to log resource types (`server_paths.is_log_resource`: images, videos, HTML). |

**Path safety (#374):** every file name taken from a request (`log_name`, upload `filename`, `output_alias`) goes through `server_paths.safe_file_name`, which rejects anything with a folder part. Output uploads are written to a `TemporaryDirectory`, never the working directory. Keep both rules for any new endpoint that touches files.

---

## Request Body Fields

### `POST /add-outputs`
Exactly one input source must be provided (mutually exclusive):

| Field | Type | Description |
|---|---|---|
| `output_path` | `str` | Absolute path to an `output.xml` file |
| `output_data` | `str` | Raw XML content (written to a temp file) |
| `output_folder_path` | `str` | Folder scanned recursively for `*output*.xml` files |
| `output_tags` | `List[str]` | Optional tags to attach to all added runs |
| `output_alias` | `str` | Optional alias override |
| `output_version` | `str` | Optional project version string |
| `output_log_url` | `str` | Optional externally-hosted log URL, mirrors CLI `--logurl`. Requires a `{run_alias}` placeholder when `output_folder_path` is used (potentially multiple runs); rejected without one. `/add-output-file`'s multipart equivalent is the unprefixed `log_url` form field (no placeholder requirement there since it always processes a single file). |

### `DELETE /remove-outputs`
Any combination of the following:

| Field | Type | Description |
|---|---|---|
| `run_starts` | `List[str]` | Run start timestamps (exact match) |
| `indexes` | `List[str]` | Positional indexes; supports negatives and range syntax (e.g. `"0:5"`) |
| `aliases` | `List[str]` | Run aliases |
| `tags` | `List[str]` | Run tags |
| `limit` | `int` | Keep only the N most recent runs, remove the rest |
| `all` | `bool` | Remove all runs |

---

## Response Model

All mutation endpoints return `ResponseMessage`:

```json
{ "success": "1", "message": "...", "console": "..." }
```

- `success`: `"1"` on success, `"0"` on error
- `message`: human-readable summary
- `console`: raw stdout-style log from the `RobotDashboard` processor

---

## Auto-Update Behavior

After any mutation (add/remove outputs, add/remove logs):
- If `no_autoupdate` is `False` (default): `robotdashboard.create_dashboard()` is called automatically to regenerate the HTML
- If `no_autoupdate` is `True` (set via `--no-autoupdate` flag): regeneration is skipped; call `POST /refresh-dashboard` manually

---

## Log File Naming Convention

Log files linked to runs **must** follow this naming pattern:

```
output-XYZ.xml  ←→  log-XYZ.html
```

The suffix `XYZ` must match between the output file and its corresponding log. The server's `/add-log` and `/add-log-file` endpoints enforce this convention when calling `update_output_path()` to link the log to the correct run in the DB.

---

## Report Handling (`/add-log-file`)

Reports are not tracked in the database — Robot Framework's own `log.html` already links to `report.html` (top-right corner), so the dashboard just needs the report saved next to its log with a matching name (`log_XYZ.html` ↔ `report_XYZ.html`).

`/add-log-file` detects a `report` substring in the uploaded filename and takes a different path than for `log` files:
- The file is saved to `robot_logs/` as-is; `update_output_path()` (DB matching) is **not** called — a report filename would never match a stored output/log path anyway.
- It checks whether a `log` file exists with the same name (`report` → `log`) in `robot_logs/`. If found: `SUCCESS` with a console note that the report is reachable from its log. If not found: still `SUCCESS`, but the console carries a `WARNING` that the report was saved but has no matching log yet (upload order matters — upload the log first, or the report before it just produces a harmless warning).
- This intentionally returns `success: "1"` either way; before this behavior, a `report*.html` upload always returned `success: "0"` with a misleading DB-matching error even though the file was saved correctly (#308).

## Server State

The `ApiServer` instance holds:

| Attribute | Description |
|---|---|
| `self.robotdashboard` | The `RobotDashboard` instance (set via `set_robotdashboard()`) |
| `self.route_access` | `RouteAccess`: the logins and the dependencies that check them |
| `self.no_autoupdate` | Skip HTML regeneration after mutations |
| `self.log_dir` | Directory for log HTML files (default: `robot_logs/`) |
| `self.latest_log_dir` | Parent dir of the last served log file (used by catch-all route) |
