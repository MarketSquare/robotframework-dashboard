"""Unit tests for the logins of the server: hashes (auth.py), the teams file, the CLI options, and which login
opens which route (server_auth.py). The route tests go through real apps with real databases."""
import io
import json
import re
from datetime import datetime
from pathlib import Path

import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient

from robotframework_dashboard import auth
from robotframework_dashboard.arguments import ArgumentParser
from robotframework_dashboard.auth import (
    Access, AccessPolicy, PlainSecret, UploadToken, User, configured_hash, hash_secret,
)
from robotframework_dashboard.main import main
from robotframework_dashboard.robotdashboard import RobotDashboard
from robotframework_dashboard.server import ApiServer
from robotframework_dashboard.server_teams import TeamsServer
from robotframework_dashboard.teams import Team, load_teams

OUTPUT = sorted((Path(__file__).parent.parent / "robot" / "resources" / "outputs").glob("output-*.xml"))[0]
LOG_NAME = OUTPUT.name.replace("output-", "log-").replace(".xml", ".html")

# hashing is slow on purpose, so every secret is hashed once
HASHES = {secret: hash_secret(secret) for secret in ("operator", "lead-a", "viewer-a", "lead-b", "token-a", "token-b")}


# --- hashes ---


def _policy(*users, **access):
    return AccessPolicy(Access(users=users, **access))


def test_a_hash_is_salted_and_does_not_hold_the_secret():
    assert HASHES["lead-a"].startswith("scrypt$16384$8$1$")
    assert hash_secret("lead-a") != HASHES["lead-a"]
    assert "lead-a" not in HASHES["lead-a"]


def test_only_the_right_password_matches():
    policy = _policy(User("lead", HASHES["lead-a"], "writer"))
    assert policy.user("lead", "lead-a", ("writer",)) == ("lead", "writer")
    for name, password in (("lead", "lead-b"), ("lead", ""), ("other", "lead-a"), ("LEAD", "lead-a")):
        assert policy.user(name, password, ("writer",)) is None


def test_the_slow_hash_runs_once_for_a_right_password_and_always_for_a_wrong_one(monkeypatch):
    calls = []
    original = auth._scrypt
    monkeypatch.setattr(auth, "_scrypt", lambda *args: calls.append(args[0]) or original(*args))
    policy = _policy(User("lead", HASHES["lead-a"], "writer"))
    for _ in range(3):
        assert policy.user("lead", "lead-a", ("writer",))
    assert calls == ["lead-a"]
    policy.user("lead", "wrong", ("writer",))
    policy.user("lead", "wrong", ("writer",))
    policy.user("nobody", "wrong", ("writer",))
    assert calls == ["lead-a", "wrong", "wrong", "wrong"]


def test_plain_password_of_the_server_option():
    policy = _policy(User("admin", PlainSecret("secret")))
    assert policy.user("admin", "secret", ("writer",))
    assert policy.user("admin", "Secret", ("writer",)) is None


@pytest.mark.parametrize(
    "value",
    [
        None, 5, "", "secret", "scrypt$16384$8$1$$",
        HASHES["lead-a"].replace("$16384$", "$1024$"),  # weaker than hash_secret makes
        HASHES["lead-a"].replace("$16384$", "$16385$"),  # not a power of 2
        HASHES["lead-a"].replace("$16384$", "$4194304$"),  # would take 4 GB per login
        HASHES["lead-a"][:-10],
    ],
)
def test_configured_hash_rejects_anything_else_without_repeating_it(value):
    with pytest.raises(ValueError, match="must be a hash made with") as error:
        configured_hash(value)
    if value:
        assert str(value) not in str(error.value)


def test_configured_hash_from_an_environment_variable(monkeypatch):
    monkeypatch.setenv("DASHBOARD_HASH", HASHES["lead-a"] + "\n")
    assert configured_hash("env:DASHBOARD_HASH") == HASHES["lead-a"]
    monkeypatch.setenv("DASHBOARD_HASH", "plain")
    with pytest.raises(ValueError, match="must be a hash"):
        configured_hash("env:DASHBOARD_HASH")
    monkeypatch.delenv("DASHBOARD_HASH")
    with pytest.raises(ValueError, match="'DASHBOARD_HASH', which is not set"):
        configured_hash("env:DASHBOARD_HASH")


# --- the teams file ---

WRITER_A = {"name": "lead-a", "password_hash": HASHES["lead-a"], "role": "writer"}
READER_A = {"name": "viewer-a", "password_hash": HASHES["viewer-a"], "role": "reader"}
WRITER_B = {"name": "lead-b", "password_hash": HASHES["lead-b"], "role": "writer"}
ADMIN = {"user": "operator", "password_hash": HASHES["operator"]}
CONFIG = {
    "admin": ADMIN,
    "teams": {
        "team-a": {
            "protect_reads": True,
            "users": [WRITER_A, READER_A],
            "upload_tokens": [{"name": "ci", "token_hash": HASHES["token-a"]}],
        },
        "team-b": {"users": [WRITER_B], "upload_tokens": [{"name": "ci", "token_hash": HASHES["token-b"]}]},
    },
}


def _load(tmp_path, config, admin=None):
    path = tmp_path / "teams.json"
    path.write_text(json.dumps(config), encoding="utf-8")
    return load_teams(str(path), admin)


def test_load_teams_reads_the_logins(tmp_path):
    team_a, team_b = _load(tmp_path, CONFIG)
    admin = User("operator", HASHES["operator"], "admin")
    assert team_a.access == Access(
        users=(User("lead-a", HASHES["lead-a"], "writer"), User("viewer-a", HASHES["viewer-a"], "reader")),
        upload_tokens=(UploadToken("ci", HASHES["token-a"]),),
        admin=admin,
        protect_reads=True,
    )
    assert team_b.access.protect_reads is False
    assert team_b.access.admin == admin


def test_load_teams_without_logins_is_open(tmp_path):
    assert _load(tmp_path, {"teams": {"team-a": {}}})[0].access == Access()


def test_the_login_of_the_server_option_is_the_admin_of_every_team(tmp_path):
    admin = User("u", PlainSecret("p"), "admin")
    assert [team.access.admin for team in _load(tmp_path, {"teams": {"a": {}, "b": {}}}, admin)] == [admin, admin]
    with pytest.raises(ValueError, match="use one of them"):
        _load(tmp_path, CONFIG, admin)


@pytest.mark.parametrize(
    "config, problem",
    [
        ({"teams": {"a": {"users": [WRITER_A]}, "b": {}}}, "team 'b': nobody can log in to it"),
        ({"teams": {"a": {"protect_reads": True}}}, "team 'a': nobody can log in to it"),
        ({"teams": {"a": {"upload_tokens": [{"name": "ci", "token_hash": HASHES["token-a"]}]}}}, "nobody can log in"),
        ({"teams": {"a": {"protect_reads": "yes"}}}, "'protect_reads' must be true or false"),
        ({"teams": {"a": {"users": WRITER_A}}}, "'users' must be a list"),
        ({"teams": {"a": {"users": ["lead"]}}}, "team 'a': user 1 must be an object"),
        ({"teams": {"a": {"users": [WRITER_A, {**WRITER_B, "role": "admin"}]}}}, "user 2: 'role' must be 'reader' or 'writer'"),
        ({"teams": {"a": {"users": [{**WRITER_A, "password": "x"}]}}}, "unknown key(s) password"),
        ({"teams": {"a": {"users": [{**WRITER_A, "password_hash": "plain"}]}}}, "'password_hash' must be a hash"),
        ({"teams": {"a": {"users": [{**WRITER_A, "name": "a:b"}]}}}, "no ':'"),
        ({"teams": {"a": {"users": [WRITER_A, WRITER_A]}}}, "user 'lead-a' exists more than once"),
        ({"admin": ADMIN, "teams": {"a": {"users": [{**WRITER_A, "name": "operator"}]}}}, "the admin is a user of every team"),
        ({"admin": {"user": "operator"}, "teams": {"a": {}}}, "'admin': 'password_hash' must be a hash"),
        ({"admin": {**ADMIN, "role": "writer"}, "teams": {"a": {}}}, "'admin' has unknown key(s) role"),
    ],
)
def test_load_teams_names_the_problem_with_a_login(tmp_path, config, problem):
    with pytest.raises(ValueError, match=re.escape(problem)):
        _load(tmp_path, config)


# --- routes of a teams server ---


def _prepare(server, name):
    dashboard = RobotDashboard(
        f"{name}.db", True, server.dashboard_file, datetime(2026, 1, 1), False, name, None, "", [], 20,
        True, False, False, None, True, False,
    )
    dashboard.server = True
    dashboard.initialize_database()
    dashboard.create_dashboard()
    server.set_robotdashboard(dashboard)
    return server


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    servers = [
        _prepare(ApiServer("127.0.0.1", 8543, "", "", False, team=team), team.name) for team in _load(tmp_path, CONFIG)
    ]
    return TestClient(TeamsServer(servers).asgi_app)


def _user(name):
    return {"auth": (name, name)}


def _token(token):
    return {"headers": {"Authorization": f"Bearer {token}"}}


OPERATOR, LEAD_A, VIEWER_A, LEAD_B = _user("operator"), _user("lead-a"), _user("viewer-a"), _user("lead-b")
READS = ("", "get-outputs", "get-logs", "docs", "redoc", "log?path=x", "shot.png")
UPLOADS = (
    ("POST", "add-outputs"), ("POST", "add-output-file"), ("DELETE", "remove-outputs"),
    ("POST", "add-log"), ("POST", "add-log-file"), ("DELETE", "remove-log"),
)


def _is_refused(client, team, path, method="GET", **credentials):
    # an upload without a body answers 422 once the login is accepted
    response = client.request(method, f"/{team}/{path}", **credentials)
    if response.status_code == 401:
        assert response.headers["www-authenticate"] == f'Basic realm="{team}"'
    return response.status_code == 401


@pytest.mark.parametrize(
    "credentials, reads, writes, uploads",
    [
        ({}, False, False, False),
        (OPERATOR, True, True, True),
        (LEAD_A, True, True, True),
        (VIEWER_A, True, False, False),
        (LEAD_B, False, False, False),
        (_token("token-a"), False, False, True),
        (_token("token-b"), False, False, False),
        (_token("lead-a"), False, False, False),
        ({"auth": ("ci", "token-a")}, False, False, False),
        ({"auth": ("lead-a", "wrong")}, False, False, False),
    ],
)
def test_what_a_login_can_do_on_a_team_with_protected_reads(client, credentials, reads, writes, uploads):
    for path in READS:
        assert _is_refused(client, "team-a", path, **credentials) is not reads, path
    assert _is_refused(client, "team-a", "admin", **credentials) is not writes
    assert _is_refused(client, "team-a", "refresh-dashboard", "POST", **credentials) is not writes
    for method, path in UPLOADS:
        assert _is_refused(client, "team-a", path, method, **credentials) is not uploads, path


def test_a_team_without_protected_reads_only_protects_writing(client):
    for path in READS:
        assert not _is_refused(client, "team-b", path), path
    for method, path in (("GET", "admin"), ("POST", "refresh-dashboard"), *UPLOADS):
        assert _is_refused(client, "team-b", path, method), path
        assert _is_refused(client, "team-b", path, method, **LEAD_A), path


def test_only_the_admin_opens_the_list_of_teams(client):
    assert client.get("/").status_code == 401
    assert client.get("/", **LEAD_A).status_code == 401
    assert "team-b" in client.get("/", **OPERATOR).text


def _upload(client, team, credentials, **data):
    with open(OUTPUT, "rb") as file:
        return client.post(f"/{team}/add-output-file", files={"file": (OUTPUT.name, file)}, data=data, **credentials).json()


def test_a_token_uploads_an_output_and_its_log_and_removes_them(client):
    token = _token("token-a")
    assert _upload(client, "team-a", token)["success"] == "1"
    response = client.post("/team-a/add-log-file", files={"file": (LOG_NAME, b"<html>log</html>")}, **token)
    assert response.json()["success"] == "1"
    assert len(client.get("/team-a/get-outputs", **VIEWER_A).json()) == 1
    assert client.request("DELETE", "/team-a/remove-outputs", json={"limit": 1}, **token).json()["success"] == "1"
    assert client.get("/team-b/get-outputs").json() == []


@pytest.mark.parametrize("body", [{"output_path": str(OUTPUT)}, {"output_folder_path": str(OUTPUT.parent)}, {"output_path": ""}])
@pytest.mark.parametrize("credentials", [LEAD_A, _token("token-a")])
def test_a_login_of_a_team_can_not_add_outputs_from_the_disk_of_the_server(client, body, credentials):
    """Those could be the results of another team"""
    answer = client.post("/team-a/add-outputs", json=body, **credentials).json()
    assert answer["success"] == "0"
    assert "only the admin of the server" in answer["message"]
    assert client.get("/team-a/get-outputs", **LEAD_A).json() == []


def test_the_admin_can_add_outputs_from_the_disk_of_the_server(client):
    assert client.post("/team-a/add-outputs", json={"output_path": str(OUTPUT)}, **OPERATOR).json()["success"] == "1"


def test_a_login_of_a_team_can_not_store_a_local_log_url(client):
    """The log next to a stored path is served, so a local path would open files on the disk of the server"""
    Path("other").mkdir()
    Path("other/log-1.html").write_text("secret", encoding="utf-8")
    assert "log url must start with" in _upload(client, "team-a", LEAD_A, log_url="other/output-1.xml")["message"]
    data = {"output_data": OUTPUT.read_text(encoding="utf-8"), "output_log_url": "other/output-1.xml"}
    assert client.post("/team-a/add-outputs", json=data, **LEAD_A).json()["success"] == "0"
    assert client.get("/team-a/log", params={"path": "other/log-1.html"}, **LEAD_A).status_code == 404
    assert _upload(client, "team-a", LEAD_A, log_url="https://ci.example.com/log.html")["success"] == "1"


def test_a_team_and_a_server_user_together_are_refused():
    """The user would be ignored, and a team without logins of its own open"""
    with pytest.raises(ValueError, match="logins of the team"):
        ApiServer("127.0.0.1", 8543, "u", "p", False, team=Team("a", "A"))


# --- a server without teams ---


def _single(tmp_path, monkeypatch, **options):
    monkeypatch.chdir(tmp_path)
    return _prepare(ApiServer("127.0.0.1", 8543, "admin", "secret", False, **options), "single")


ADMIN_LOGIN = {"auth": ("admin", "secret")}


def test_single_server_keeps_reading_open_by_default(tmp_path, monkeypatch):
    client = TestClient(_single(tmp_path, monkeypatch).asgi_app)
    for path in READS:
        assert client.get(f"/{path}").status_code != 401, path
    assert client.get("/admin").status_code == 401
    assert client.get("/admin", **ADMIN_LOGIN).status_code == 200


def test_protect_dashboard_covers_every_route(tmp_path, monkeypatch):
    """Walks the routes of the app, so a new endpoint without a login check fails here"""
    server = _single(tmp_path, monkeypatch, protect_dashboard=True)
    client = TestClient(server.asgi_app)
    routes = [(method, route.path) for route in server.app.routes if isinstance(route, APIRoute) for method in route.methods]
    assert len(routes) > 12
    for method, path in routes:
        response = client.request(method, path.replace("{full_path:path}", "shot.png"))
        assert response.status_code == 401, (method, path)
    assert client.get("/", **ADMIN_LOGIN).status_code == 200


def test_upload_token_on_a_server_without_teams(tmp_path, monkeypatch):
    tokens = (UploadToken("one", HASHES["token-a"]), UploadToken("two", HASHES["token-b"]))
    client = TestClient(_single(tmp_path, monkeypatch, upload_tokens=tokens).asgi_app)
    body = {"output_path": str(OUTPUT)}
    assert client.post("/add-outputs", json=body, **_token("wrong")).status_code == 401
    assert client.post("/add-outputs", json=body, **_token("token-b")).json()["success"] == "1"
    assert client.get("/admin", **_token("token-b")).status_code == 401


# --- the command line ---


def _parse(monkeypatch, *arguments):
    monkeypatch.setattr("sys.argv", ["robotdashboard", *arguments])
    return ArgumentParser().get_arguments()


def test_login_options_default_to_off(monkeypatch):
    arguments = _parse(monkeypatch, "--server", "0.0.0.0:80:u:p")
    assert (arguments.protect_dashboard, arguments.upload_tokens) == (False, ())


def test_login_options(monkeypatch):
    monkeypatch.setenv("TOKEN_HASH", HASHES["token-b"])
    arguments = _parse(
        monkeypatch, "--server", "0.0.0.0:80:u:p", "--protectdashboard",
        "--uploadtoken", HASHES["token-a"], "--uploadtoken", "env:TOKEN_HASH",
    )
    assert arguments.protect_dashboard is True
    assert [token.secret for token in arguments.upload_tokens] == [HASHES["token-a"], HASHES["token-b"]]


@pytest.mark.parametrize(
    "options, problem",
    [
        (["--protectdashboard"], "--protectdashboard was provided without '--server'"),
        (["--server", "--protectdashboard"], "--protectdashboard needs a username and password"),
        (["--server", "--uploadtoken", "x"], "--uploadtoken needs a username and password"),
        (["--server", "0.0.0.0:80:u:p", "--uploadtoken", "x"], "--uploadtoken must be a hash"),
        (["--server", "0.0.0.0:80:u:p", "--teams", "teams.json", "--protectdashboard"], "can't be combined with '--teams'"),
    ],
)
def test_login_option_errors_exit(tmp_path, monkeypatch, capsys, options, problem):
    monkeypatch.chdir(tmp_path)
    Path("teams.json").write_text('{"teams": {"a": {}}}', encoding="utf-8")
    with pytest.raises(SystemExit) as exc:
        _parse(monkeypatch, *options)
    assert exc.value.code == 1
    assert problem in capsys.readouterr().out


def test_server_login_becomes_the_admin_of_the_teams(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    Path("teams.json").write_text('{"teams": {"a": {}}}', encoding="utf-8")
    arguments = _parse(monkeypatch, "--server", "0.0.0.0:80:u:p", "--teams", "teams.json")
    assert arguments.teams[0].access.admin == User("u", PlainSecret("p"), "admin")


def test_hashpassword_reads_the_password_from_a_pipe(monkeypatch, capsys):
    monkeypatch.setattr("sys.stdin", io.StringIO("s3cret\n"))
    with pytest.raises(SystemExit) as exc:
        _parse(monkeypatch, "--hashpassword")
    assert exc.value.code == 0
    printed = capsys.readouterr().out.strip()
    assert AccessPolicy(Access(users=(User("u", printed),))).user("u", "s3cret", ("writer",))


def test_hashpassword_only_prints_the_hash(monkeypatch, capsys):
    """HASH=$(robotdashboard --hashpassword) has to work, so without the banner"""
    monkeypatch.setattr("sys.stdin", io.StringIO("s3cret\n"))
    monkeypatch.setattr("sys.argv", ["robotdashboard", "--hashpassword"])
    monkeypatch.setattr("robotframework_dashboard.main.argv", ["robotdashboard", "--hashpassword"])
    with pytest.raises(SystemExit):
        main()
    assert configured_hash(capsys.readouterr().out.rstrip("\n"))


def test_hashpassword_asks_twice_in_a_terminal(monkeypatch, capsys):
    monkeypatch.setattr("sys.stdin.isatty", lambda: True, raising=False)
    answers = iter(["one", "two"])
    monkeypatch.setattr("robotframework_dashboard.arguments.getpass", lambda prompt: next(answers))
    with pytest.raises(SystemExit) as exc:
        _parse(monkeypatch, "--hashpassword")
    assert exc.value.code == 1
    assert "not the same" in capsys.readouterr().out


@pytest.mark.parametrize("password", ["", "pässword"])
def test_hashpassword_refuses_what_a_browser_can_not_send(monkeypatch, capsys, password):
    monkeypatch.setattr("sys.stdin", io.StringIO(password + "\n"))
    with pytest.raises(SystemExit) as exc:
        _parse(monkeypatch, "--hashpassword")
    assert exc.value.code == 1
