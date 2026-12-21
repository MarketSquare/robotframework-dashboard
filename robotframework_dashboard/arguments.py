import argparse
import sys
from datetime import datetime
from getpass import getpass
from sys import exit
from re import split, fullmatch
from json import loads
from os import getcwd, environ
from os.path import join, exists
from typing import NamedTuple
from .version import __version__
from .processors import DEFAULT_MESSAGE_LENGTH
from .auth import ADMIN, PlainSecret, UploadToken, User, configured_hash, hash_secret
from .server_paths import normalize_basepath
from .teams import TEAM_PLACEHOLDER, load_teams

DEFAULT_DATABASE_PATH = "robot_results.db"
_VALID_LOG_TYPES = {"run", "suite", "test", "keyword", "all"}


class LogRemovedConfig(NamedTuple):
    types: list
    path: str


class dotdict(dict):
    """dot.notation access to dictionary attributes"""

    __getattr__ = dict.get
    __setattr__ = dict.__setitem__
    __delattr__ = dict.__delitem__


class ArgumentParser:
    """Parse the input arguments that can be provided to robotdashboard
    Only get_arguments is called, all other functions are helper functions"""

    def get_arguments(self):
        """The function that handles the complete parsing process"""
        try:
            arguments = self._parse_arguments()
            arguments = self._process_arguments(arguments)
        except Exception as error:
            print(
                f"  ERROR: There was an issue during the parsing of the provided arguments"
            )
            print(f"  {error}")
            exit(1)
        return arguments

    def _normalize_bool(self, value, arg_name):
        """
        Checks the boolean value and returns the correct boolean or exits with error
        """
        v = str(value).lower()
        if v == "true":
            return True
        elif v == "false":
            return False
        else:
            print(
                f"  ERROR: The provided value: '{value}' for --{arg_name} is invalid\n"
                f"   Please provide True, False, or leave empty for the reverse boolean of the default\n"
                f"   See the --h / --help for more information and usage examples"
            )
            exit(1)

    def _flatten_values(self, values, arg_name):
        """'action=append' with 'nargs=*' gives a list per flag; every value counts, so
        '-o a.xml b.xml' processes both files"""
        flattened = []
        for flag_values in values:
            if not flag_values:
                print(f"  WARNING: --{arg_name} was provided without a value and is ignored")
            flattened.extend(flag_values)
        return flattened

    def _split_path_and_tags(self, value):
        """'path:tag1:tag2' -> ('path', ['tag1', 'tag2']); a ':' followed by a slash is part of the path (C:/ or C:\\)"""
        # re.split also returns the lookahead group, which is None for every real separator
        splitted = [part for part in split(r":(?!(\/|\\))", value) if part is not None]
        return splitted[0], splitted[1:]

    def _parse_server(self, value):
        """'default[:user:password]', 'host:port[:user:password]' or '[ipv6]:port[:user:password]'
        -> (host, port, user, password); host and port are None for 'default'. The password is
        the rest of the value, so it may contain ':'"""
        if value == "default" or value.startswith("default:"):
            host, port, credentials = None, None, value[len("default:"):]
        else:
            if value.startswith("["):
                host, separator, rest = value[1:].partition("]:")
            else:
                host, separator, rest = value.partition(":")
            if not separator:
                raise ValueError(f"--server '{value}' has no port, use host:port, e.g. '0.0.0.0:8543'")
            port_text, _, credentials = rest.partition(":")
            port = int(port_text)
        user, _, password = credentials.partition(":")
        return host, port, user, password

    def _check_project_version_usage(self, tags, arguments):
        version_tags = [tag for tag in tags if tag.startswith("version_")]
        version_tag_count = len(version_tags)
        if version_tag_count > 1:
            print(
                "  ERROR: Found multiple version_ tags for one output, not supported."
            )
            exit(1)
        if version_tag_count == 1 and arguments.project_version:
            print("  ERROR: Mixing --projectversion and version_ tags not supported")
            exit(2)

    MESSAGE_CONFIG_RULE_KEYS = ("label", "message", "regex")

    def _load_message_config(self, path: str):
        with open(path, encoding="utf-8") as file:
            if not path.lower().endswith(".json"):
                return [line.strip() for line in file]
            content = file.read()
        try:
            rules = loads(content)
        except ValueError as error:
            self._message_config_error(path, f"is not valid JSON: {error}")
        example = '[{"label": "Infrastructure down", "regex": "Connection refused"}]'
        if not isinstance(rules, list):
            self._message_config_error(path, f"must contain a list of rules, e.g. {example}")
        for number, rule in enumerate(rules, start=1):
            if not isinstance(rule, dict):
                self._message_config_error(path, f"rule {number} must be an object, e.g. {example[1:-1]}")
            unknown = [key for key in rule if key not in self.MESSAGE_CONFIG_RULE_KEYS]
            if unknown:
                self._message_config_error(
                    path, f"rule {number} has unknown key(s) {', '.join(unknown)}, use label, message and/or regex"
                )
            for key in self.MESSAGE_CONFIG_RULE_KEYS:
                if key in rule and (not isinstance(rule[key], str) or rule[key] == ""):
                    self._message_config_error(path, f"rule {number}: '{key}' must be a non-empty text")
            if "label" not in rule:
                self._message_config_error(path, f"rule {number} has no 'label', the name its messages are grouped under")
            if "message" not in rule and "regex" not in rule:
                self._message_config_error(path, f"rule {number} needs a 'message' template or a 'regex' to match")
        return rules

    def _load_teams(self, arguments, outputs, outputfolderpaths, remove_runs, server_user, server_pass):
        """Read the --teams file and check the options that only make sense for one database"""
        if not arguments.server:
            self._teams_error("was provided without '--server', a dashboard per team only exists in server mode")
        if outputs or outputfolderpaths or remove_runs:
            self._teams_error(
                "can't be combined with '-o', '-f' or '-r': it is unknown which team they are for.\n"
                "   Upload to the endpoint of the team, or run '-d <database of the team> -f ...' without '--teams' first"
            )
        if TEAM_PLACEHOLDER not in arguments.databasepath:
            if arguments.databasepath != DEFAULT_DATABASE_PATH:
                self._teams_error(
                    f"needs a '{TEAM_PLACEHOLDER}' placeholder in '--databasepath', so every team gets its own "
                    f"database, e.g. '-d results_{TEAM_PLACEHOLDER}.db'"
                )
            arguments.databasepath = f"robot_results_{TEAM_PLACEHOLDER}.db"
        try:
            # the login of --server works for every team, so it is the admin of all of them
            admin = User(server_user, PlainSecret(server_pass), ADMIN) if server_user and server_pass else None
            return load_teams(arguments.teams, admin)
        except ValueError as error:
            self._teams_error(f"'{arguments.teams}' {error}")

    def _load_upload_tokens(self, arguments, protect_dashboard, has_credentials):
        """Read --uploadtoken, and check that the options which only work with a login have one"""
        if not protect_dashboard and not arguments.uploadtoken:
            return ()
        flag = "--protectdashboard" if protect_dashboard else "--uploadtoken"
        if arguments.teams:
            self._login_error(flag, "can't be combined with '--teams', use 'protect_reads' and 'upload_tokens' in the teams file")
        if not arguments.server:
            self._login_error(flag, "was provided without '--server'")
        if not has_credentials:
            self._login_error(flag, "needs a username and password in '--server host:port:username:password'")
        try:
            return tuple(
                UploadToken(f"token {number}", configured_hash(value))
                for number, value in enumerate(arguments.uploadtoken or [], start=1)
            )
        except ValueError as error:
            self._login_error("--uploadtoken", error)

    @staticmethod
    def _login_error(flag: str, problem):
        print(f"  ERROR: {flag} {problem}")
        exit(1)

    def _print_hashed_password(self):
        """Asks for the password instead of taking it as an argument, which would stay in the shell history"""
        if sys.stdin.isatty():
            password = getpass("  Password or token: ")
            if password != getpass("  Repeat: "):
                self._login_error("--hashpassword", "the two values are not the same")
        else:
            password = sys.stdin.readline().rstrip("\r\n")
        if not password or not password.isascii():
            self._login_error("--hashpassword", "a password or token can't be empty and can only contain ASCII characters")
        print(hash_secret(password))

    @staticmethod
    def _teams_error(problem: str):
        print(f"  ERROR: --teams {problem}")
        exit(1)

    @staticmethod
    def _message_config_error(path: str, problem: str):
        print(f"  ERROR: --messageconfig '{path}' {problem}")
        exit(1)

    def _process_remove_runs(self, parts):
        """Process and validate the comma-separated --removeruns parts.

        Detects a scoped-retention combination ('limit' + 'tags') and rewrites
        it into the internal 'limit=N;tag=...' form so the limit acts on the
        tagged subset instead of running as two independent operations. This
        lets users write the combo with the regular comma separator (e.g.
        '-r "limit=10,tag=nightly"') instead of ';'.

        Only 'limit' can be scoped by tags; 'age' + 'tags' run as two
        independent operations.

        Rules:
        - No tags, or tags without a 'limit' partner -> no combination, every
          part stays independent (unchanged behavior, including 'age'+'tags').
        - Only one 'limit' may be combined with tags (error otherwise).
        """
        limit_parts = [p for p in parts if p.startswith("limit=")]
        tag_parts = [p for p in parts if p.startswith("tag=")]
        other_parts = [
            p for p in parts if not (p.startswith("limit=") or p.startswith("tag="))
        ]

        if not tag_parts or not limit_parts:
            return parts
        if len(limit_parts) > 1:
            print("  ERROR: Only one 'limit' may be combined with 'tag(s)'.")
            exit(3)

        tag_values = [p.replace("tag=", "") for p in tag_parts]
        limit_value = limit_parts[0].replace("limit=", "")
        combo = limit_parts[0] + "".join(f";tag={value}" for value in tag_values)
        print(
            f"  INFO: Combining 'limit' with 'tag(s)' -> keeping the {limit_value} most recent "
            f"run(s) per project tagged with [{', '.join(tag_values)}] and removing older "
            f"matching runs (runs without these tags are left untouched)."
        )
        # other independent options (index/run_start/alias) run before the combo
        return other_parts + [combo]

    def _check_argument_warnings(self, arguments, outputs, outputfolderpaths, use_logs, generate_dashboard, no_autoupdate, offline_dependencies):
        """Checks for argument combinations that are valid but likely unintended and prints warnings"""
        no_outputs = not outputs and not outputfolderpaths
        if arguments.logurl and no_outputs:
            print(
                "  WARNING: '--logurl' was provided but no output files are being processed.\n"
                "   The URL will not be stored. Add '-o' or '-f' to process output files."
            )
        if arguments.logurl and not use_logs:
            print(
                "  WARNING: '--logurl' was provided without '--uselogs'.\n"
                "   The URL will be stored in the database but graph elements will not be clickable.\n"
                "   Add '--uselogs' to enable log linking in the dashboard."
            )
        if no_autoupdate and not arguments.server:
            print(
                "  WARNING: '--noautoupdate' was provided without '--server'.\n"
                "   This flag only has effect in server mode and will be ignored."
            )
        if arguments.basepath and not arguments.server:
            print(
                "  WARNING: '--basepath' was provided without '--server'.\n"
                "   This flag only has effect in server mode and will be ignored."
            )
        if arguments.project_version and no_outputs:
            print(
                "  WARNING: '--projectversion' was provided but no output files are being processed.\n"
                "   The version will not be stored. Add '-o' or '-f' to process output files."
            )
        if arguments.timezone and no_outputs:
            print(
                "  WARNING: '--timezone' was provided but no output files are being processed.\n"
                "   The timezone will not be applied. Add '-o' or '-f' to process output files."
            )
        if not generate_dashboard:
            if offline_dependencies:
                print(
                    "  WARNING: '--offlinedependencies' was provided but dashboard generation is disabled.\n"
                    "   This flag will have no effect. Remove '--generatedashboard false' to generate a dashboard."
                )
            if arguments.dashboardtitle:
                print(
                    "  WARNING: '--dashboardtitle' was provided but dashboard generation is disabled.\n"
                    "   The title will have no effect. Remove '--generatedashboard false' to generate a dashboard."
                )
            if arguments.quantity:
                print(
                    "  WARNING: '--quantity' was provided but dashboard generation is disabled.\n"
                    "   This flag will have no effect. Remove '--generatedashboard false' to generate a dashboard."
                )

    def _check_argument_errors(self, arguments, outputs, outputfolderpaths, force_json_config, database_class):
        """Checks for invalid argument combinations and exits with an error message if found"""
        if arguments.logurl and "{run_alias}" not in arguments.logurl:
            is_multiple = outputfolderpaths or (outputs and len(outputs) > 1)
            if is_multiple:
                print(
                    "  ERROR: '--logurl' was provided without a '{run_alias}' placeholder while processing multiple outputs.\n"
                    "   Either add '{run_alias}' to the URL template or provide a single output file with '-o'."
                )
                exit(1)
        if force_json_config and not arguments.jsonconfig:
            print(
                "  ERROR: The --forcejsonconfig argument was provided without a valid --jsonconfig path"
            )
            exit(1)
        if database_class and not exists(database_class):
            print(
                f"  ERROR: the provided database class did not exist in the expected path: {database_class}"
            )
            exit(1)
        if arguments.ssl_certfile and not arguments.ssl_keyfile:
            print(
                "  ERROR: --ssl-certfile was provided without --ssl-keyfile\n"
                "   Both --ssl-certfile and --ssl-keyfile must be provided together"
            )
            exit(1)
        if arguments.ssl_keyfile and not arguments.ssl_certfile:
            print(
                "  ERROR: --ssl-keyfile was provided without --ssl-certfile\n"
                "   Both --ssl-certfile and --ssl-keyfile must be provided together"
            )
            exit(1)
        if arguments.ssl_certfile and not exists(arguments.ssl_certfile):
            print(f"  ERROR: --ssl-certfile path does not exist: {arguments.ssl_certfile}")
            exit(1)
        if arguments.ssl_keyfile and not exists(arguments.ssl_keyfile):
            print(f"  ERROR: --ssl-keyfile path does not exist: {arguments.ssl_keyfile}")
            exit(1)

    def _parse_arguments(self):
        """Parses the actual arguments"""
        parser = argparse.ArgumentParser(
            add_help=False,
            formatter_class=argparse.RawTextHelpFormatter,
            description="Generate an interactive HTML dashboard from Robot Framework output.xml results.",
            epilog="Boolean flags: omit the value to toggle the default (e.g. '--uselogs'); or pass 'true'/'false' explicitly.\nFor full documentation, visit: https://marketsquare.github.io/robotframework-dashboard/",
        )
        parser.add_argument(
            "-v",
            "--version",
            action="store_true",
            dest="version",
            help="Display application version information.\n",
        )
        parser.add_argument(
            "-h",
            "--help",
            help="Provide additional information.\n",
            action="help",
            default=argparse.SUPPRESS,
        )

        input_group = parser.add_argument_group("output files")
        input_group.add_argument(
            "-o",
            "--outputpath",
            metavar="PATH",
            help=(
                "Path to one or more output.xml files.\n"
                "  • Repeat '-o' for multiple files\n"
                "  • Append ':tag1:tag2' to add tags\n"
                "Examples:\n"
                "  • '-o path/to/output1.xml'\n"
                "  • '-o output2.xml:dev:nightly -o output3.xml:prod'\n"
            ),
            action="append",
            nargs="*",
            default=None,
        )
        input_group.add_argument(
            "-f",
            "--outputfolderpath",
            metavar="PATH",
            help=(
                "Directory scanned recursively for *output*.xml files.\n"
                "  • All matching files in subfolders are included\n"
                "  • Append ':tag1:tag2' to add tags\n"
                "Examples:\n"
                "  • '-f results/'\n"
                "  • '-f results/ -f path/to/more_results/:prod:regression'\n"
            ),
            action="append",
            nargs="*",
            default=None,
        )
        input_group.add_argument(
            "--projectversion",
            help=(
                "Project version associated with the processed runs.\n"
                "  • Cannot be mixed with version_ output tags\n"
                "Examples:\n"
                "  • '--projectversion=1.1'\n"
            ),
            dest="project_version",
            metavar="VERSION",
            type=str,
            default=None,
        )
        input_group.add_argument(
            "--customfilters",
            help=(
                "Custom filter key=value pairs for the processed runs.\n"
                "  • Format: 'key1=value1:key2=value2'\n"
                "  • Each key becomes a separate filter dropdown in the dashboard\n"
                "Examples:\n"
                "  • '--customfilters ComponentARelease=1.1:ComponentBRelease=2.5'\n"
            ),
            dest="custom_filters",
            metavar="FILTERS",
            type=str,
            default=None,
        )
        input_group.add_argument(
            "-z",
            "--timezone",
            metavar="OFFSET",
            help=(
                "UTC offset of the output.xml timestamps (default: auto-detected).\n"
                "  • Format: +HH:MM or -HH:MM\n"
                "  • Use '--timezone=' form for negative offsets\n"
                "Examples:\n"
                "  • '-z +02:00'  '--timezone=-05:00'  '-z +00:00'\n"
            ),
            default=None,
        )
        input_group.add_argument(
            "--messagelength",
            metavar="INT",
            help=(
                f"Maximum stored message length in characters (default: {DEFAULT_MESSAGE_LENGTH}).\n"
                "  • Applies to test, rerun attempt and exception messages\n"
                "  • Longer messages are clipped and end in '…'\n"
                "  • 0 stores every message in full\n"
                "  • Only affects newly processed outputs, stored runs keep their messages\n"
                "Examples:\n"
                "  • '--messagelength 5000'  '--messagelength 0'\n"
            ),
            dest="message_length",
            default=None,
        )

        db_group = parser.add_argument_group("database")
        db_group.add_argument(
            "-d",
            "--databasepath",
            metavar="PATH",
            help=(
                "Path to the database file (default: robot_results.db).\n"
                "Examples:\n"
                "  • '-d path/to/myresults.db'\n"
            ),
            default=DEFAULT_DATABASE_PATH,
        )
        db_group.add_argument(
            "-r",
            "--removeruns",
            metavar="QUERY",
            help=(
                "Remove runs by index, run_start, alias, tag, or limit.\n"
                "  • Separate multiple values with commas; ranges use ':', lists use ';'\n"
                "Examples:\n"
                "  • '-r index=0,index=1:4;9,index=10'\n"
                "  • '-r run_start=2024-07-30 15:27:20.184407' -> remove specified run\n"
                "  • '-r alias=some_alias,tag=prod'\n"
                "  • '-r limit=10' -> keep only the 10 most recent runs per project\n"
                "  • '-r limit=10,tag=nightly' -> keep 10 newest 'nightly' runs per project, leave others\n"
                "  • '-r age=10d' -> remove runs older than 10 days\n"
                "  • '-r age=-10d' -> remove runs younger than 10 days\n"
                "  • a project is a run name and every 'project_' run tag\n"
                "  • (y)ear/(d)ay/(h)our/(m)inute/(s)econd supported\n"
            ),
            action="append",
            nargs="*",
            default=None,
        )
        db_group.add_argument(
            "--logremoved",
            metavar="TYPES_PATH",
            help=(
                "Log (append if file exists) run data to jsonl before removing from the db\n"
                "  • Supply what types to log (default=all) and (optional) a path to the desired .jsonl\n"
                "Examples:\n"
                "  • '--logremoved \"/tmp/removed_runs.jsonl\"'\n"
                "  • '--logremoved \"run:suite\"'\n"
                "  • '--logremoved \"all:/tmp/removed_runs.jsonl\"'\n"
            ),
            action="store",
            type=str,
            nargs="?",
            const="all",
            default=None,
            dest="logremoved",
        )
        db_group.add_argument(
            "-c",
            "--databaseclass",
            metavar="PATH",
            help=(
                "Path to a custom database class (.py) to override the built-in SQLite engine.\n"
                "  • See docs for implementation details\n"
                "Examples:\n"
                "  • '-c customdb.py'\n"
            ),
            default=None,
        )
        db_group.add_argument(
            "--novacuum",
            metavar="BOOL",
            help="`boolean` [default: False] Disable automatic database vacuuming.\n",
            nargs="?",
            const=True,
            default=False,
        )

        dashboard_group = parser.add_argument_group("dashboard")
        dashboard_group.add_argument(
            "-g",
            "--generatedashboard",
            metavar="BOOL",
            help="`boolean` [default: True] Generate the HTML dashboard file.\n",
            nargs="?",
            const=False,
            default=True,
        )
        dashboard_group.add_argument(
            "-l",
            "--listruns",
            metavar="BOOL",
            help="`boolean` [default: True] List runs in the console output.\n",
            nargs="?",
            const=False,
            default=True,
        )
        dashboard_group.add_argument(
            "-n",
            "--namedashboard",
            metavar="NAME",
            help=(
                "Custom HTML dashboard file name (default: robot_dashboard_yyyymmdd-hhssmm.html).\n"
                "Examples:\n"
                "  • '-n dashboard.html'\n"
            ),
            default="",
        )
        dashboard_group.add_argument(
            "-t",
            "--dashboardtitle",
            metavar="TITLE",
            help=(
                "Custom HTML title (default: Robot Framework Dashboard - yyyy-mm-dd hh:mm:ss).\n"
                "Examples:\n"
                "  • '-t My_Test_Dashboard'\n"
            ),
            default="",
        )
        dashboard_group.add_argument(
            "-q",
            "--quantity",
            metavar="INT",
            help=(
                "Number of runs per project shown on initial dashboard load (default: 20).\n"
                "  • a project is a run name and every 'project_' run tag\n"
                "  • Higher values slow initial load\n"
                "Examples:\n"
                "  • '-q 25'\n"
            ),
            default=None,
        )
        dashboard_group.add_argument(
            "--offlinedependencies",
            metavar="BOOL",
            help="`boolean` [default: False] Embed JS/CSS locally instead of loading from CDN.\n",
            nargs="?",
            const=True,
            default=False,
        )

        log_group = parser.add_argument_group("log linking")
        log_group.add_argument(
            "-u",
            "--uselogs",
            metavar="BOOL",
            help="`boolean` [default: False] Enable clickable graphs that open the corresponding log.html.\n",
            nargs="?",
            const=True,
            default=False,
        )
        log_group.add_argument(
            "--logurl",
            metavar="URL",
            help=(
                "URL to the log file for the processed run(s), stored in the database.\n"
                "  • Overrides the path derived from the output.xml location\n"
                "  • Use '{run_alias}' placeholder for multi-file processing\n"
                "Examples:\n"
                "  • '--logurl https://ci.example.com/build42/log.html'\n"
                "  • '--logurl https://ci.example.com/build42/log_{run_alias}.html'\n"
            ),
            default=None,
        )

        config_group = parser.add_argument_group("dashboard configuration")
        config_group.add_argument(
            "-j",
            "--jsonconfig",
            metavar="PATH",
            help=(
                "Path to a JSON configuration file applied on first dashboard load.\n"
                "Examples:\n"
                "  • '-j settings.json'\n"
            ),
            default=None,
        )
        config_group.add_argument(
            "--forcejsonconfig",
            metavar="BOOL",
            help="`boolean` [default: False] Force --jsonconfig to override existing localstorage settings.\n",
            nargs="?",
            const=True,
            default=False,
        )
        config_group.add_argument(
            "-m",
            "--messageconfig",
            metavar="PATH",
            help=(
                "Path to a file that groups test messages in the Test Messages graph.\n"
                "  • .txt: one message template per line, ${placeholder} and * match any text\n"
                "  • .json: a list of rules with a label and a message template and/or a regex\n"
                "Examples:\n"
                "  • 'The test failed on: ${date}' -> example .txt line\n"
                "  • '{\"label\": \"Infrastructure down\", \"regex\": \"Connection refused\"}' -> example .json rule\n"
                "  • '-m messages.txt' or '-m messages.json'\n"
            ),
            default=None,
        )

        server_group = parser.add_argument_group("server")
        server_group.add_argument(
            "-s",
            "--server",
            metavar="HOST:PORT:USERNAME:PASSWORD",
            nargs="?",  # Makes the argument optional
            const="default",  # Value to use if the flag is given without an argument
            help=(
                "Start the dashboard webserver.\n"
                "  • Format: 'default' or 'host:port', optionally ':username:password'\n"
                "Examples:\n"
                "  • '--server'  '--server default'\n"
                "  • '--server 0.0.0.0:8080'\n"
                "  • '--server 0.0.0.0:8080:admin:secret'\n"
            ),
        )
        server_group.add_argument(
            "--noautoupdate",
            metavar="BOOL",
            help=(
                "`boolean` [default: False] Disable automatic dashboard regeneration on upload/delete.\n"
                "  • When enabled, use the 'Refresh' buttons to refresh the dashboard\n"
            ),
            nargs="?",
            const=True,
            default=False,
        )
        server_group.add_argument(
            "--ssl-certfile",
            metavar="PATH",
            help=(
                "Path to SSL certificate file to enable HTTPS (requires --ssl-keyfile).\n"
                "Examples:\n"
                "  • '--ssl-certfile cert.pem --ssl-keyfile key.pem'\n"
            ),
            dest="ssl_certfile",
            default=None,
        )
        server_group.add_argument(
            "--ssl-keyfile",
            metavar="PATH",
            help=(
                "Path to SSL private key file to enable HTTPS (requires --ssl-certfile).\n"
                "Examples:\n"
                "  • '--ssl-certfile cert.pem --ssl-keyfile key.pem'\n"
            ),
            dest="ssl_keyfile",
            default=None,
        )
        server_group.add_argument(
            "--basepath",
            metavar="PATH",
            help=(
                "Serve the server under a sub-path, for a reverse proxy that keeps the prefix.\n"
                "  • A proxy that strips the prefix needs no '--basepath', all links are relative\n"
                "  • The listener needs the same prefix: 'basepath=/dashboards'\n"
                "Examples:\n"
                "  • '--basepath /dashboards' -> served at http://host:8543/dashboards/\n"
            ),
            dest="basepath",
            default=None,
        )
        server_group.add_argument(
            "--teams",
            metavar="PATH",
            help=(
                "Host a separate dashboard per team, defined in a .json file.\n"
                "  • Every team has its own database, dashboard, admin page and logs under '/<team>/'\n"
                "  • '--databasepath' needs a '{team}' placeholder (default: robot_results_{team}.db)\n"
                "  • The listener uploads to a team with 'basepath=/<team>'\n"
                "Examples:\n"
                "  • '{\"teams\": {\"team-a\": {\"title\": \"Team A\"}, \"team-b\": {}}}' -> example teams.json\n"
                "  • '--server --teams teams.json -d results_{team}.db'\n"
            ),
            dest="teams",
            default=None,
        )
        server_group.add_argument(
            "--protectdashboard",
            metavar="BOOL",
            help=(
                "`boolean` [default: False] Also require the login of '--server' to view the dashboard and logs.\n"
                "  • With '--teams' this is 'protect_reads' per team in the teams file\n"
            ),
            nargs="?",
            const=True,
            default=False,
        )
        server_group.add_argument(
            "--uploadtoken",
            metavar="HASH",
            action="append",
            help=(
                "Hash of a token that can only add and remove outputs and logs, for the listener ('token=').\n"
                "  • Can be repeated; 'env:NAME' reads the hash from an environment variable\n"
                "  • With '--teams' these are the 'upload_tokens' per team in the teams file\n"
                "Examples:\n"
                "  • '--uploadtoken env:DASHBOARD_TOKEN_HASH'\n"
            ),
            default=None,
        )
        server_group.add_argument(
            "--hashpassword",
            action="store_true",
            help="Ask for a password or token, print its hash for '--teams' or '--uploadtoken', and exit.\n",
        )
        return parser.parse_args()

    def _process_arguments(self, arguments):
        """handles the version execution"""
        if arguments.version:
            print(__version__)
            exit(0)
        if arguments.hashpassword:
            self._print_hashed_password()
            exit(0)

        # handles possible tags on all provided --outputpath
        outputs = None
        if arguments.outputpath:
            outputs = []
            for output in self._flatten_values(arguments.outputpath, "outputpath"):
                path, tags = self._split_path_and_tags(output)
                self._check_project_version_usage(tags, arguments)
                outputs.append([path, tags])

        # handles possible tags on all provided --outputfolderpath
        outputfolderpaths = None
        if arguments.outputfolderpath:
            outputfolderpaths = []
            for folder in self._flatten_values(arguments.outputfolderpath, "outputfolderpath"):
                path, tags = self._split_path_and_tags(folder)
                self._check_project_version_usage(tags, arguments)
                outputfolderpaths.append([path, tags])

        # handles the processing of --removeruns
        remove_runs = None
        if arguments.removeruns:
            raw_parts = []
            for runs in self._flatten_values(arguments.removeruns, "removeruns"):
                for part in str(runs).split(","):
                    part = part.strip()
                    if part:
                        raw_parts.append(part)
            remove_runs = self._process_remove_runs(raw_parts)

        # handles the boolean handling of relevant arguments
        generate_dashboard = self._normalize_bool(
            arguments.generatedashboard, "generatedashboard"
        )
        list_runs = self._normalize_bool(arguments.listruns, "listruns")
        offline_dependencies = self._normalize_bool(
            arguments.offlinedependencies, "offlinedependencies"
        )
        use_logs = self._normalize_bool(arguments.uselogs, "uselogs")
        force_json_config = self._normalize_bool(
            arguments.forcejsonconfig, "forcejsonconfig"
        )
        no_vacuum = self._normalize_bool(arguments.novacuum, "novacuum")
        no_autoupdate = self._normalize_bool(arguments.noautoupdate, "noautoupdate")
        protect_dashboard = self._normalize_bool(arguments.protectdashboard, "protectdashboard")

        # generates the datetime used in the file dashboard name and the html title
        generation_datetime = datetime.now()

        # handles the custom test message handling
        message_config = []
        if arguments.messageconfig:
            message_config = self._load_message_config(arguments.messageconfig)

        # handles the json config
        json_config = []
        if arguments.jsonconfig:
            with open(arguments.jsonconfig, encoding="utf-8") as file:
                json_config = file.read()
            # the config goes into the dashboard script as-is, invalid JSON would leave the page blank
            try:
                loads(json_config)
            except ValueError as error:
                print(f"  ERROR: --jsonconfig '{arguments.jsonconfig}' is not valid JSON: {error}")
                exit(1)

        # handles the custom dashboard name
        if arguments.namedashboard == "":
            dashboard_name = (
                f"robot_dashboard_{generation_datetime.strftime('%Y%m%d-%H%M%S')}.html"
            )
        elif not arguments.namedashboard.endswith(".html"):
            dashboard_name = f"{arguments.namedashboard}.html"
        else:
            dashboard_name = arguments.namedashboard

        # handles the databaseclass implementation and provides the complete path to the module
        database_class = None
        if arguments.databaseclass:
            database_class = join(getcwd(), arguments.databaseclass).replace(
                "\\.\\", "\\"
            )

        # handles the server argument
        server_host = "127.0.0.1"
        server_port = 8543
        server_user = ""
        server_pass = ""
        if arguments.server:
            start_server = True
            host, port, server_user, server_pass = self._parse_server(arguments.server)
            server_host = host or server_host
            server_port = port or server_port
            # keeps the password out of the process list and the shell history
            if not server_user and not server_pass:
                server_user = environ.get("ROBOTDASHBOARD_SERVER_USER", "")
                server_pass = environ.get("ROBOTDASHBOARD_SERVER_PASSWORD", "")
        else:
            start_server = False
        # FastAPI's HTTPBasic decodes the Authorization header as ASCII, a non-ASCII login can never match
        if not (server_user + server_pass).isascii():
            print("  ERROR: the --server username and password can only contain ASCII characters")
            exit(1)

        # handles the quantity argument
        quantity = arguments.quantity
        if quantity is None:
            quantity = 20
        else:
            quantity = int(quantity)
            if quantity < 1:
                print(f"  ERROR: --quantity must be at least 1, got {quantity}")
                exit(1)

        # handles the message length argument
        message_length = arguments.message_length
        if message_length is None:
            message_length = DEFAULT_MESSAGE_LENGTH
        else:
            try:
                message_length = int(message_length)
            except ValueError:
                message_length = -1
            if message_length < 0:
                print(f"  ERROR: --messagelength must be a whole number of at least 0, got {arguments.message_length}")
                exit(1)

        # handles the timezone argument
        timezone = arguments.timezone
        if timezone is not None and not fullmatch(r"[+-]\d{2}:\d{2}", timezone):
            print(
                f"  ERROR: --timezone '{timezone}' is invalid, use +HH:MM or -HH:MM (e.g. '-z +02:00' or '--timezone=-05:00')"
            )
            exit(1)
        if timezone is None:
            # Auto-detect from the machine's local timezone
            local_offset = generation_datetime.astimezone().utcoffset()
            total_seconds = int(local_offset.total_seconds())
            sign = "+" if total_seconds >= 0 else "-"
            hours, remainder = divmod(abs(total_seconds), 3600)
            minutes = remainder // 60
            timezone = f"{sign}{hours:02d}:{minutes:02d}"

        ssl_certfile = arguments.ssl_certfile
        ssl_keyfile = arguments.ssl_keyfile
        try:
            basepath = normalize_basepath(arguments.basepath)
        except ValueError as error:
            print(f"  ERROR: --basepath {error}")
            exit(1)

        # handles --logremoved: "type1:type2:path" or "path" or "type1:type2"
        log_removed = None
        if arguments.logremoved:
            parts = arguments.logremoved.split(":")
            types, remaining = [], list(parts)
            # grab element types, leave path, for windows drive letter X: parse
            for part in parts:
                if part in _VALID_LOG_TYPES:
                    types.append(part)
                    remaining.pop(0)
                else:
                    break
            if not types:
                types = ["all"]
            path = ":".join(remaining) if remaining else "robot_removed_runs.jsonl"
            log_removed = LogRemovedConfig(types=types, path=path)

        teams = []
        if arguments.teams:
            teams = self._load_teams(arguments, outputs, outputfolderpaths, remove_runs, server_user, server_pass)
        upload_tokens = self._load_upload_tokens(arguments, protect_dashboard, bool(server_user and server_pass))

        # validates argument combinations
        self._check_argument_errors(arguments, outputs, outputfolderpaths, force_json_config, database_class)
        self._check_argument_warnings(arguments, outputs, outputfolderpaths, use_logs, generate_dashboard, no_autoupdate, offline_dependencies)

        # return all provided arguments
        provided_args = {
            "outputs": outputs,
            "output_folder_paths": outputfolderpaths,
            "database_path": arguments.databasepath,
            "generate_dashboard": generate_dashboard,
            "dashboard_name": dashboard_name,
            "generation_datetime": generation_datetime,
            "list_runs": list_runs,
            "remove_runs": remove_runs,
            "dashboard_title": arguments.dashboardtitle,
            "database_class": database_class,
            "start_server": start_server,
            "server_host": server_host,
            "server_port": server_port,
            "server_user": server_user,
            "server_pass": server_pass,
            "json_config": json_config,
            "message_config": message_config,
            "quantity": quantity,
            "use_logs": use_logs,
            "offline_dependencies": offline_dependencies,
            "force_json_config": force_json_config,
            "project_version": arguments.project_version,
            "custom_filters": arguments.custom_filters,
            "no_vacuum": no_vacuum,
            "timezone": timezone,
            "no_autoupdate": no_autoupdate,
            "ssl_certfile": ssl_certfile,
            "ssl_keyfile": ssl_keyfile,
            "basepath": basepath,
            "teams": teams,
            "protect_dashboard": protect_dashboard,
            "upload_tokens": upload_tokens,
            "log_url": arguments.logurl,
            "log_removed": log_removed,
            "message_length": message_length,
        }
        return dotdict(provided_args)
