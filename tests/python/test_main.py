import pytest
from datetime import datetime
from unittest.mock import patch, MagicMock

from robotframework_dashboard.arguments import LogRemovedConfig, dotdict
from robotframework_dashboard.main import main
from robotframework_dashboard.teams import Team


def _make_mock_args(**kwargs):
    """Build a dotdict that mimics the output of ArgumentParser().get_arguments()."""
    defaults = dict(
        outputs=None,
        output_folder_paths=None,
        database_path="test.db",
        generate_dashboard=False,
        dashboard_name="test_dashboard.html",
        generation_datetime=datetime(2025, 1, 1),
        list_runs=False,
        remove_runs=None,
        dashboard_title="",
        database_class=None,
        start_server=False,
        server_host="127.0.0.1",
        server_port=8543,
        server_user="",
        server_pass="",
        json_config="",
        message_config=[],
        quantity=20,
        use_logs=False,
        offline_dependencies=False,
        force_json_config=False,
        project_version=None,
        no_vacuum=True,
        timezone="+00:00",
        no_autoupdate=False,
    )
    defaults.update(kwargs)
    return dotdict(defaults)


def test_main_normal_run_calls_all_steps():
    """main() without server should call all pipeline steps on RobotDashboard."""
    mock_args = _make_mock_args()

    with patch("robotframework_dashboard.main.ArgumentParser") as MockParser:
        MockParser.return_value.get_arguments.return_value = mock_args
        with patch("robotframework_dashboard.main.RobotDashboard") as MockDashboard:
            mock_rd = MagicMock()
            MockDashboard.return_value = mock_rd

            main()
    mock_rd.process_outputs.assert_called_once_with(
        output_file_info_list=None,
        output_folder_configs=None,
    )
    mock_rd.print_runs.assert_called_once()
    mock_rd.remove_outputs.assert_called_once_with(remove_runs=None)
    mock_rd.create_dashboard.assert_called_once()


def test_main_with_server_starts_api_server():
    """main() with start_server=True should create and run the ApiServer."""
    mock_args = _make_mock_args(start_server=True)

    with patch("robotframework_dashboard.main.ArgumentParser") as MockParser:
        MockParser.return_value.get_arguments.return_value = mock_args
        with patch("robotframework_dashboard.main.RobotDashboard") as MockDashboard:
            mock_rd = MagicMock()
            MockDashboard.return_value = mock_rd

            import robotframework_dashboard.server as server_module
            with patch.object(server_module, "ApiServer") as MockApiServer:
                mock_server = MagicMock()
                MockApiServer.return_value = mock_server

                main()

    mock_server.set_robotdashboard.assert_called_once_with(mock_rd)
    mock_server.run.assert_called_once()


def test_main_with_server_passes_the_basepath():
    mock_args = _make_mock_args(start_server=True, basepath="/dashboards")
    with patch("robotframework_dashboard.main.ArgumentParser") as MockParser:
        MockParser.return_value.get_arguments.return_value = mock_args
        with patch("robotframework_dashboard.main.RobotDashboard"):
            import robotframework_dashboard.server as server_module
            with patch.object(server_module, "ApiServer") as MockApiServer:
                main()
    assert MockApiServer.call_args.args[-4:-2] == ("/dashboards", None)


def test_main_with_teams_prepares_a_separate_dashboard_per_team(tmp_path, monkeypatch):
    """Every team gets its own database path, removed runs log, title and dashboard file"""
    monkeypatch.chdir(tmp_path)
    teams = [Team("team-a", "Team A"), Team("team-b", "team-b")]
    mock_args = _make_mock_args(
        start_server=True,
        teams=teams,
        basepath="/dashboards",
        database_path="data/{team}.db",
        log_removed=LogRemovedConfig(types=["all"], path="removed_{team}.jsonl"),
    )
    with patch("robotframework_dashboard.main.ArgumentParser") as MockParser:
        MockParser.return_value.get_arguments.return_value = mock_args
        import robotframework_dashboard.server_teams as server_teams
        with patch.object(server_teams, "TeamsServer") as MockTeamsServer:
            main()
    team_servers, basepath = MockTeamsServer.call_args.args
    MockTeamsServer.return_value.run.assert_called_once()
    assert basepath == "/dashboards"
    dashboards = [server.robotdashboard for server in team_servers]
    assert [server.team for server in team_servers] == teams
    assert [server.basepath for server in team_servers] == ["", ""]
    assert [rd.database_path for rd in dashboards] == ["data/team-a.db", "data/team-b.db"]
    assert [rd.log_removed.path for rd in dashboards] == ["removed_team-a.jsonl", "removed_team-b.jsonl"]
    assert [rd.dashboard_title for rd in dashboards] == [
        "Robot Framework Dashboard - Team A", "Robot Framework Dashboard - team-b"
    ]
    assert (tmp_path / "data" / "team-a.db").exists()
    assert "<title>Robot Framework Dashboard - Team A</title>" in (
        tmp_path / "robot_dashboards" / "team-a.html"
    ).read_text(encoding="utf-8")
    assert (tmp_path / "robot_dashboards" / "team-b.html").exists()


def test_main_with_server_missing_deps_exits(capsys):
    """main() with start_server=True but missing server deps prints error and exits."""
    mock_args = _make_mock_args(start_server=True)
    import builtins
    original_import = builtins.__import__

    def failing_import(name, *args, **kwargs):
        if name == "python_multipart":
            raise ModuleNotFoundError(f"No module named '{name}'")
        return original_import(name, *args, **kwargs)

    with patch("robotframework_dashboard.main.ArgumentParser") as MockParser:
        MockParser.return_value.get_arguments.return_value = mock_args
        with patch("robotframework_dashboard.main.RobotDashboard"):
            with patch("builtins.__import__", side_effect=failing_import):
                with pytest.raises(SystemExit):
                    main()
    captured = capsys.readouterr()
    assert "ERROR" in captured.out
