"""Unit tests for --teams: the teams file (teams.py) and the server that hosts them (server_teams.py).

The server tests use real databases: the point of teams mode is that one team never sees the runs or
logs of another, which a mocked RobotDashboard could not show.
"""
import json
import re
import zlib
from base64 import b64decode
from datetime import datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from robotframework_dashboard.robotdashboard import RobotDashboard
from robotframework_dashboard.server import ApiServer
from robotframework_dashboard.server_teams import TeamsServer
from robotframework_dashboard.teams import Team, fill_team, load_teams

OUTPUTS = sorted((Path(__file__).parent.parent / "robot" / "resources" / "outputs").glob("output-*.xml"))
TEAM_A, TEAM_B = Team("team-a", "Team A"), Team("team-b", "Team <B>")


# --- the teams file ---


def _teams_file(tmp_path, content):
    path = tmp_path / "teams.json"
    path.write_text(content if isinstance(content, str) else json.dumps(content), encoding="utf-8")
    return str(path)


def test_load_teams_reads_names_and_titles_in_order(tmp_path):
    path = _teams_file(tmp_path, {"teams": {"team-b": {"title": " Équipe B "}, "1_a": {}}})
    assert load_teams(path) == [Team("team-b", "Équipe B"), Team("1_a", "1_a")]


@pytest.mark.parametrize(
    "content, problem",
    [
        ("{", "is not valid JSON"),
        ("[]", "at least one team"),
        ({}, "at least one team"),
        ({"teams": {}}, "at least one team"),
        ({"teams": ["team-a"]}, "at least one team"),
        ({"teams": {"a": {}}, "extra": 1}, "the file has unknown key(s) extra"),
        ({"teams": {"a": {"titel": "A"}}}, "team 'a' has unknown key(s) titel"),
        ({"teams": {"a": None}}, "team 'a' must be an object"),
        ({"teams": {"a": {"title": " "}}}, "'title' must be a non-empty text"),
        ({"teams": {"a": {"title": 5}}}, "'title' must be a non-empty text"),
        ('{"teams": {"a": {}, "a": {}}}', "duplicate key: a"),
    ],
)
def test_load_teams_names_the_problem(tmp_path, content, problem):
    with pytest.raises(ValueError, match=re.escape(problem)):
        load_teams(_teams_file(tmp_path, content))


@pytest.mark.parametrize("name", ["", "Team-A", "team a", "../a", "a/b", "-a", "a.b", "é", "a\n"])
def test_load_teams_rejects_names_that_are_no_url_or_file_name(tmp_path, name):
    with pytest.raises(ValueError, match="a name is used in the url"):
        load_teams(_teams_file(tmp_path, {"teams": {name: {}}}))


def test_load_teams_missing_file(tmp_path):
    with pytest.raises(ValueError, match="can't be read"):
        load_teams(str(tmp_path / "missing.json"))


def test_fill_team():
    assert fill_team("data/{team}/{team}.db", TEAM_A) == "data/team-a/team-a.db"


# --- the server ---


def _team_server(team, no_autoupdate=False, user="", password=""):
    server = ApiServer("127.0.0.1", 8543, user, password, False, no_autoupdate, team=team)
    robotdashboard = RobotDashboard(
        f"{team.name}.db", True, server.dashboard_file, datetime(2026, 1, 1), False, team.title, None, "", [], 20,
        True, False, False, None, True, no_autoupdate,
    )
    robotdashboard.server = True
    robotdashboard.initialize_database()
    robotdashboard.create_dashboard()
    server.set_robotdashboard(robotdashboard)
    return server


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    return TestClient(TeamsServer([_team_server(TEAM_A), _team_server(TEAM_B)]).asgi_app)


def _upload(client, team, output, **data):
    with open(output, "rb") as file:
        response = client.post(f"/{team}/add-output-file", files={"file": (output.name, file)}, data=data)
    assert response.json()["success"] == "1"


def _names(client, team):
    return [run["alias"] for run in client.get(f"/{team}/get-outputs").json()]


def _embedded_runs(html):
    """The runs in the data a dashboard page carries, decoded like js/variables/data.js does"""
    for blob in re.findall(r'"(eJ[A-Za-z0-9+/=]{40,})"', html):
        rows = json.loads(zlib.decompress(b64decode(blob)))
        if rows and "project_version" in rows[0]:
            return [run["run_alias"] for run in rows]
    return []


def test_teams_page_lists_the_teams_with_relative_links(client):
    html = client.get("/").text
    assert '<a href="team-a/">Team A</a>' in html
    assert '<a href="team-b/">Team &lt;B&gt;</a>' in html
    assert 'href="team-b/admin"' in html
    assert "placeholder" not in html


def test_unknown_team_is_not_found(client):
    for path in ("/team-c", "/team-c/", "/team-c/get-outputs", "/admin", "/get-outputs", "/Team-A/"):
        assert client.get(path).status_code == 404, path


def test_team_without_trailing_slash_redirects(client):
    response = client.get("/team-a?runs=x", follow_redirects=False)
    assert (response.status_code, response.headers["location"]) == (307, "/team-a/?runs=x")


def test_an_upload_only_reaches_the_endpoints_and_dashboard_of_its_team(client):
    _upload(client, "team-a", OUTPUTS[0])
    _upload(client, "team-b", OUTPUTS[1])
    assert _names(client, "team-a") == [OUTPUTS[0].stem]
    assert _names(client, "team-b") == [OUTPUTS[1].stem]
    assert _embedded_runs(client.get("/team-a/").text) == [OUTPUTS[0].stem]
    assert _embedded_runs(client.get("/team-b/").text) == [OUTPUTS[1].stem]


def test_the_same_output_can_be_uploaded_to_two_teams_and_removed_from_one(client):
    _upload(client, "team-a", OUTPUTS[0])
    _upload(client, "team-b", OUTPUTS[0])
    client.request("DELETE", "/team-a/remove-outputs", json={"all": True})
    assert _names(client, "team-a") == []
    assert _names(client, "team-b") == [OUTPUTS[0].stem]


def test_only_the_dashboard_of_the_changed_team_is_regenerated(client):
    before = Path("robot_dashboards/team-b.html").stat().st_mtime_ns
    _upload(client, "team-a", OUTPUTS[0])
    assert Path("robot_dashboards/team-b.html").stat().st_mtime_ns == before


def _add_log(client, team, name, text):
    return client.post(f"/{team}/add-log", json={"log_name": name, "log_data": text}).json()


def test_logs_are_stored_listed_and_removed_per_team(client):
    log_name = OUTPUTS[0].name.replace("output-", "log-").replace(".xml", ".html")
    for team in ("team-a", "team-b"):
        _upload(client, team, OUTPUTS[0])
        assert _add_log(client, team, log_name, f"log of {team}")["success"] == "1"
    assert Path(f"robot_logs/team-a/{log_name}").read_text(encoding="utf-8") == "log of team-a"
    assert client.get("/team-b/log", params={"path": f"robot_logs/team-b/{log_name}"}).text == "log of team-b"
    client.request("DELETE", "/team-a/remove-log", json={"all": True})
    assert client.get("/team-a/get-logs").json() == []
    assert client.get("/team-b/get-logs").json() == [{"log_name": log_name}]


def test_a_log_url_can_not_point_a_team_at_the_logs_of_another_team(client):
    """log_url is stored as the path of the run, and the log next to a stored path is served"""
    log_name = OUTPUTS[0].name.replace("output-", "log-").replace(".xml", ".html")
    _upload(client, "team-b", OUTPUTS[0])
    _add_log(client, "team-b", log_name, "secret of team-b")
    _upload(client, "team-a", OUTPUTS[0], log_url=f"robot_logs/team-b/{OUTPUTS[0].name}")
    response = client.get("/team-a/log", params={"path": f"robot_logs/team-b/{log_name}"})
    assert response.status_code == 404
    assert "secret" not in response.text


def test_log_resources_of_another_team_are_not_served(client):
    """A log next to an output in the working directory makes that folder the resource folder"""
    Path("log-1.html").write_text("log", encoding="utf-8")
    _upload(client, "team-a", OUTPUTS[0], log_url="output-1.xml")
    Path("robot_logs/team-b").mkdir(parents=True)
    Path("robot_logs/team-b/shot.png").write_bytes(b"secret")
    assert client.get("/team-a/log", params={"path": "log-1.html"}).status_code == 200
    assert client.get("/team-a/robot_logs/team-b/shot.png").status_code == 403
    assert client.get("/team-a/robot_dashboards/team-b.html").status_code == 403
    assert client.get("/team-a/robot_dashboards/team-a.html").status_code == 200


def test_opened_log_folder_is_not_shared_between_teams(client):
    Path("robot_logs/team-a").mkdir(parents=True)
    Path("robot_logs/team-a/log-1.html").write_text("log", encoding="utf-8")
    Path("robot_logs/team-a/shot.png").write_bytes(b"png")
    assert client.get("/team-a/log", params={"path": "robot_logs/team-a/log-1.html"}).status_code == 200
    assert client.get("/team-a/shot.png").status_code == 200
    assert client.get("/team-b/shot.png").status_code == 404


def test_admin_page_and_api_docs_name_the_team(client):
    html = client.get("/team-b/admin").text
    assert "<title>Admin Page - Team &lt;B&gt;</title>" in html
    assert 'id="teamTitle">Team &lt;B&gt;</span>' in html
    assert client.get("/team-a/openapi.json").json()["info"]["title"] == "Robot Framework Dashboard Server - Team A"


def test_admin_page_without_teams_has_no_team():
    html = ApiServer("127.0.0.1", 8543, "", "", False)._get_admin_page()
    assert "<title>Admin Page</title>" in html
    assert 'id="teamTitle"' not in html


def test_server_credentials_apply_to_every_team(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    servers = [_team_server(team, user="u", password="p") for team in (TEAM_A, TEAM_B)]
    client = TestClient(TeamsServer(servers).asgi_app)
    for team in ("team-a", "team-b"):
        assert client.get(f"/{team}/admin").status_code == 401
        assert client.get(f"/{team}/admin", auth=("u", "p")).status_code == 200
        assert client.post(f"/{team}/refresh-dashboard").status_code == 401


def test_teams_below_a_basepath(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    client = TestClient(TeamsServer([_team_server(TEAM_A), _team_server(TEAM_B)], "/dashboards").asgi_app)
    assert 'href="team-a/"' in client.get("/dashboards/").text
    assert client.get("/dashboards/team-a/get-outputs").json() == []
    assert client.get("/team-a/").status_code == 404
    for path, location in (("/", "/dashboards/"), ("/dashboards", "/dashboards/"), ("/dashboards/team-a", "/dashboards/team-a/")):
        assert client.get(path, follow_redirects=False).headers["location"] == location
