"""Example --databaseclass backed by PostgreSQL (psycopg 3).

Mirrors robotframework_dashboard/database.py (the built-in SQLite implementation), so the
dashboard, the server and every CLI feature (--removeruns selectors, --logremoved, log linking,
custom filters, rerun attempts, exceptions) behave the same. Only the connection, the queries
and the schema migration differ.

    pip install "psycopg[binary]"
    robotdashboard --databaseclass example/database/postgresql.py -f results/

Connection settings come from the ROBOTDASHBOARD_POSTGRES_* environment variables below.
The database must exist; the tables are created on the first run.

The tables go to the default schema, or to the one given as '-d schema=<name>'. With '--teams' that
keeps the teams apart in one database:

    robotdashboard --server --teams teams.json -c example/database/postgresql.py -d "schema={team}"
"""

import os
import re
from datetime import datetime, timedelta, timezone
from json import dumps
from pathlib import Path
from time import time
from typing import Union

import psycopg
from psycopg import sql
from psycopg.rows import dict_row
from robotframework_dashboard.abstractdb import AbstractDatabaseProcessor

POSTGRES_CONFIG = {
    "host": os.environ.get("ROBOTDASHBOARD_POSTGRES_HOST", "localhost"),
    "port": int(os.environ.get("ROBOTDASHBOARD_POSTGRES_PORT", "5432")),
    "user": os.environ.get("ROBOTDASHBOARD_POSTGRES_USER", "postgres"),
    "password": os.environ.get("ROBOTDASHBOARD_POSTGRES_PASSWORD", "password"),
    "dbname": os.environ.get("ROBOTDASHBOARD_POSTGRES_DATABASE", "robot_results"),
}

# same tables and column order as robotframework_dashboard/queries.py
CREATE_TABLES = [
    """CREATE TABLE IF NOT EXISTS runs (run_start TEXT NOT NULL, full_name TEXT, name TEXT, total INTEGER, passed INTEGER, failed INTEGER, skipped INTEGER, elapsed_s TEXT, start_time TEXT, tags TEXT, run_alias TEXT, path TEXT, metadata TEXT, project_version TEXT, custom_filters TEXT, UNIQUE (run_start, full_name))""",
    """CREATE TABLE IF NOT EXISTS suites (run_start TEXT NOT NULL, full_name TEXT, name TEXT, total INTEGER, passed INTEGER, failed INTEGER, skipped INTEGER, elapsed_s TEXT, start_time TEXT, run_alias TEXT, id TEXT)""",
    """CREATE TABLE IF NOT EXISTS tests (run_start TEXT NOT NULL, full_name TEXT, name TEXT, passed INTEGER, failed INTEGER, skipped INTEGER, elapsed_s TEXT, start_time TEXT, message TEXT, tags TEXT, run_alias TEXT, id TEXT, attempts TEXT)""",
    """CREATE TABLE IF NOT EXISTS keywords (run_start TEXT NOT NULL, name TEXT, passed INTEGER, failed INTEGER, skipped INTEGER, times_run TEXT, total_time_s TEXT, average_time_s TEXT, min_time_s TEXT, max_time_s TEXT, run_alias TEXT, owner TEXT)""",
    """CREATE TABLE IF NOT EXISTS exceptions (run_start TEXT NOT NULL, message TEXT, amount INTEGER, run_alias TEXT)""",
    """CREATE INDEX IF NOT EXISTS suites_run_start ON suites (run_start)""",
    """CREATE INDEX IF NOT EXISTS tests_run_start ON tests (run_start)""",
    """CREATE INDEX IF NOT EXISTS keywords_run_start ON keywords (run_start)""",
    """CREATE INDEX IF NOT EXISTS exceptions_run_start ON exceptions (run_start)""",
]

# columns added in later robotdashboard versions; ADD COLUMN IF NOT EXISTS keeps older databases up to date
TABLE_COLUMNS = {
    "runs": ["run_start", "full_name", "name", "total", "passed", "failed", "skipped", "elapsed_s", "start_time",
             "tags", "run_alias", "path", "metadata", "project_version", "custom_filters"],
    "suites": ["run_start", "full_name", "name", "total", "passed", "failed", "skipped", "elapsed_s", "start_time",
               "run_alias", "id"],
    "tests": ["run_start", "full_name", "name", "passed", "failed", "skipped", "elapsed_s", "start_time", "message",
              "tags", "run_alias", "id", "attempts"],
    "keywords": ["run_start", "name", "passed", "failed", "skipped", "times_run", "total_time_s", "average_time_s",
                 "min_time_s", "max_time_s", "run_alias", "owner"],
    "exceptions": ["run_start", "message", "amount", "run_alias"],
}
COLUMN_TYPES = {"total": "INTEGER", "passed": "INTEGER", "failed": "INTEGER", "skipped": "INTEGER", "amount": "INTEGER"}
ADD_COLUMN = """ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {column} {type}"""


def _insert_query(table):
    columns = TABLE_COLUMNS[table]
    return f"INSERT INTO {table} ({', '.join(columns)}) VALUES ({', '.join(['%s'] * len(columns))})"


# the run_start as given, or the same run stored with a "+02:00" offset
SELECT_RUN_START_EXISTS = """SELECT 1 FROM runs WHERE run_start = %s OR (left(run_start, -6) = %s AND right(run_start, 6) ~ '^[+-][0-9]{2}:[0-9]{2}$') LIMIT 1"""
SELECT_RUN_DATA = """SELECT name, run_start, run_alias, tags, custom_filters FROM runs ORDER BY run_start"""
SELECT_RUNS = """SELECT * FROM runs ORDER BY run_start"""
SELECT_ALL = """SELECT * FROM {table}"""
SELECT_BY_RUN_START = """SELECT * FROM {table} WHERE run_start = %s"""
DELETE_BY_RUN_START = """DELETE FROM {table} WHERE run_start = %s"""
UPDATE_RUN_PATH = """UPDATE runs SET path = %s WHERE run_start = %s"""


class DatabaseProcessor(AbstractDatabaseProcessor):
    def __init__(self, database_path: Path, log_removed=None):
        """The connection settings live in POSTGRES_CONFIG; database_path (-d) only selects the schema,
        any other value than 'schema=<name>' is ignored."""
        self.database_path = database_path
        path = str(database_path)
        self.schema = path[len("schema="):] if path.startswith("schema=") else None
        self.connection = None
        # set again by robotdashboard after construction when --logremoved is used
        self.log_removed_path = log_removed.path if log_removed else None
        self.log_removed_types = log_removed.types if log_removed else []
        self.open_database()
        self._create_tables()
        self.close_database()

    def open_database(self):
        self.connection = psycopg.connect(**POSTGRES_CONFIG)
        if self.schema:
            self.connection.execute(sql.SQL("SET search_path TO {}").format(sql.Identifier(self.schema)))
            self.connection.commit()

    def close_database(self):
        if self.connection is not None:
            self.connection.close()
        self.connection = None

    def _create_tables(self):
        with self.connection.cursor() as cursor:
            if self.schema:
                # checked first: CREATE SCHEMA IF NOT EXISTS needs the CREATE privilege even when a DBA made the schema
                cursor.execute("SELECT 1 FROM pg_namespace WHERE nspname = %s", (self.schema,))
                if cursor.fetchone() is None:
                    cursor.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(self.schema)))
            for statement in CREATE_TABLES:
                cursor.execute(statement)
            for table, columns in TABLE_COLUMNS.items():
                for column in columns:
                    cursor.execute(ADD_COLUMN.format(table=table, column=column, type=COLUMN_TYPES.get(column, "TEXT")))
        self.connection.commit()

    def _fetch_all(self, query: str, params: tuple = ()):
        with self.connection.cursor(row_factory=dict_row) as cursor:
            cursor.execute(query, params)
            return cursor.fetchall()

    def _executemany(self, query: str, rows: list):
        if rows:
            rows = [tuple(self._to_db(value) for value in row) for row in rows]
            with self.connection.cursor() as cursor:
                cursor.executemany(query, rows)

    @staticmethod
    def _to_db(value):
        """PostgreSQL is strict about types, so convert values the way SQLite stores them:
        booleans (passed/failed/skipped of tests) as 0/1, floats and datetimes as Python's own text
        ("1.0", "02:16:34.815700"; PostgreSQL would write "1" and "02:16:34.8157")"""
        if isinstance(value, bool):
            return int(value)
        if value is None or isinstance(value, int):
            return value
        return str(value)

    def run_start_exists(self, run_start: str):
        # the stored run_start can carry a "+02:00" offset the incoming one does not have; an exact
        # match without it, not a prefix match: str(datetime) drops ".000000", so "10:00:00" is a
        # prefix of every run from that second
        run_start = self._without_timezone_offset(str(run_start))
        return bool(self._fetch_all(SELECT_RUN_START_EXISTS, (run_start, run_start)))

    # ---------------------------------------------------------------- insert

    def insert_output_data(
        self,
        output_data: dict,
        tags: list,
        run_alias: str,
        path: Union[Path, str],
        project_version: str,
        custom_filters: str = "",
        timezone: str = "",
    ):
        # one transaction: a failure must not leave a run row behind, run_start_exists would then
        # reject the output as a duplicate on every later attempt
        try:
            self._insert_runs(output_data["runs"], tags, run_alias, path, project_version, custom_filters, timezone)
            self._insert_rows("suites", output_data["suites"], run_alias, 9, timezone)
            self._insert_rows("tests", output_data["tests"], run_alias, 10, timezone)
            self._insert_rows("keywords", output_data["keywords"], run_alias, 10, timezone)
            self._insert_rows("exceptions", output_data.get("exceptions", []), run_alias, None, timezone)
            self.connection.commit()
        except Exception:
            self.connection.rollback()
            raise

    @staticmethod
    def _run_start(value, timezone: str):
        # always store run_start as text: it is the key that links the tables
        return f"{value}{timezone}" if timezone else str(value)

    def _insert_runs(self, runs: list, tags: list, run_alias: str, path, project_version, custom_filters, timezone):
        rows = []
        for run in runs:
            *rest, metadata = run
            rows.append((self._run_start(rest[0], timezone), *rest[1:], ",".join(tags), run_alias, str(path),
                         metadata, project_version, custom_filters))
        self._executemany(_insert_query("runs"), rows)

    def _insert_rows(self, table: str, rows: list, run_alias: str, alias_index, timezone: str):
        """run_alias goes in at alias_index (or at the end when None), like the built-in class"""
        full_rows = []
        for row in rows:
            row = list(row)
            row[0] = self._run_start(row[0], timezone)
            if alias_index is None:
                row.append(run_alias)
            else:
                row.insert(alias_index, run_alias)
            full_rows.append(tuple(row))
        self._executemany(_insert_query(table), full_rows)

    # ------------------------------------------------------------------ read

    @staticmethod
    def _get_local_timezone_offset():
        now = datetime.now(timezone.utc).astimezone()
        total_seconds = int(now.utcoffset().total_seconds())
        sign = "+" if total_seconds >= 0 else "-"
        hours, remainder = divmod(abs(total_seconds), 3600)
        return f"{sign}{hours:02d}:{remainder // 60:02d}"

    @staticmethod
    def _has_timezone_offset(run_start: str):
        if len(run_start) < 6:
            return False
        suffix = run_start[-6:]
        return suffix[0] in ("+", "-") and suffix[3] == ":" and suffix[1:3].isdigit() and suffix[4:6].isdigit()

    @classmethod
    def _without_timezone_offset(cls, run_start: str):
        return run_start[:-6] if cls._has_timezone_offset(run_start) else run_start

    def get_data(self):
        """All data in the database, in the shape the dashboard expects"""
        data, runs, aliases, name_labels = {}, [], {}, {}
        local_tz = self._get_local_timezone_offset()
        alias_counter = 1
        run_name_counter = 1
        for row in self._fetch_all(SELECT_RUNS):
            # runs without an alias, or with a duplicate one, get a numbered alias
            if not row["run_alias"]:
                row["run_alias"] = f"Alias {alias_counter}"
                alias_counter += 1
            elif row["run_alias"] in aliases.values():
                row["run_alias"] = f"{row['run_alias']} {alias_counter}"
                alias_counter += 1
            aliases[row["run_start"]] = row["run_alias"]
            # deduplicated run_name for display
            run_name = row["name"] or ""
            if run_name in name_labels.values():
                run_name = f"{run_name} {run_name_counter}"
                run_name_counter += 1
            name_labels[row["run_start"]] = run_name
            row["run_name"] = run_name
            row["path"] = row["path"] or ""
            # runs stored without a timezone get the local one
            if not self._has_timezone_offset(row["run_start"]):
                row["run_start"] = f"{row['run_start']}{local_tz}"
            runs.append(row)
        data["runs"] = runs
        # lookups by full run_start and by its first 19 characters (wall-clock part) for older rows
        alias_prefix_lookup = {key[:19]: alias for key, alias in aliases.items()}
        name_prefix_lookup = {key[:19]: name for key, name in name_labels.items()}

        def attach_run_labels(row):
            if not self._has_timezone_offset(row["run_start"]):
                row["run_start"] = f"{row['run_start']}{local_tz}"
            row["run_alias"] = aliases.get(row["run_start"], alias_prefix_lookup.get(row["run_start"][:19], ""))
            row["run_name"] = name_labels.get(row["run_start"], name_prefix_lookup.get(row["run_start"][:19], ""))
            return row

        for table, empty_to_blank in (("suites", ["id"]), ("tests", ["tags", "id", "attempts"]),
                                      ("keywords", []), ("exceptions", [])):
            rows = []
            for row in self._fetch_all(SELECT_ALL.format(table=table)):
                for column in empty_to_blank:
                    if row.get(column) is None:
                        row[column] = ""
                rows.append(attach_run_labels(row))
            data[table] = rows
        return data

    def _get_runs(self):
        runs, names, aliases, tags, custom_filters = [], [], [], [], []
        for entry in self._fetch_all(SELECT_RUN_DATA):
            runs.append(entry["run_start"])
            names.append(entry["name"])
            aliases.append(entry["run_alias"])
            tags.append(entry["tags"])
            custom_filters.append(entry.get("custom_filters") or "")
        return runs, names, aliases, tags, custom_filters

    def list_runs(self):
        run_starts, run_names, _, _, _ = self._get_runs()
        for index, run_start in enumerate(run_starts):
            print(f"  Run {str(index).ljust(3, ' ')} | {run_start} | {run_names[index]}")
        if len(run_starts) == 0:
            print("  WARNING: There are no runs so the dashboard will be empty!")

    def _get_run_paths(self):
        return {entry["run_start"]: entry.get("path") or "" for entry in self._fetch_all(SELECT_RUNS)}

    # ---------------------------------------------------------------- remove

    def _collect_log_entry(self, run_start):
        """--logremoved: the data of a run before it is deleted"""
        entry = {}
        types = self.log_removed_types
        include_all = "all" in types
        for key, table, kind in (("run", "runs", "run"), ("suites", "suites", "suite"),
                                 ("tests", "tests", "test"), ("keywords", "keywords", "keyword")):
            if include_all or kind in types:
                rows = self._fetch_all(SELECT_BY_RUN_START.format(table=table), (run_start,))
                entry[key] = (rows[0] if rows else None) if key == "run" else rows
        return entry

    def remove_runs(self, remove_runs: list):
        run_starts, run_names, run_aliases, run_tags, _ = self._get_runs()
        console = ""
        for run in remove_runs:
            try:
                if "run_start=" in run:
                    console += self._remove_by_run_start(run, run_starts)
                elif "index=" in run:
                    console += self._remove_by_index(run, run_starts)
                elif "alias=" in run:
                    console += self._remove_by_alias(run, run_starts, run_aliases)
                elif "limit=" in run:
                    # before "tag=": a scoped combo ("limit=10;tag=x") also contains "tag="
                    console += self._remove_by_limit(run, run_starts, run_tags, run_names)
                elif "tag=" in run:
                    console += self._remove_by_tag(run, run_starts, run_tags)
                elif "age=" in run:
                    console += self._remove_by_age(run, run_starts)
                else:
                    console += self._say(f"  ERROR: incorrect usage of the remove_run feature ({run}), check out robotdashboard --help for instructions")
            except Exception as error:
                console += self._say(f"  ERROR: Could not remove run: {run}, reason: {error}, check out robotdashboard --help for instructions")
        return console

    @staticmethod
    def _say(message):
        print(message)
        return message + "\n"

    def _remove_by_run_start(self, run: str, run_starts: list):
        run_start = run.replace("run_start=", "")
        if run_start not in run_starts:
            return self._say(f"  ERROR: Could not find run to remove from the database: run_start={run_start}")
        self._remove_run(run_start)
        return self._say(f"  Removed run from the database: run_start={run_start}")

    def _remove_by_index(self, run: str, run_starts: list):
        console = ""
        indexes = []
        for part in run.replace("index=", "").split(";"):
            if ":" in part:
                start, stop = part.split(":")
                indexes.extend(range(int(start), int(stop) + 1))
            else:
                indexes.append(int(part))
        for index in indexes:
            self._remove_run(run_starts[index])
            console += self._say(f"  Removed run from the database: index={index}, run_start={run_starts[index]}")
        return console

    def _remove_by_alias(self, run: str, run_starts: list, run_aliases: list):
        alias = run.replace("alias=", "")
        run_start = run_starts[run_aliases.index(alias)]
        self._remove_run(run_start)
        return self._say(f"  Removed run from the database: alias={alias}, run_start={run_start}")

    def _remove_by_tag(self, run: str, run_starts: list, run_tags: list):
        console = ""
        tag = run.replace("tag=", "")
        for index, run_tag in enumerate(run_tags):
            if tag in self._split_run_tags(run_tag):
                self._remove_run(run_starts[index])
                console += self._say(f"  Removed run from the database: tag={tag}, run_start={run_starts[index]}")
        return console or self._say(f"  WARNING: no runs were removed as no runs were found with tag: {tag}")

    @staticmethod
    def _split_run_tags(run_tags: str):
        """The run tags are stored comma-joined; split them so a tag only matches itself"""
        return (run_tags or "").split(",")

    @staticmethod
    def _get_run_projects(index: int, run_names: list = None, run_tags: list = None):
        """A run belongs to a project for every 'project_' run tag and always to the project of
        its run name, like the dashboard overview page"""
        projects = [f"tag:{tag}" for tag in ((run_tags[index] if run_tags else "") or "").split(",")
                    if tag.lower().startswith("project_")]
        if run_names:
            projects.append(f"name:{run_names[index]}")
        return projects or ["name:"]

    def _remove_by_limit(self, run: str, run_starts: list, run_tags: list = None, run_names: list = None):
        """Keep the N newest runs per project. 'limit=10;tag=nightly' only counts and removes
        runs with one of those tags, other runs are left untouched."""
        parts = run.split(";")
        limit = int(parts[0].replace("limit=", ""))
        if limit < 1:
            return self._say(f"  ERROR: no runs were removed as the provided limit ({limit}) must be at least 1")
        tag_filters = [part.replace("tag=", "") for part in parts[1:] if part.startswith("tag=")]
        if tag_filters and run_tags is not None:
            candidates = [i for i, run_tag in enumerate(run_tags)
                          if any(tag in self._split_run_tags(run_tag) for tag in tag_filters)]
            scope = f" with tag(s) {', '.join(tag_filters)}"
        else:
            candidates = list(range(len(run_starts)))
            scope = ""
        # run_starts are ordered oldest -> newest, so the last entries per project are the newest
        candidates_by_project = {}
        for index in candidates:
            for project in self._get_run_projects(index, run_names, run_tags):
                candidates_by_project.setdefault(project, []).append(index)
        kept = set()
        for project_indexes in candidates_by_project.values():
            kept.update(project_indexes[-limit:])
        removals = [index for index in candidates if index not in kept]
        if not removals:
            return self._say(f"  WARNING: no runs were removed as the provided limit ({limit}) is higher than the number of runs{scope} of every project ({len(candidates)} run(s) in {len(candidates_by_project)} project(s))")
        console = ""
        for index in removals:
            self._remove_run(run_starts[index])
            console += self._say(f"  Removed run from the database: index={index}, run_start={run_starts[index]}")
        return console

    def _remove_by_age(self, run_query: str, run_starts: list):
        console = ""
        try:
            clean_query = run_query.replace("age=", "")
            mod, delta = self.parse_time_range(clean_query)
        except ValueError as error:
            return self._say(f"  ERROR: {error}")
        cutoff = datetime.now(timezone.utc) - delta
        targets = []
        for run_start in run_starts:
            try:
                run_dt = datetime.fromisoformat(run_start)
                if run_dt.tzinfo is None:
                    # a run_start without offset is local time, as in get_data
                    run_dt = run_dt.astimezone()
                if (mod == "+" and run_dt < cutoff) or (mod == "-" and run_dt > cutoff):
                    targets.append(run_start)
            except ValueError as error:
                console += self._say(f"    WARNING: Skipping invalid timestamp: '{run_start}' ({error})")
        if not targets:
            return console + self._say(f"  WARNING: no runs were removed as no runs were within range {clean_query}")
        for run_start in targets:
            self._remove_run(run_start)
            console += self._say(f"  Removed run from the database: run_start={run_start}")
        return console

    def parse_time_range(self, range_str: str):
        """'+10d', '-4h', '1y' -> (modifier, timedelta); a year counts as 365 days"""
        # fullmatch: a prefix match read "6mo" as 6 minutes
        match = re.fullmatch(r"([+-])?(\d+)([smhdy])", range_str.strip())
        if not match:
            raise ValueError(
                f"Invalid age '{range_str}'. Use a number and one of the units s, m, h, d, y, e.g. 10d, +5h, -1y"
            )
        modifier, value, unit = match.groups()
        units = {"s": "seconds", "m": "minutes", "h": "hours", "d": "days", "y": "days"}
        return modifier or "+", timedelta(**{units[unit]: int(value) * (365 if unit == "y" else 1)})

    def _remove_run(self, run_start: str):
        """Removes the run from all tables in one transaction"""
        entry = self._collect_log_entry(run_start) if self.log_removed_path else None
        try:
            with self.connection.cursor() as cursor:
                cursor.execute(DELETE_BY_RUN_START.format(table="runs"), (run_start,))
                if cursor.rowcount > 0:
                    for table in ("suites", "tests", "keywords", "exceptions"):
                        cursor.execute(DELETE_BY_RUN_START.format(table=table), (run_start,))
                    # log inside the transaction: if the write fails the run is not deleted
                    if self.log_removed_path and entry:
                        with Path(self.log_removed_path).open("a", encoding="utf-8") as file:
                            file.write(dumps(entry, default=str) + "\n")
            self.connection.commit()
        except Exception:
            self.connection.rollback()
            raise

    # ----------------------------------------------------------------- other

    def vacuum_database(self):
        """VACUUM can't run inside a transaction, so switch to autocommit for it"""
        start = time()
        self.connection.commit()
        self.connection.autocommit = True
        try:
            for table in TABLE_COLUMNS:
                self.connection.execute(f"VACUUM {table}")
        finally:
            self.connection.autocommit = False
        return self._say(f"  Vacuumed the database tables in {round(time() - start, 2)} seconds")

    @staticmethod
    def _output_name_from_log_name(log_name: str):
        """log-XYZ.html -> output-XYZ.xml; a 'log' elsewhere in the name stays"""
        output_name = f"output{log_name[3:]}" if log_name.startswith("log") else log_name
        if output_name.lower().endswith(".html"):
            output_name = output_name[:-5] + ".xml"
        return output_name

    def update_output_path(self, log_path: str):
        """Links a log uploaded to the server to its run"""
        log_name = Path(log_path).name
        output_name = self._output_name_from_log_name(log_name)
        # newest first: the listener uploads a log right after its output, and default names
        # (output.xml/log.html) are shared by every run
        for entry in reversed(self._fetch_all(SELECT_RUNS)):
            if Path(entry["path"] or "").name in (output_name, log_name):
                with self.connection.cursor() as cursor:
                    cursor.execute(UPDATE_RUN_PATH, (log_path, entry["run_start"]))
                self.connection.commit()
                return f"Executed query: {UPDATE_RUN_PATH} with {(log_path, entry['run_start'])}\n"
        return f"ERROR: There was no output with the name {output_name} or {log_name} in any of the existing outputs in the database!\n"
