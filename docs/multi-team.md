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
| `/` | The list of teams |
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

## Access per Team

The data of a team is only in the pages and endpoints below its own URL, so access can be controlled per path by a reverse proxy in front of the server. For example, only let team A reach `/team-a/`:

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

A username and password in `--server host:port:user:pass` protect the admin page and the endpoints that change data of **every** team with the same credentials. Someone with those credentials can also add an `output.xml` by its path on the server.

The server also works below a [sub-path](/dashboard-server.md#behind-a-reverse-proxy-sub-path). With `--basepath /dashboards`, team A is at `/dashboards/team-a/` and its listener uses `basepath=/dashboards/team-a`.

## Shared Browser Settings

Layouts, filters, settings and [notes](/notes.md) are stored in the browser per host, not per team. Someone who opens the dashboards of two teams in the same browser has the same settings and notes in both.
