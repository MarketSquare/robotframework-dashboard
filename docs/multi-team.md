---
outline: deep
---

# Multi-Team Deployment

One dashboard server can host a separate dashboard for several teams. Every team has its own URL, database, dashboard, admin page and logs, and only sees its own runs. Projects inside a team work as they do in a normal dashboard: by run name or by `project_` tag.

## Starting the Server with Teams

List the teams in a `.json` file:

```json
{
  "teams": {
    "team-a": { "title": "Team A" },
    "team-b": {}
  }
}
```

- The key is the name of the team in the URL and in file names. It can hold `a-z`, `0-9`, `-` and `_`, and starts with a letter or number.
- `title` is optional: the name shown on the team list, in the dashboard title and on the admin page.

Start the server with the file and with a `{team}` placeholder in the database path:

```bash
robotdashboard --server 0.0.0.0:8543 --teams teams.json --databasepath results_{team}.db
```

| URL | Serves |
|---|---|
| `/` | The list of teams, only for the [admin](#logins-per-team) when there is one |
| `/team-a/` | The dashboard with only the runs of team A |
| `/team-a/admin` | The admin page of team A |
| `/team-a/docs` | The API docs of team A |
| `/team-a/add-output-file`, `/team-a/get-outputs`, … | All [server endpoints](/dashboard-server.md#server-features-endpoints), for team A |

A team that is not in the file does not exist: its URLs answer 404. Restart the server after changing the file.

## Uploading Results of a Team

Give the [listener](/listener-integration.md) the team as `basepath`, so a run always lands in the right team:

```bash
robot --listener robotframework_dashboard.robotdashboardlistener:host=10.0.0.5:basepath=/team-a tests.robot
```

When the team has [logins](#logins-per-team), add an upload token of that team: `:token=...`.

`--outputpath`, `--outputfolderpath` and `--removeruns` can't be combined with `--teams`, because it's unknown which team they are for. To fill the database of a team with existing results, run the command line on its database before starting the server:

```bash
robotdashboard --databasepath results_team-a.db --outputfolderpath path/to/results/of/team-a
```

## Files per Team

The server writes these files in its working directory:

| | Team A | Team B |
|---|---|---|
| Database (`results_{team}.db`) | `results_team-a.db` | `results_team-b.db` |
| Dashboard | `robot_dashboards/team-a.html` | `robot_dashboards/team-b.html` |
| Logs | `robot_logs/team-a/` | `robot_logs/team-b/` |

- Without `--databasepath` the databases are named `robot_results_{team}.db`.
- The path of `--logremoved` can hold the `{team}` placeholder too.
- A change in one team only regenerates the dashboard of that team.
- All other options (`--jsonconfig`, `--messageconfig`, `--quantity`, …) are the same for every team.

## Using MySQL or PostgreSQL

With a [custom database class](/custom-database-class.md) the value of `--databasepath` is passed to the class with the team filled in. The examples use it to keep the teams apart on one database server:

```bash
# PostgreSQL: a schema per team in one database
robotdashboard --server --teams teams.json --databaseclass example/database/postgresql.py --databasepath "schema={team}"

# MySQL: a database per team, the databases have to exist
robotdashboard --server --teams teams.json --databaseclass example/database/mysql.py --databasepath "database=results_{team}"
```

The PostgreSQL example creates a schema that doesn't exist yet. When a DBA creates the schemas, the user only needs rights on those schemas.

::: warning Your own database class
A class that ignores `database_path` stores the runs of all teams in the same place, and every team then sees all runs. Use the value to select a database or schema per team.
:::

## Logins per Team

Without logins everyone who can reach the server can open and change every team. Add users and upload tokens to the teams file to give each team its own access:

```json
{
  "admin": { "user": "operator", "password_hash": "env:DASHBOARD_ADMIN_HASH" },
  "teams": {
    "team-a": {
      "title": "Team A",
      "protect_reads": true,
      "users": [
        { "name": "lead-a", "password_hash": "scrypt$16384$8$1$...", "role": "writer" },
        { "name": "viewer-a", "password_hash": "scrypt$16384$8$1$...", "role": "reader" }
      ],
      "upload_tokens": [
        { "name": "ci-team-a", "token_hash": "scrypt$16384$8$1$..." }
      ]
    },
    "team-b": {
      "users": [
        { "name": "lead-b", "password_hash": "scrypt$16384$8$1$...", "role": "writer" }
      ]
    }
  }
}
```

| Login | View the dashboard, logs and `get-*` endpoints | Add and remove outputs and logs | Admin page and refresh |
|---|---|---|---|
| Nobody | Only without `protect_reads` | No | No |
| `reader` | Yes | No | No |
| `writer` | Yes | Yes | Yes |
| Upload token | Only without `protect_reads` | Yes | No |
| `admin` | Every team | Every team | Every team |

- A login only works for its own team. Two teams can have a user with the same name and another password.
- `protect_reads` (default `false`) also requires a login to view the team: its dashboard, logs, screenshots, `get-*` endpoints and API docs. Set it for every team whose results other teams must not see.
- `admin` is optional and works for all teams. The username and password of `--server host:port:user:pass` do the same, use one of the two.
- As soon as the file has a login, every team needs a user or there has to be an `admin`. Otherwise the server doesn't start, so a team is never open by accident.
- Users and upload tokens of a team can't add outputs by their path on the server, and their log URL has to start with `http://` or `https://`. Those paths could be the results of another team. Only the `admin` can use them.

### Making a Hash

The file holds hashes, never passwords or tokens. This asks for the password and prints its hash:

```bash
robotdashboard --hashpassword
```

An upload token should be a long random value. This prints a new one, with its hash below it:

```bash
TOKEN=$(python -c "import secrets; print(secrets.token_urlsafe(32))")
echo "$TOKEN"
echo "$TOKEN" | robotdashboard --hashpassword
```

Give the token to the CI job as a secret, and put the hash in the teams file. Use `"env:NAME"` instead of a hash to read the hash from an environment variable.

To withdraw a login, remove it from the file and restart the server.

::: warning Use HTTPS
Browsers and listeners send the password or token with every request. Use [HTTPS](/dashboard-server.md#security-https-optional) or a reverse proxy with HTTPS on anything but a trusted network.
:::

### Limits

- The logins use HTTP Basic: there is no logout button, no lockout after wrong passwords and no single sign-on. Use a reverse proxy when you need those.
- The browser asks for the login of a team when it is needed. To switch to another user, close the browser or use a private window.
- The API schema (`/team-a/openapi.json`) stays readable. It describes the endpoints and holds no data of the team.

## Access Through a Reverse Proxy

The data of a team is only in the pages and endpoints below its own URL, so a reverse proxy in front of the server can control access per path too. For example, only let team A reach `/team-a/`:

```apache
ProxyPass        /team-a/ http://dashboard:8543/team-a/
ProxyPassReverse /team-a/ http://dashboard:8543/team-a/
<Location "/team-a/">
    AuthType Basic
    AuthName "Team A"
    AuthUserFile /etc/apache2/team-a.htpasswd
    Require valid-user
</Location>
```

Make sure the server itself can't be reached around the proxy.

The server also works below a [sub-path](/dashboard-server.md#behind-a-reverse-proxy-sub-path). With `--basepath /dashboards`, team A is at `/dashboards/team-a/` and its listener uses `basepath=/dashboards/team-a`.

## Shared Browser Settings

Layouts, filters, settings and [notes](/notes.md) are stored in the browser per host, not per team. Someone who opens the dashboards of two teams in the same browser has the same settings and notes in both.
