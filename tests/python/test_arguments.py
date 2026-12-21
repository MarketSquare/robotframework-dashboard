import argparse
import pytest
from robotframework_dashboard.arguments import dotdict, ArgumentParser


def test_dotdict_attribute_access():
    d = dotdict({"key": "value"})
    assert d.key == "value"


def test_dotdict_missing_key_returns_none():
    d = dotdict()
    assert d.missing_key is None


def test_dotdict_set_via_attribute():
    d = dotdict()
    d.key = "value"
    assert d["key"] == "value"


def test_dotdict_delete_via_attribute():
    d = dotdict({"key": "value"})
    del d.key
    assert "key" not in d


def test_dotdict_nested():
    d = dotdict({"outer": dotdict({"inner": 42})})
    assert d.outer.inner == 42


def test_normalize_bool_lowercase_true():
    assert ArgumentParser()._normalize_bool("true", "test") is True


def test_normalize_bool_uppercase_true():
    assert ArgumentParser()._normalize_bool("True", "test") is True


def test_normalize_bool_lowercase_false():
    assert ArgumentParser()._normalize_bool("false", "test") is False


def test_normalize_bool_uppercase_false():
    assert ArgumentParser()._normalize_bool("False", "test") is False


def test_normalize_bool_python_true():
    assert ArgumentParser()._normalize_bool(True, "test") is True


def test_normalize_bool_python_false():
    assert ArgumentParser()._normalize_bool(False, "test") is False


def test_normalize_bool_invalid_exits():
    with pytest.raises(SystemExit):
        ArgumentParser()._normalize_bool("maybe", "test")


def test_normalize_bool_empty_string_exits():
    with pytest.raises(SystemExit):
        ArgumentParser()._normalize_bool("", "test")


def test_normalize_bool_numeric_exits():
    with pytest.raises(SystemExit):
        ArgumentParser()._normalize_bool("1", "test")


def test_check_project_version_no_tags_ok():
    args = argparse.Namespace(project_version=None)
    # must not raise or exit
    ArgumentParser()._check_project_version_usage(["dev", "prod"], args)


def test_check_project_version_one_version_tag_ok():
    args = argparse.Namespace(project_version=None)
    ArgumentParser()._check_project_version_usage(["version_1.0", "dev"], args)


def test_check_project_version_two_version_tags_exits():
    args = argparse.Namespace(project_version=None)
    with pytest.raises(SystemExit) as exc_info:
        ArgumentParser()._check_project_version_usage(["version_1.0", "version_2.0"], args)
    assert exc_info.value.code == 1


def test_check_project_version_mixed_tag_and_arg_exits():
    args = argparse.Namespace(project_version="1.0")
    with pytest.raises(SystemExit) as exc_info:
        ArgumentParser()._check_project_version_usage(["version_1.0", "dev"], args)
    assert exc_info.value.code == 2


def test_check_project_version_empty_tags_ok():
    args = argparse.Namespace(project_version=None)
    ArgumentParser()._check_project_version_usage([], args)


def test_check_project_version_project_version_without_tag_ok():
    args = argparse.Namespace(project_version="2.0")
    ArgumentParser()._check_project_version_usage(["dev", "prod"], args)


def _make_namespace(**kwargs):
    """Create an argparse.Namespace with sane defaults for _process_arguments tests."""
    defaults = {
        "version": False,
        "outputpath": None,
        "outputfolderpath": None,
        "project_version": None,
        "timezone": None,
        "removeruns": None,
        "generatedashboard": True,
        "listruns": True,
        "offlinedependencies": False,
        "uselogs": False,
        "forcejsonconfig": False,
        "novacuum": False,
        "noautoupdate": False,
        "messageconfig": None,
        "jsonconfig": None,
        "namedashboard": "",
        "databaseclass": None,
        "server": None,
        "quantity": None,
        "databasepath": "robot_results.db",
        "dashboardtitle": "",
        "ssl_certfile": None,
        "ssl_keyfile": None,
        "basepath": None,
        "teams": None,
        "protectdashboard": False,
        "uploadtoken": None,
        "hashpassword": False,
        "logurl": None,
        "custom_filters": None,
        "logremoved": None,
        "message_length": None,
    }
    defaults.update(kwargs)
    return argparse.Namespace(**defaults)


def test_process_arguments_version_flag_exits():
    args = _make_namespace(version=True)
    with pytest.raises(SystemExit):
        ArgumentParser()._process_arguments(args)


def test_process_arguments_defaults_returns_dotdict():
    args = _make_namespace()
    result = ArgumentParser()._process_arguments(args)
    assert isinstance(result, dotdict)
    assert result.database_path == "robot_results.db"
    assert result.outputs is None
    assert result.start_server is False
    assert result.generate_dashboard is True
    assert result.list_runs is True


def test_process_arguments_with_outputpath():
    args = _make_namespace(outputpath=[["path/to/output.xml"]])
    result = ArgumentParser()._process_arguments(args)
    assert result.outputs is not None
    assert len(result.outputs) == 1
    assert result.outputs[0][0] == "path/to/output.xml"
    assert result.outputs[0][1] == []


def test_process_arguments_with_outputpath_and_tags():
    args = _make_namespace(outputpath=[["path/to/output.xml:dev:prod"]])
    result = ArgumentParser()._process_arguments(args)
    assert result.outputs[0][1] == ["dev", "prod"]


def test_process_arguments_with_outputfolderpath():
    args = _make_namespace(outputfolderpath=[["results/"]])
    result = ArgumentParser()._process_arguments(args)
    assert result.output_folder_paths is not None
    assert result.output_folder_paths[0][0] == "results/"
    assert result.output_folder_paths[0][1] == []


def test_process_arguments_with_outputfolderpath_and_tags():
    args = _make_namespace(outputfolderpath=[["results/:prod:nightly"]])
    result = ArgumentParser()._process_arguments(args)
    assert result.output_folder_paths[0][1] == ["prod", "nightly"]


def test_process_arguments_with_removeruns():
    args = _make_namespace(removeruns=[["index=0,index=1"]])
    result = ArgumentParser()._process_arguments(args)
    assert result.remove_runs == ["index=0", "index=1"]


def test_remove_runs_passthrough_without_combination():
    # No tags -> nothing combined
    assert ArgumentParser()._process_remove_runs(["index=0", "limit=10"]) == [
        "index=0",
        "limit=10",
    ]


def test_remove_runs_tag_only_passthrough():
    # tags without a limit/age partner stay independent (full wipe)
    assert ArgumentParser()._process_remove_runs(["tag=dev"]) == ["tag=dev"]


def test_remove_runs_limit_and_tag_combined():
    assert ArgumentParser()._process_remove_runs(["limit=10", "tag=dev"]) == [
        "limit=10;tag=dev"
    ]


def test_remove_runs_age_and_tag_not_combined():
    assert ArgumentParser()._process_remove_runs(["age=10d", "tag=dev"]) == [
        "age=10d",
        "tag=dev",
    ]


def test_remove_runs_limit_and_multiple_tags_combined():
    assert ArgumentParser()._process_remove_runs(
        ["limit=10", "tag=dev", "tag=prod"]
    ) == ["limit=10;tag=dev;tag=prod"]


def test_remove_runs_combination_with_other_options_keeps_order():
    # independent ops first (in order), scoped combination last
    assert ArgumentParser()._process_remove_runs(
        ["index=0", "limit=10", "tag=dev"]
    ) == ["index=0", "limit=10;tag=dev"]


def test_remove_runs_multiple_limits_with_tag_errors(capsys):
    with pytest.raises(SystemExit) as exc:
        ArgumentParser()._process_remove_runs(["limit=10", "limit=5", "tag=dev"])
    assert exc.value.code == 3
    assert "Only one 'limit'" in capsys.readouterr().out


def test_remove_runs_emits_info_message(capsys):
    ArgumentParser()._process_remove_runs(["limit=10", "tag=dev"])
    out = capsys.readouterr().out
    assert "INFO: Combining 'limit' with 'tag(s)'" in out


def test_remove_runs_combination_via_process_arguments():
    args = _make_namespace(removeruns=[["limit=10,tag=dev"]])
    result = ArgumentParser()._process_arguments(args)
    assert result.remove_runs == ["limit=10;tag=dev"]


def test_process_arguments_with_messageconfig(tmp_path):
    msg_file = tmp_path / "messages.txt"
    msg_file.write_text("Template: ${name}\nLine 2\n")
    args = _make_namespace(messageconfig=str(msg_file))
    result = ArgumentParser()._process_arguments(args)
    assert len(result.message_config) == 2
    assert "Template: ${name}" in result.message_config[0]


def test_process_arguments_with_json_messageconfig(tmp_path):
    rules = (
        '[{"label": "Infrastructure down", "regex": "Failed to connect to .+ within"},'
        ' {"label": "Infrastructure down", "message": "Connection refused to ${host}"},'
        ' {"label": "Login timeout", "message": "Timeout *", "regex": "login"}]'
    )
    msg_file = tmp_path / "messages.JSON"
    msg_file.write_text(rules, encoding="utf-8")
    args = _make_namespace(messageconfig=str(msg_file))
    result = ArgumentParser()._process_arguments(args)
    assert result.message_config == [
        {"label": "Infrastructure down", "regex": "Failed to connect to .+ within"},
        {"label": "Infrastructure down", "message": "Connection refused to ${host}"},
        {"label": "Login timeout", "message": "Timeout *", "regex": "login"},
    ]


@pytest.mark.parametrize(
    "content, problem",
    [
        ('[{"label": "x", "regex": "a"', "is not valid JSON"),
        ('{"label": "x", "regex": "a"}', "must contain a list of rules"),
        ('["Timeout ${ms}"]', "rule 1 must be an object"),
        ('[{"label": "x", "regex": "a"}, {"regex": "b"}]', "rule 2 has no 'label'"),
        ('[{"label": "x"}]', "rule 1 needs a 'message' template or a 'regex'"),
        ('[{"label": "x", "pattern": "a"}]', "rule 1 has unknown key(s) pattern"),
        ('[{"label": "", "regex": "a"}]', "rule 1: 'label' must be a non-empty text"),
        ('[{"label": "x", "regex": 5}]', "rule 1: 'regex' must be a non-empty text"),
    ],
)
def test_process_arguments_with_invalid_json_messageconfig_exits(tmp_path, capsys, content, problem):
    msg_file = tmp_path / "messages.json"
    msg_file.write_text(content, encoding="utf-8")
    args = _make_namespace(messageconfig=str(msg_file))
    with pytest.raises(SystemExit) as exit_info:
        ArgumentParser()._process_arguments(args)
    assert exit_info.value.code == 1
    output = capsys.readouterr().out
    assert f"ERROR: --messageconfig '{msg_file}'" in output
    assert problem in output


def test_process_arguments_with_jsonconfig(tmp_path):
    config_file = tmp_path / "config.json"
    config_file.write_text('{"color": "red"}')
    args = _make_namespace(jsonconfig=str(config_file))
    result = ArgumentParser()._process_arguments(args)
    assert '{"color": "red"}' in result.json_config


def test_process_arguments_forcejsonconfig_without_jsonconfig_exits():
    args = _make_namespace(forcejsonconfig=True, jsonconfig=None)
    with pytest.raises(SystemExit):
        ArgumentParser()._process_arguments(args)


def test_process_arguments_dashboard_name_empty_generates_timestamped():
    args = _make_namespace(namedashboard="")
    result = ArgumentParser()._process_arguments(args)
    assert result.dashboard_name.startswith("robot_dashboard_")
    assert result.dashboard_name.endswith(".html")


def test_process_arguments_dashboard_name_no_extension():
    args = _make_namespace(namedashboard="my_dashboard")
    result = ArgumentParser()._process_arguments(args)
    assert result.dashboard_name == "my_dashboard.html"


def test_process_arguments_dashboard_name_with_html_extension():
    args = _make_namespace(namedashboard="my_dashboard.html")
    result = ArgumentParser()._process_arguments(args)
    assert result.dashboard_name == "my_dashboard.html"


def test_process_arguments_server_none():
    args = _make_namespace(server=None)
    result = ArgumentParser()._process_arguments(args)
    assert result.start_server is False


def test_process_arguments_server_default():
    args = _make_namespace(server="default")
    result = ArgumentParser()._process_arguments(args)
    assert result.start_server is True
    assert result.server_host == "127.0.0.1"
    assert result.server_port == 8543
    assert result.server_user == ""
    assert result.server_pass == ""


def test_process_arguments_server_default_with_credentials():
    args = _make_namespace(server="default:admin:secret")
    result = ArgumentParser()._process_arguments(args)
    assert result.start_server is True
    assert result.server_user == "admin"
    assert result.server_pass == "secret"


def test_process_arguments_server_custom_host_port():
    args = _make_namespace(server="0.0.0.0:8080")
    result = ArgumentParser()._process_arguments(args)
    assert result.start_server is True
    assert result.server_host == "0.0.0.0"
    assert result.server_port == 8080


def test_process_arguments_server_custom_all():
    args = _make_namespace(server="0.0.0.0:8080:admin:secret")
    result = ArgumentParser()._process_arguments(args)
    assert result.start_server is True
    assert result.server_host == "0.0.0.0"
    assert result.server_port == 8080
    assert result.server_user == "admin"
    assert result.server_pass == "secret"


def test_process_arguments_quantity_default():
    args = _make_namespace(quantity=None)
    result = ArgumentParser()._process_arguments(args)
    assert result.quantity == 20


def test_process_arguments_quantity_custom():
    args = _make_namespace(quantity="50")
    result = ArgumentParser()._process_arguments(args)
    assert int(result.quantity) == 50


def test_process_arguments_message_length_default():
    result = ArgumentParser()._process_arguments(_make_namespace())
    assert result.message_length == 1000


def test_process_arguments_message_length_custom():
    result = ArgumentParser()._process_arguments(_make_namespace(message_length="5000"))
    assert result.message_length == 5000


def test_process_arguments_message_length_zero_means_unlimited():
    result = ArgumentParser()._process_arguments(_make_namespace(message_length="0"))
    assert result.message_length == 0


@pytest.mark.parametrize("value", ["-1", "abc", "1.5"])
def test_process_arguments_message_length_invalid_exits(value, capsys):
    with pytest.raises(SystemExit):
        ArgumentParser()._process_arguments(_make_namespace(message_length=value))
    assert "--messagelength must be a whole number of at least 0" in capsys.readouterr().out


def test_process_arguments_timezone_provided():
    args = _make_namespace(timezone="+02:00")
    result = ArgumentParser()._process_arguments(args)
    assert result.timezone == "+02:00"


def test_process_arguments_timezone_auto_detected():
    import re
    args = _make_namespace(timezone=None)
    result = ArgumentParser()._process_arguments(args)
    assert re.match(r"^[+-]\d{2}:\d{2}$", result.timezone)


def test_process_arguments_databaseclass_none():
    args = _make_namespace(databaseclass=None)
    result = ArgumentParser()._process_arguments(args)
    assert result.database_class is None


def test_process_arguments_databaseclass_not_exists_raises(tmp_path):
    nonexistent = tmp_path / "nonexistent" / "db.py"
    args = _make_namespace(databaseclass=str(nonexistent))
    with pytest.raises(SystemExit):
        ArgumentParser()._process_arguments(args)


def test_process_arguments_databaseclass_valid(tmp_path):
    db_class = tmp_path / "mydb.py"
    db_class.write_text("# placeholder")
    args = _make_namespace(databaseclass=str(db_class))
    result = ArgumentParser()._process_arguments(args)
    assert result.database_class is not None


def test_process_arguments_returns_all_keys():
    args = _make_namespace()
    result = ArgumentParser()._process_arguments(args)
    expected_keys = {
        "outputs", "output_folder_paths", "database_path", "generate_dashboard",
        "dashboard_name", "generation_datetime", "list_runs", "remove_runs",
        "dashboard_title", "database_class", "start_server", "server_host",
        "server_port", "server_user", "server_pass", "json_config",
        "message_config", "quantity", "use_logs", "offline_dependencies",
        "force_json_config", "project_version", "no_vacuum", "timezone",
        "no_autoupdate", "ssl_certfile", "ssl_keyfile", "log_url",
        "message_length", "basepath", "teams",
    }
    for key in expected_keys:
        assert key in result, f"Missing key: {key}"


def test_process_arguments_basepath_defaults_to_the_root():
    result = ArgumentParser()._process_arguments(_make_namespace())
    assert result.basepath == ""


@pytest.mark.parametrize("value, expected", [("/dashboards", "/dashboards"), ("dashboards/", "/dashboards"), ("/", "")])
def test_process_arguments_basepath_is_normalized(value, expected):
    result = ArgumentParser()._process_arguments(_make_namespace(server="default", basepath=value))
    assert result.basepath == expected


def test_process_arguments_invalid_basepath_exits(capsys):
    with pytest.raises(SystemExit) as exc:
        ArgumentParser()._process_arguments(_make_namespace(server="default", basepath="/a/../b"))
    assert exc.value.code == 1
    assert "ERROR: --basepath" in capsys.readouterr().out


def test_process_arguments_basepath_without_server_warns(capsys):
    ArgumentParser()._process_arguments(_make_namespace(basepath="/dashboards"))
    assert "'--basepath' was provided without '--server'" in capsys.readouterr().out


def test_process_arguments_basepath_with_server_does_not_warn(capsys):
    ArgumentParser()._process_arguments(_make_namespace(server="default", basepath="/dashboards"))
    assert "--basepath" not in capsys.readouterr().out


@pytest.fixture
def teams_file(tmp_path):
    path = tmp_path / "teams.json"
    path.write_text('{"teams": {"team-a": {"title": "Team A"}, "team-b": {}}}', encoding="utf-8")
    return str(path)


def test_process_arguments_teams_defaults_to_no_teams():
    result = ArgumentParser()._process_arguments(_make_namespace(server="default"))
    assert result.teams == []
    assert result.database_path == "robot_results.db"


def test_process_arguments_teams_are_loaded_with_the_database_path_as_given(teams_file):
    args = _make_namespace(server="default", teams=teams_file, databasepath="data/{team}.db")
    result = ArgumentParser()._process_arguments(args)
    assert [team.name for team in result.teams] == ["team-a", "team-b"]
    assert result.database_path == "data/{team}.db"


def test_process_arguments_teams_get_a_default_database_path_per_team(teams_file):
    result = ArgumentParser()._process_arguments(_make_namespace(server="default", teams=teams_file))
    assert result.database_path == "robot_results_{team}.db"


@pytest.mark.parametrize(
    "kwargs, problem",
    [
        ({"server": None}, "without '--server'"),
        ({"databasepath": "results.db"}, "needs a '{team}' placeholder"),
        ({"outputpath": [["output.xml"]]}, "can't be combined with '-o', '-f' or '-r'"),
        ({"outputfolderpath": [["results"]]}, "can't be combined with '-o', '-f' or '-r'"),
        ({"removeruns": [["index=0"]]}, "can't be combined with '-o', '-f' or '-r'"),
        ({"teams": "missing.json"}, "'missing.json' can't be read"),
    ],
)
def test_process_arguments_teams_errors_exit(teams_file, capsys, kwargs, problem):
    args = _make_namespace(**{"server": "default", "teams": teams_file, **kwargs})
    with pytest.raises(SystemExit) as exc:
        ArgumentParser()._process_arguments(args)
    assert exc.value.code == 1
    output = capsys.readouterr().out
    assert "ERROR: --teams" in output
    assert problem in output


def test_process_arguments_ssl_defaults_none():
    args = _make_namespace()
    result = ArgumentParser()._process_arguments(args)
    assert result.ssl_certfile is None
    assert result.ssl_keyfile is None


def test_process_arguments_ssl_certfile_without_keyfile_exits(capsys):
    args = _make_namespace(ssl_certfile="cert.pem", ssl_keyfile=None)
    with pytest.raises(SystemExit):
        ArgumentParser()._process_arguments(args)
    captured = capsys.readouterr()
    assert "ssl-certfile" in captured.out.lower() or "ssl_certfile" in captured.out.lower()


def test_process_arguments_ssl_keyfile_without_certfile_exits(capsys):
    args = _make_namespace(ssl_certfile=None, ssl_keyfile="key.pem")
    with pytest.raises(SystemExit):
        ArgumentParser()._process_arguments(args)
    captured = capsys.readouterr()
    assert "ssl-keyfile" in captured.out.lower() or "ssl_keyfile" in captured.out.lower()


def test_process_arguments_ssl_certfile_not_exists_exits(tmp_path, capsys):
    args = _make_namespace(ssl_certfile=str(tmp_path / "missing.pem"), ssl_keyfile="key.pem")
    with pytest.raises(SystemExit):
        ArgumentParser()._process_arguments(args)
    captured = capsys.readouterr()
    assert "ssl-certfile" in captured.out.lower() or "ssl_certfile" in captured.out.lower()


def test_process_arguments_ssl_keyfile_not_exists_exits(tmp_path, capsys):
    cert_file = tmp_path / "cert.pem"
    cert_file.write_text("cert")
    args = _make_namespace(ssl_certfile=str(cert_file), ssl_keyfile=str(tmp_path / "missing.pem"))
    with pytest.raises(SystemExit):
        ArgumentParser()._process_arguments(args)
    captured = capsys.readouterr()
    assert "ssl-keyfile" in captured.out.lower() or "ssl_keyfile" in captured.out.lower()


def test_process_arguments_ssl_certfile_and_keyfile_valid(tmp_path):
    cert_file = tmp_path / "cert.pem"
    key_file = tmp_path / "key.pem"
    cert_file.write_text("cert")
    key_file.write_text("key")
    args = _make_namespace(ssl_certfile=str(cert_file), ssl_keyfile=str(key_file))
    result = ArgumentParser()._process_arguments(args)
    assert result.ssl_certfile == str(cert_file)
    assert result.ssl_keyfile == str(key_file)


def test_get_arguments_minimal_argv():
    """Exercises _parse_arguments() to cover all parser.add_argument() setup."""
    from unittest.mock import patch
    with patch("sys.argv", ["robotdashboard"]):
        result = ArgumentParser().get_arguments()
    assert result.database_path == "robot_results.db"
    assert result.outputs is None
    assert result.start_server is False


def test_get_arguments_with_output_flag():
    from unittest.mock import patch
    with patch("sys.argv", ["robotdashboard", "-o", "results/output.xml"]):
        result = ArgumentParser().get_arguments()
    assert result.outputs is not None
    assert len(result.outputs) == 1


def test_get_arguments_exception_calls_exit():
    """Ensure get_arguments handles exceptions from _process_arguments gracefully."""
    from unittest.mock import patch
    # --forcejsonconfig without --jsonconfig triggers exit via _process_arguments
    with patch("sys.argv", ["robotdashboard", "--forcejsonconfig", "true"]):
        with pytest.raises(SystemExit):
            ArgumentParser().get_arguments()


def test_get_arguments_parse_exception_prints_error(capsys):
    """When _parse_arguments raises Exception the except block prints error and exits."""
    from unittest.mock import patch
    parser = ArgumentParser()
    with patch.object(parser, "_parse_arguments", side_effect=Exception("bad parse")):
        with pytest.raises(SystemExit):
            parser.get_arguments()
    captured = capsys.readouterr()
    assert "ERROR" in captured.out
    assert "bad parse" in captured.out


def test_check_argument_warnings_logurl_no_outputs(capsys):
    args = _make_namespace(logurl="https://ci.example.com/log.html")
    result = ArgumentParser()._process_arguments(args)
    captured = capsys.readouterr()
    assert "logurl" in captured.out.lower() or "log" in captured.out.lower()
    assert result.log_url == "https://ci.example.com/log.html"


def test_check_argument_warnings_logurl_without_uselogs(capsys):
    args = _make_namespace(logurl="https://ci.example.com/log.html", uselogs=False,
                           outputpath=[["path/to/output.xml"]])
    result = ArgumentParser()._process_arguments(args)
    captured = capsys.readouterr()
    assert "uselogs" in captured.out.lower() or "logurl" in captured.out.lower()


def test_check_argument_warnings_noautoupdate_without_server(capsys):
    args = _make_namespace(noautoupdate=True, server=None)
    ArgumentParser()._process_arguments(args)
    captured = capsys.readouterr()
    assert "noautoupdate" in captured.out.lower()


def test_check_argument_warnings_project_version_no_outputs(capsys):
    args = _make_namespace(project_version="1.0")
    ArgumentParser()._process_arguments(args)
    captured = capsys.readouterr()
    assert "projectversion" in captured.out.lower()


def test_check_argument_warnings_no_dashboard_offline_title_quantity(capsys):
    args = _make_namespace(
        generatedashboard=False,
        offlinedependencies=True,
        dashboardtitle="My Title",
        quantity="10",
    )
    ArgumentParser()._process_arguments(args)
    captured = capsys.readouterr()
    assert "offlinedependencies" in captured.out.lower()
    assert "dashboardtitle" in captured.out.lower()
    assert "quantity" in captured.out.lower()


def test_check_argument_errors_logurl_no_placeholder_multiple_outputs_exits(capsys):
    args = _make_namespace(
        logurl="https://ci.example.com/log.html",
        outputpath=[["path/to/output1.xml"], ["path/to/output2.xml"]],
    )
    with pytest.raises(SystemExit):
        ArgumentParser()._process_arguments(args)
    captured = capsys.readouterr()
    assert "logurl" in captured.out.lower()


def test_get_arguments_multiple_values_after_one_flag_are_all_used():
    from unittest.mock import patch
    argv = ["robotdashboard", "-o", "a.xml:dev", "b.xml", "-o", "c.xml", "-f", "x/", "y/:prod", "-r", "index=0", "alias=x"]
    with patch("sys.argv", argv):
        result = ArgumentParser().get_arguments()
    assert result.outputs == [["a.xml", ["dev"]], ["b.xml", []], ["c.xml", []]]
    assert result.output_folder_paths == [["x/", []], ["y/", ["prod"]]]
    assert result.remove_runs == ["index=0", "alias=x"]


def test_get_arguments_flag_without_value_is_ignored_with_warning(capsys):
    from unittest.mock import patch
    with patch("sys.argv", ["robotdashboard", "-o", "-o", "a.xml"]):
        result = ArgumentParser().get_arguments()
    assert result.outputs == [["a.xml", []]]
    assert "--outputpath was provided without a value" in capsys.readouterr().out


@pytest.mark.parametrize(
    "value, expected",
    [
        ("output.xml", ("output.xml", [])),
        ("output.xml:dev:prod", ("output.xml", ["dev", "prod"])),
        ("C:/results/output.xml:dev", ("C:/results/output.xml", ["dev"])),
        (r"C:\results\output.xml:dev", (r"C:\results\output.xml", ["dev"])),
    ],
)
def test_split_path_and_tags(value, expected):
    assert ArgumentParser()._split_path_and_tags(value) == expected


@pytest.mark.parametrize(
    "kwargs",
    [
        {"forcejsonconfig": True},
        {"databaseclass": "does_not_exist.py"},
        {"ssl_certfile": "cert.pem"},
        {"quantity": "0"},
        {"timezone": "2"},
    ],
)
def test_process_arguments_errors_exit_with_code_1(kwargs):
    args = _make_namespace(**kwargs)
    with pytest.raises(SystemExit) as exc_info:
        ArgumentParser()._process_arguments(args)
    assert exc_info.value.code == 1


def test_get_arguments_parse_exception_exits_with_code_1():
    from unittest.mock import patch
    parser = ArgumentParser()
    with patch.object(parser, "_parse_arguments", side_effect=Exception("bad parse")):
        with pytest.raises(SystemExit) as exc_info:
            parser.get_arguments()
    assert exc_info.value.code == 1


def test_normalize_bool_invalid_exits_with_code_1():
    with pytest.raises(SystemExit) as exc_info:
        ArgumentParser()._normalize_bool("maybe", "test")
    assert exc_info.value.code == 1


def test_process_arguments_quantity_is_an_int():
    result = ArgumentParser()._process_arguments(_make_namespace(quantity="25"))
    assert result.quantity == 25


@pytest.mark.parametrize("timezone", ["2", "+2:00", "02:00", "+02:00:00", "UTC"])
def test_process_arguments_invalid_timezone_exits(timezone, capsys):
    with pytest.raises(SystemExit):
        ArgumentParser()._process_arguments(_make_namespace(timezone=timezone))
    assert "--timezone" in capsys.readouterr().out


def test_process_arguments_reads_config_files_as_utf8(tmp_path):
    msg_file = tmp_path / "messages.txt"
    msg_file.write_bytes("Fout in stap ${step}: é ü ✓\n".encode("utf-8"))
    config_file = tmp_path / "config.json"
    config_file.write_bytes('{"title": "Résultats ✓"}'.encode("utf-8"))
    args = _make_namespace(messageconfig=str(msg_file), jsonconfig=str(config_file))
    result = ArgumentParser()._process_arguments(args)
    assert result.message_config == ["Fout in stap ${step}: é ü ✓"]
    assert "Résultats ✓" in result.json_config


@pytest.mark.parametrize("server", ["default:admin:géheim", "127.0.0.1:8543:ädmin:secret"])
def test_process_arguments_non_ascii_server_credentials_exit(server, capsys):
    with pytest.raises(SystemExit) as exc_info:
        ArgumentParser()._process_arguments(_make_namespace(server=server))
    assert exc_info.value.code == 1
    assert "ASCII" in capsys.readouterr().out


def test_process_arguments_invalid_jsonconfig_exits(tmp_path, capsys):
    config_file = tmp_path / "config.json"
    config_file.write_text('{"color": "red",}', encoding="utf-8")
    with pytest.raises(SystemExit) as exc_info:
        ArgumentParser()._process_arguments(_make_namespace(jsonconfig=str(config_file)))
    assert exc_info.value.code == 1
    assert "is not valid JSON" in capsys.readouterr().out


@pytest.mark.parametrize(
    "value, expected",
    [
        ("default", (None, None, "", "")),
        ("default:admin:secret", (None, None, "admin", "secret")),
        ("default:admin:se:cr:et", (None, None, "admin", "se:cr:et")),
        ("0.0.0.0:8080", ("0.0.0.0", 8080, "", "")),
        ("0.0.0.0:8080:admin:pa:ss", ("0.0.0.0", 8080, "admin", "pa:ss")),
        ("[::1]:8543", ("::1", 8543, "", "")),
        ("[2001:db8::1]:8543:admin:secret", ("2001:db8::1", 8543, "admin", "secret")),
    ],
)
def test_parse_server(value, expected):
    assert ArgumentParser()._parse_server(value) == expected


@pytest.mark.parametrize("value", ["0.0.0.0", "[::1]", "localhost:abc"])
def test_parse_server_without_valid_port_raises(value):
    with pytest.raises(ValueError):
        ArgumentParser()._parse_server(value)


def test_process_arguments_server_credentials_from_environment(monkeypatch):
    monkeypatch.setenv("ROBOTDASHBOARD_SERVER_USER", "env_user")
    monkeypatch.setenv("ROBOTDASHBOARD_SERVER_PASSWORD", "env:pass")
    result = ArgumentParser()._process_arguments(_make_namespace(server="0.0.0.0:8080"))
    assert (result.server_host, result.server_port) == ("0.0.0.0", 8080)
    assert (result.server_user, result.server_pass) == ("env_user", "env:pass")


def test_process_arguments_server_credentials_on_cli_win_over_environment(monkeypatch):
    monkeypatch.setenv("ROBOTDASHBOARD_SERVER_USER", "env_user")
    monkeypatch.setenv("ROBOTDASHBOARD_SERVER_PASSWORD", "env_pass")
    result = ArgumentParser()._process_arguments(_make_namespace(server="default:cli_user:cli_pass"))
    assert (result.server_user, result.server_pass) == ("cli_user", "cli_pass")


def test_process_arguments_environment_credentials_unused_without_server(monkeypatch):
    monkeypatch.setenv("ROBOTDASHBOARD_SERVER_USER", "env_user")
    monkeypatch.setenv("ROBOTDASHBOARD_SERVER_PASSWORD", "env_pass")
    result = ArgumentParser()._process_arguments(_make_namespace())
    assert (result.server_user, result.server_pass) == ("", "")
