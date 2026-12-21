---
outline: deep
---

# Dashboard Server

RobotFramework Dashboard includes a built-in server that lets you host the dashboard on a separate machine. This allows you to centrally serve the HTML dashboard, and remotely add, list, or remove test result outputs from other clients. The server is built using [**FastAPI**](https://pypi.org/project/fastapi/), [**FastAPI-offline**](https://pypi.org/project/fastapi-offline/) and [**Uvicorn**](https://pypi.org/project/uvicorn/), and comes with a set of Pydantic models to validate request payloads. 

> **Tip:** The server is not installed by default see [Installation & Version Info](/installation-version-info.md#install-robot-framework-dashboard) for more info!

## Why Use the Dashboard Server

- Host a centralized, always-available dashboard accessible via HTTP or HTTPS  
- Enable remote clients to push or delete runs in your database  
- Provide a web-based admin interface for manual management  
- Secure access via optional basic authentication (username/password)  
- Secure transport via optional HTTPS using your own SSL certificate  
- The server automatically uses offline CDN (js/css) because `FastAPI-offline` is used, making it compatible with [`--offlinedependencies`](https://marketsquare.github.io/robotframework-dashboard/advanced-cli-examples) for full offline usage!
> **Tip:** To implement your server into your test runs look at the example [listener](/listener-integration.md) integration!


## Starting the Server

You can start the server using the `robotdashboard` CLI with the `--server` (or `-s`) option:

**Basic usage**

```bash 
robotdashboard --s  
robotdashboard --server  
robotdashboard --server default  
```

**Bind to a specific host / port**

```bash 
robotdashboard -s 127.0.0.1:8543  
```

**Enable authentication for the admin page**

```bash 
robotdashboard -s default:user:password  
```

Or with a custom host and port plus authentication:

```bash 
robotdashboard -s host:port:user:password  
```

- The password is everything after the user name, so it may contain `:`. Username and password can only contain ASCII characters.
- For an IPv6 address, put it in brackets: `robotdashboard -s [::1]:8543:user:password`.
- To keep the password out of the process list and your shell history, leave the credentials out of `--server` and set the environment variables `ROBOTDASHBOARD_SERVER_USER` and `ROBOTDASHBOARD_SERVER_PASSWORD` instead. They are only used when `--server` has no credentials.

```bash 
export ROBOTDASHBOARD_SERVER_USER=admin
export ROBOTDASHBOARD_SERVER_PASSWORD='s3cret:with:colons'
robotdashboard -s 0.0.0.0:8543
```

**Enable HTTPS**

To serve over HTTPS, provide paths to your SSL certificate and private key:

```bash 
robotdashboard --server --ssl-certfile cert.pem --ssl-keyfile key.pem  
```

Combined with a custom host, port, and authentication:

```bash 
robotdashboard -s 0.0.0.0:8543:admin:secret --ssl-certfile cert.pem --ssl-keyfile key.pem  
```

> **Tip:** Both `--ssl-certfile` and `--ssl-keyfile` must be provided together. Use any valid PEM certificate/key pair, including self-signed certificates for testing.

Once the server is running, open your browser at the configured address (for example, `http://127.0.0.1:8543/`) to access:

- The **admin page** (for manual control), this page lives on `/admin`: `http://127.0.0.1:8543/admin`
    - On the admin page a menu option [`Swagger API Docs`](https://swagger.io/docs/) is available to open the swagger openapi documentation
    - On the admin page a menu option [`Redoc API Docs`](https://redocly.com/docs/redoc) is available to open the redoc openapi documentation
    - On the admin page a menu option `Dashboard` is available to open the dashboard
- The **dashboard HTML** , this page lives on the root url: `http://127.0.0.1:8543/`
    - On the dashboard page a menu option `Admin` is available to open the admin page
- The **Swagger API documentation**, this page lives on `/docs`: `http://127.0.0.1:8543/docs`
- The **Redoc API documentation**, this page lives on `/redoc`: `http://127.0.0.1:8543/redoc`

## Server Features & Endpoints

The built-in server exposes several HTTP endpoints to manage and serve dashboard data:

| Endpoint | Purpose |
|---|---|
| `/` | Serves the HTML dashboard (reflects current database), not callable through scripts |
| `/admin` | Admin page for manual management of runs and logs, not callable through scripts |
| `/get-outputs` | Returns a JSON list of stored runs (`run_start`, `alias`, `tags`), callable |
| `/add-outputs` | Accepts new output data via JSON (file path, raw XML or folder), callable, **requires auth** |
| `/add-output-file` | Accepts new output data via file input, callable, **requires auth** |
| `/remove-outputs` | Deletes runs by index, alias, `run_start`, tags, limit or 'all=true' for all outputs. Automatically deletes the associated log file from `robot_logs/` if one exists, callable, **requires auth** |
| `/get-logs` | Returns a JSON list of stored logs on the server (`log_name`), callable |
| `/add-log` | Upload HTML a log file and associate them with runs (for [Log Linking](/log-linking.md)), callable, **requires auth** |
| `/add-log-file` | Upload a HTML log file (for [Log Linking](/log-linking.md)), callable, **requires auth** |
| `/remove-log` | Remove previously uploaded log files or provide 'all=true' for all logs, callable, **requires auth** |
| `/refresh-dashboard` | Manually trigger regeneration of the dashboard HTML. Only needed when `--noautoupdate` is active, callable, **requires auth** |

All API endpoints are documented and described in the server’s own OpenAPI schema, accessible via the admin interface under “Swagger API Docs” or "Redoc API Docs", after starting the server.

## Security: Basic Auth (Optional)

If you start the server with a username and password, the admin page **and all mutation endpoints** will be protected. Only someone providing the correct credentials can:

- Add or remove outputs manually  
- Add or remove logs manually  
- Trigger a dashboard refresh  

By default the dashboard itself (the HTML), the logs and the read-only endpoints (`/get-outputs`, `/get-logs`) do **not** require authentication.

### Require a Login to View the Dashboard

`--protectdashboard` asks for the same username and password to view the dashboard, the logs and screenshots, the read-only endpoints and the API docs:

```bash
robotdashboard --server 0.0.0.0:8543:admin:secret --protectdashboard
```

Only the API schema (`/openapi.json`) stays readable, it holds no results.

### Upload Tokens

A CI job doesn't need the admin password to upload results. An upload token can only add and remove outputs and logs; it can't open the admin page, refresh the dashboard or view a protected dashboard.

Make a random token and its hash:

```bash
TOKEN=$(python -c "import secrets; print(secrets.token_urlsafe(32))")
echo "$TOKEN"
echo "$TOKEN" | robotdashboard --hashpassword
```

Start the server with the hash, and give the token itself to the [listener](/listener-integration.md):

```bash
robotdashboard --server 0.0.0.0:8543:admin:secret --uploadtoken 'scrypt$16384$8$1$...'
robot --listener robotframework_dashboard.robotdashboardlistener:token=$TOKEN tests.robot
```

- Put the hash between single quotes, because a shell replaces the `$` parts otherwise. Or use `--uploadtoken env:NAME` to read the hash from an environment variable.
- Repeat `--uploadtoken` for more tokens, for example one per CI system. Leave one out and restart the server to withdraw it.
- Other clients send the token as the header `Authorization: Bearer <token>`.

To give several teams their own users, roles and tokens, see [Multi-Team Deployment](/multi-team.md#logins-per-team).

## Security: HTTPS (Optional)

To encrypt traffic between clients and the server, you can enable HTTPS by providing an SSL certificate and private key:

```bash
robotdashboard --server --ssl-certfile cert.pem --ssl-keyfile key.pem
```

- Both `--ssl-certfile` and `--ssl-keyfile` must be provided together.  
- Any valid PEM certificate/key pair is accepted, including self-signed certificates.  
- When HTTPS is enabled, the server URL becomes `https://host:port/` instead of `http://host:port/`.  
- The [listener](/listener-integration.md) must be configured with `protocol=https` to match.

> **Tip:** For production deployments it is recommended to use a certificate from a trusted Certificate Authority (CA). For local or internal testing, a self-signed certificate is sufficient.

## Behind a Reverse Proxy (Sub-Path)

The server can be reached under a sub-path of another site, for example `https://portal.example.com/dashboards/`. Every link and request of the dashboard, the admin page and the API docs is relative, so what's needed depends on what the proxy forwards.

**The proxy strips the prefix** (the server receives `/admin` for `/dashboards/admin`): no extra option is needed. Apache example:

```apache
RedirectMatch ^/dashboards$ /dashboards/
ProxyPass        /dashboards/ http://dashboard:8543/
ProxyPassReverse /dashboards/ http://dashboard:8543/
```

**The proxy keeps the prefix** (the server receives `/dashboards/admin`): start the server with `--basepath`, so every route is served under that prefix. OpenShift Routes with a `path` forward it unchanged, for example:

```bash
robotdashboard --server 0.0.0.0:8543 --basepath /dashboards
```

```yaml
apiVersion: route.openshift.io/v1
kind: Route
metadata:
  name: dashboard
spec:
  host: portal.example.com
  path: /dashboards
  to:
    kind: Service
    name: dashboard
  port:
    targetPort: 8543
  tls:
    termination: edge
```

With `--basepath /dashboards`:
- The dashboard is at `/dashboards/`, the admin page at `/dashboards/admin`, the API docs at `/dashboards/docs` and the endpoints at `/dashboards/add-output-file`, `/dashboards/get-outputs`, …
- `/dashboards` and `/` redirect to `/dashboards/`. The trailing slash matters: the relative links resolve against it.
- Nothing is served outside the prefix.

In both cases the page must be opened with the trailing slash (`/dashboards/`), and uploads from CI go through the same sub-path: give the [listener](/listener-integration.md) `basepath=/dashboards` (and `port=` when the proxy runs on the default port).

## Several Teams on One Server

With `--teams` one server hosts a separate dashboard, database and admin page per team, under `/team-a/`, `/team-b/`, … See [Multi-Team Deployment](/multi-team.md).

## Working Programmatically with the Server

You can interact with the server programmatically using HTTP, Python, or Robot Framework. There are example scripts in the `example/server` folder:

- [interact.http](https://github.com/marketsquare/robotframework-dashboard/blob/main/example/server/interact.http) 
- [interact.py](https://github.com/marketsquare/robotframework-dashboard/blob/main/example/server/interact.py) 
- [interact.robot](https://github.com/marketsquare/robotframework-dashboard/blob/main/example/server/interact.robot) 

These scripts demonstrate how to:

- List existing outputs  
- Add a new `output.xml` by path  
- Remove runs by index, alias, or timestamp  

> **Tip:** to implement your server into your test runs look at the example [listener](/listener-integration.md) integration!

## Admin Page

The admin page (`/admin`) provides a web-based interface for managing the dashboard without writing code. It includes sections for adding and removing outputs, managing log files, and viewing the current database contents.

### Adding Outputs

The admin page supports four methods for adding test results:

| Method | Description |
|--------|-------------|
| **By Absolute Path** | Provide the full path to an `output.xml` on the server filesystem. Optionally add run tags, a version label, and custom filters. |
| **By XML Data** | Paste raw `output.xml` content directly into a text area. Supports run tags, alias, version label, and custom filters. |
| **By Folder Path** | Provide a folder path; the server recursively scans for `*output*.xml` files. Supports run tags, version label, and custom filters. |
| **By File Upload** | Upload an `output.xml` file directly. Supports run tags, version label, and custom filters. Gzip-compressed files (`.gz`/`.gzip`) are automatically decompressed. |

> **Tip:** Every method above also accepts an optional log URL (`output_log_url` in `/add-outputs`, `log_url` in `/add-output-file`) mirroring the CLI's [`--logurl`](/basic-command-line-interface-cli.md) flag. Use this when the log is already hosted elsewhere (e.g. a CI artifact or cloud storage URL) instead of uploading it to this server via `/add-log` / `/add-log-file`. Include a `{run_alias}` placeholder in the URL when a single request may add more than one run (e.g. `output_folder_path`), otherwise every run added by that request would be stored with the same URL.

### Removing Outputs

| Method | Description |
|--------|-------------|
| **By Run Start** | Comma-separated `run_start` timestamps (e.g., `2024-07-30 15:27:20.184407`). |
| **By Index** | Supports single values, colon-separated ranges, and semicolon-separated lists (e.g., `1:3;9;13`). |
| **By Alias** | Comma-separated alias names. |
| **By Tag** | Comma-separated tags — removes all runs matching any of the specified tags. |
| **By Limit** | Keep only the N most recent runs **per project**; all older runs are deleted. A project is a run name and every `project_` run tag, so a project that runs less often keeps its history. `limit` must be at least 1 (lower values are rejected with a 422). |
| **By Limit + Tag(s)** | Supply `limit` together with `tags` to scope the limit: the N most recent runs per project matching any given tag are kept, older matching runs are deleted, and runs without those tags are left untouched (e.g. `{"limit": 10, "tags": ["nightly"]}`). Only `limit` supports this tag scoping — `age` + `tags` together just run as two independent operations. |
| **By Age** | Remove runs by age threshold. `"10d"` removes runs **older** than 10 days; a leading minus `"-10d"` removes runs **younger** than 10 days. Units: (y)ear, (d)ay, (h)our, (m)inute, (s)econd. |
| **Remove All** | Irreversibly deletes all runs from the database. |

> **Note:** When a run is removed, the server automatically checks whether a corresponding log file exists in the `robot_logs/` folder (derived by replacing `output` → `log` and `.xml` → `.html` in the stored path). If found, it is deleted alongside the run. The console response will confirm whether a log was removed or note that none was found.

### Managing Logs

| Action | Description |
|--------|-------------|
| **Add Log (Data)** | Paste `log.html` content and provide a log name. |
| **Add Log (File Upload)** | Upload a `log.html` file. Gzip-compressed files are automatically decompressed. |
| **Remove Log by Name** | Remove a specific log file (e.g., `log-20250219-172535.html`). |
| **Remove All Logs** | Irreversibly deletes all uploaded log files. |

> **Note:** Reports are not tracked in the database — they're reached through the link Robot Framework builds into the top-right corner of `log.html`, so `/add-log` and `/add-log-file` never need to associate a report with a run directly. Uploading a filename starting with `report` (e.g. `report_20250219-172535.html`) via `/add-log-file` is still supported: the file is saved to `robot_logs/` as-is and no database matching is attempted. The response reports `SUCCESS` either way, with the console message noting whether a matching `log` file (same name, the `report` prefix replaced by `log`) was found in `robot_logs/` — if not, it's just a warning that the report may not yet be reachable from a log, not an error. See [Log Linking](/log-linking.md#accessing-reports) for naming and placement requirements.

### Database & Log Tables

The admin page displays two tables:
- **Runs in Database** — all runs currently stored, with run_start, name, alias, and tags
- **Logs on Server** — all log files in the `robot_logs/` directory

### Navigation

The admin page menu includes links to:
- **Swagger API Docs** — interactive OpenAPI documentation
- **Redoc API Docs** — alternative API documentation
- **Dashboard** — the main dashboard view

A confirmation modal is shown before any destructive action (removing outputs or logs).

## Additional Server Endpoints

Beyond the main API endpoints listed above, the server exposes two additional routes:

| Endpoint | Purpose |
|----------|---------|
| `GET /log?path=<path>` | Serves a stored `log.html` file by its path. Used internally by log linking to render uploaded logs in the browser. Only known logs are served: files in `robot_logs/`, or the log next to an output stored in the database (`output-XYZ.xml` ↔ `log-XYZ.html`). Any other path returns a 404. |
| `GET /{full_path:path}` | Catch-all route that serves static resources (screenshots, images, etc.) relative to the last opened log directory. This allows embedded screenshots in log files to display correctly. Only file types a log can embed or link to are served (images, videos and HTML such as the report); other files and paths outside that directory are rejected. |

## Gzip Upload Support

File names sent to `/add-output-file`, `/add-log-file`, `/add-log`, `/remove-log` and the `output_alias` of `/add-outputs` must be plain file names: names that contain a folder (for example `../log.html` or `sub/log.html`) are rejected. Uploaded outputs are processed from a temporary folder and never written to the server's working directory.

Both `/add-output-file` and `/add-log-file` endpoints support gzip-compressed uploads. If the uploaded filename ends with `.gz` or `.gzip`, the server automatically decompresses the file before processing. This is used by the [listener integration](/listener-integration.md) to reduce upload bandwidth. A decompressed upload may be at most 1 GiB; a larger one is rejected, so a small upload cannot exhaust the server memory.

## Manual Refresh Mode (`--noautoupdate`)

By default, every upload and delete operation via the server API automatically regenerates the dashboard HTML. This involves querying all data from the database, which can be slow when using large datasets or custom database implementations.

The `--noautoupdate` flag disables this automatic regeneration:

```bash
robotdashboard --server --noautoupdate
```

When active:
- API calls (`/add-outputs`, `/add-output-file`, `/remove-outputs`, `/add-log`, `/add-log-file`, `/remove-log`) return immediately after processing the data, without regenerating the dashboard.
- A **Refresh Dashboard** button appears in the navbar of both the **dashboard page** and the **admin page** (hidden when `--noautoupdate` is not active):
  - On the **dashboard page** — sends a `POST /refresh-dashboard` request, shows a spinner while the server processes the request, and on success displays a notification and automatically reloads the page after 3 seconds to reflect the regenerated dashboard.
  - On the **admin page** — same `POST /refresh-dashboard` request and spinner behaviour, but the page is not reloaded; a success or error notification is shown instead.
- A **Refresh Admin Page Tables** button also appears in the **admin page** navbar (hidden when `--noautoupdate` is not active) — reloads the runs and logs tables by querying `/get-outputs` and `/get-logs` from the server, without a full page reload. A spinner is shown briefly and a success notification confirms the refresh.

::: tip When to use this
Use `--noautoupdate` when:
- Your database queries are slow (e.g., large datasets or remote databases).
- You are uploading many outputs in quick succession and want uploads to return fast.
- You prefer to control exactly when the dashboard is updated.
:::

## Known Issues

### `ConnectionResetError` on Windows with HTTPS

When running the server with HTTPS on Windows, you may see the following error in the server console:

```
Exception in callback _ProactorBasePipeTransport._call_connection_lost()
...
ConnectionResetError: [WinError 10054] An existing connection was forcibly closed by the remote host
```

This is a known Windows-specific behaviour caused by the interaction between uvicorn's `ProactorEventLoop` and TLS connections. Browsers and HTTP clients sometimes open speculative TCP connections that are dropped before the TLS handshake completes. On Linux this is silently handled, but on Windows the asyncio `ProactorEventLoop` surfaces it as an unhandled exception.

It does **not** affect any completed request — all requests that returned `200 OK` were served and encrypted correctly. The server continues to function normally.

The server logs will still show `HTTP/1.1` in request lines (e.g. `GET / HTTP/1.1`) even when HTTPS is active. This is expected: uvicorn decrypts TLS traffic first and then processes it as a regular HTTP/1.1 request internally. The traffic is encrypted in transit regardless of what the log line shows.
