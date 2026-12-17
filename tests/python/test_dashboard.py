import json
import re
import zlib
import base64
import pytest
from robotframework_dashboard.dashboard import DashboardGenerator

EMBEDDED_PAYLOAD_ORDER = ["runs", "run_details_index"]


def _decode(payload):
    return json.loads(zlib.decompress(base64.b64decode(payload)))


def _expand_rows(encoded, columns):
    """The Python side of expand_rows() in js/run_details.js"""
    if "o" in encoded:
        return encoded["o"]
    varying = [column for column in columns if column not in encoded["c"]]
    return [{column: encoded["c"][column] if column in encoded["c"] else values[varying.index(column)]
             for column in columns} for values in encoded["r"]]


def _embedded_payload(content, name):
    """Decode one embedded dataset: runs and the index from the main script (in the order
    load_data() in data.js decodes them), the detail rows from the per-run chunk tags."""
    payloads = re.findall(r'decode_and_decompress\("([^"]+)"\)', content)
    assert len(payloads) == len(EMBEDDED_PAYLOAD_ORDER), "data payloads not found in dashboard"
    if name in EMBEDDED_PAYLOAD_ORDER:
        return _decode(payloads[EMBEDDED_PAYLOAD_ORDER.index(name)])
    index = _decode(payloads[EMBEDDED_PAYLOAD_ORDER.index("run_details_index")])
    chunks = [payload for script in re.findall(r'<script>runDetailPayloads\.push\(([^)]*)\);</script>', content)
              for payload in json.loads(f"[{script}]")]
    assert len(chunks) == len(index["runs"])
    rows = []
    for payload in chunks:
        encoded = _decode(payload).get(name)
        if encoded:
            rows.extend(_expand_rows(encoded, index["columns"][name]))
    return rows


def test_compress_and_encode_returns_string():
    result = DashboardGenerator()._compress_and_encode({"key": "value"})
    assert isinstance(result, str)


def test_compress_and_encode_round_trip_list():
    obj = [{"run_start": "2025-01-01", "name": "Test", "total": 10}]
    encoded = DashboardGenerator()._compress_and_encode(obj)
    decoded = json.loads(zlib.decompress(base64.b64decode(encoded)))
    assert decoded == obj


def test_compress_and_encode_round_trip_dict():
    obj = {"runs": [1, 2, 3], "tests": [{"name": "a"}]}
    encoded = DashboardGenerator()._compress_and_encode(obj)
    decoded = json.loads(zlib.decompress(base64.b64decode(encoded)))
    assert decoded == obj


def test_compress_and_encode_empty_list():
    encoded = DashboardGenerator()._compress_and_encode([])
    decoded = json.loads(zlib.decompress(base64.b64decode(encoded)))
    assert decoded == []


def test_compress_and_encode_empty_dict():
    encoded = DashboardGenerator()._compress_and_encode({})
    decoded = json.loads(zlib.decompress(base64.b64decode(encoded)))
    assert decoded == {}


def test_compress_and_encode_is_deterministic():
    obj = {"key": "value", "number": 42}
    gen = DashboardGenerator()
    assert gen._compress_and_encode(obj) == gen._compress_and_encode(obj)


def test_compress_and_encode_unicode():
    obj = {"name": "Ünïcödé tëst"}
    encoded = DashboardGenerator()._compress_and_encode(obj)
    decoded = json.loads(zlib.decompress(base64.b64decode(encoded)))
    assert decoded == obj


def test_minify_text_removes_blank_lines():
    text = "line1\n\nline2\n\nline3\n"
    result = DashboardGenerator()._minify_text(text)
    assert result == "line1\nline2\nline3"


def test_minify_text_removes_whitespace_only_lines():
    text = "line1\n   \nline2"
    result = DashboardGenerator()._minify_text(text)
    assert result == "line1\nline2"


def test_minify_text_strips_indentation():
    text = "  indented\n  line"
    result = DashboardGenerator()._minify_text(text)
    assert result == "indented\nline"


def test_minify_text_empty_input():
    result = DashboardGenerator()._minify_text("")
    assert result == ""


def test_minify_text_all_blank_lines():
    result = DashboardGenerator()._minify_text("\n\n\n")
    assert result == ""


def test_minify_text_single_line_unchanged():
    result = DashboardGenerator()._minify_text("hello")
    assert result == "hello"


def test_minify_text_no_trailing_newline():
    result = DashboardGenerator()._minify_text("a\nb\n")
    assert not result.endswith("\n")


from datetime import datetime
from pathlib import Path

_EMPTY_DATA = {"runs": [], "suites": [], "tests": [], "keywords": []}


def _call_generate(tmp_path, **kwargs):
    """Helper that calls generate_dashboard with sensible defaults."""
    output = tmp_path / "dashboard.html"
    defaults = dict(
        name_dashboard=str(output),
        data=_EMPTY_DATA,
        generation_datetime=datetime(2025, 1, 1, 12, 0, 0),
        dashboard_title="",
        server=False,
        json_config=None,
        message_config=[],
        quantity=20,
        use_logs=False,
        offline=False,
        force_json_config=False,
        no_autoupdate=False,
    )
    defaults.update(kwargs)
    DashboardGenerator().generate_dashboard(**defaults)
    return output


def test_generate_dashboard_creates_file(tmp_path):
    output = _call_generate(tmp_path)
    assert output.exists()
    assert output.stat().st_size > 0


def test_generate_dashboard_custom_title(tmp_path):
    output = _call_generate(tmp_path, dashboard_title="My Custom Dashboard")
    content = output.read_text(encoding="utf-8")
    assert "My Custom Dashboard" in content


def test_generate_dashboard_default_title_uses_datetime(tmp_path):
    output = _call_generate(tmp_path, dashboard_title="")
    content = output.read_text(encoding="utf-8")
    assert "2025-01-01" in content


def test_generate_dashboard_server_mode(tmp_path):
    output = _call_generate(tmp_path, server=True)
    content = output.read_text(encoding="utf-8")
    assert "true" in content


def test_generate_dashboard_no_server_mode(tmp_path):
    output = _call_generate(tmp_path, server=False)
    content = output.read_text(encoding="utf-8")
    assert "false" in content


def test_generate_dashboard_with_message_config(tmp_path):
    output = _call_generate(tmp_path, message_config=["Template: ${name}", "Alert: ${value}"])
    content = output.read_text(encoding="utf-8")
    assert "Template" in content


def test_generate_dashboard_message_config_with_quotes(tmp_path):
    # quotes in a pattern must survive the round trip through the JS string literal
    patterns = ["Page '${url}' failed", 'Element "${sel}" not found', "back\\slash"]
    output = _call_generate(tmp_path, message_config=patterns)
    content = output.read_text(encoding="utf-8")
    match = re.search(r"var message_config = '(.*?)'\n", content)
    assert match, "message_config literal not found"
    js_literal = match.group(1)
    # undo the JS single-quote string escaping, then the JSON encoding
    decoded = js_literal.replace("\\'", "'").replace("\\\\", "\\")
    assert json.loads(decoded) == patterns


def test_generate_dashboard_with_json_config(tmp_path):
    output = _call_generate(tmp_path, json_config='{"theme": "dark"}')
    content = output.read_text(encoding="utf-8")
    assert "dark" in content


def test_generate_dashboard_use_logs_true(tmp_path):
    output = _call_generate(tmp_path, use_logs=True)
    content = output.read_text(encoding="utf-8")
    assert "true" in content


def test_generate_dashboard_empty_runs_prints_warning(tmp_path, capsys):
    _call_generate(tmp_path, data=_EMPTY_DATA)
    captured = capsys.readouterr()
    assert "WARNING" in captured.out


def test_generate_dashboard_subdirectory_created(tmp_path):
    subdir_output = tmp_path / "sub" / "deeper" / "dashboard.html"
    DashboardGenerator().generate_dashboard(
        name_dashboard=str(subdir_output),
        data=_EMPTY_DATA,
        generation_datetime=datetime.now(),
        dashboard_title="",
        server=False,
        json_config=None,
        message_config=[],
        quantity=20,
        use_logs=False,
        offline=False,
        force_json_config=False,
        no_autoupdate=False,
    )
    assert subdir_output.exists()


import os


def _make_rel(dashboard_path, runs):
    return DashboardGenerator()._make_paths_relative(runs, str(dashboard_path))


def test_make_paths_relative_same_dir(tmp_path):
    output_xml = tmp_path / "output.xml"
    dashboard = tmp_path / "dashboard.html"
    runs = [{"run_start": "2025-01-01", "path": str(output_xml)}]
    result = _make_rel(dashboard, runs)
    assert result[0]["path"] == "output.xml"


def test_make_paths_relative_subdirectory(tmp_path):
    reports = tmp_path / "reports"
    reports.mkdir()
    output_xml = reports / "output.xml"
    dashboard = tmp_path / "dashboard.html"
    runs = [{"run_start": "2025-01-01", "path": str(output_xml)}]
    result = _make_rel(dashboard, runs)
    assert result[0]["path"] == "reports/output.xml"


def test_make_paths_relative_parent_directory(tmp_path):
    subdir = tmp_path / "dash"
    subdir.mkdir()
    output_xml = tmp_path / "output.xml"
    dashboard = subdir / "dashboard.html"
    runs = [{"run_start": "2025-01-01", "path": str(output_xml)}]
    result = _make_rel(dashboard, runs)
    assert result[0]["path"] == "../output.xml"


def test_make_paths_relative_empty_path_unchanged(tmp_path):
    dashboard = tmp_path / "dashboard.html"
    runs = [{"run_start": "2025-01-01", "path": ""}]
    result = _make_rel(dashboard, runs)
    assert result[0]["path"] == ""


def test_make_paths_relative_missing_path_key_unchanged(tmp_path):
    dashboard = tmp_path / "dashboard.html"
    runs = [{"run_start": "2025-01-01"}]
    result = _make_rel(dashboard, runs)
    assert result[0] == {"run_start": "2025-01-01"}


def test_make_paths_relative_does_not_mutate_originals(tmp_path):
    output_xml = tmp_path / "output.xml"
    dashboard = tmp_path / "dashboard.html"
    original_path = str(output_xml)
    runs = [{"run_start": "2025-01-01", "path": original_path}]
    _make_rel(dashboard, runs)
    assert runs[0]["path"] == original_path


def test_make_paths_relative_uses_forward_slashes(tmp_path):
    reports = tmp_path / "a" / "b"
    reports.mkdir(parents=True)
    output_xml = reports / "output.xml"
    dashboard = tmp_path / "dashboard.html"
    runs = [{"run_start": "2025-01-01", "path": str(output_xml)}]
    result = _make_rel(dashboard, runs)
    assert "\\" not in result[0]["path"]


def test_make_paths_relative_multiple_runs(tmp_path):
    reports = tmp_path / "reports"
    reports.mkdir()
    dashboard = tmp_path / "dashboard.html"
    runs = [
        {"run_start": "2025-01-01", "path": str(tmp_path / "output1.xml")},
        {"run_start": "2025-01-02", "path": str(reports / "output2.xml")},
        {"run_start": "2025-01-03", "path": ""},
    ]
    result = _make_rel(dashboard, runs)
    assert result[0]["path"] == "output1.xml"
    assert result[1]["path"] == "reports/output2.xml"
    assert result[2]["path"] == ""


def test_make_paths_relative_different_drive_keeps_absolute(tmp_path):
    from unittest.mock import patch
    dashboard = tmp_path / "dashboard.html"
    absolute_path = r"D:\other_drive\output.xml"
    runs = [{"run_start": "2025-01-01", "path": absolute_path}]
    with patch("robotframework_dashboard.dashboard.relpath", side_effect=ValueError("Different drives")):
        result = DashboardGenerator()._make_paths_relative(runs, str(dashboard))
    assert result[0]["path"] == absolute_path


def test_generate_dashboard_uselogs_embeds_relative_paths(tmp_path):
    import json, zlib, base64, re
    output_xml = tmp_path / "output.xml"
    dashboard = tmp_path / "dashboard.html"
    data = {"runs": [{"run_start": "2025-01-01", "path": str(output_xml)}],
            "suites": [], "tests": [], "keywords": []}
    DashboardGenerator().generate_dashboard(
        name_dashboard=str(dashboard),
        data=data,
        generation_datetime=datetime(2025, 1, 1),
        dashboard_title="",
        server=False,
        json_config=None,
        message_config=[],
        quantity=20,
        use_logs=True,
        offline=False,
        force_json_config=False,
        no_autoupdate=False,
    )
    content = dashboard.read_text(encoding="utf-8")
    # Extract the base64 payload for runs
    decoded = _embedded_payload(content, "runs")
    assert decoded[0]["path"] == "output.xml"
    assert str(tmp_path).replace("\\", "/") not in decoded[0]["path"]


def test_generate_dashboard_server_mode_keeps_absolute_paths(tmp_path):
    import json, zlib, base64, re
    output_xml = tmp_path / "output.xml"
    dashboard = tmp_path / "dashboard.html"
    abs_path = str(output_xml)
    data = {"runs": [{"run_start": "2025-01-01", "path": abs_path}],
            "suites": [], "tests": [], "keywords": []}
    DashboardGenerator().generate_dashboard(
        name_dashboard=str(dashboard),
        data=data,
        generation_datetime=datetime(2025, 1, 1),
        dashboard_title="",
        server=True,
        json_config=None,
        message_config=[],
        quantity=20,
        use_logs=True,
        offline=False,
        force_json_config=False,
        no_autoupdate=False,
    )
    content = dashboard.read_text(encoding="utf-8")
    decoded = _embedded_payload(content, "runs")
    assert decoded[0]["path"] == abs_path


def test_generate_dashboard_embeds_exceptions(tmp_path):
    import json, zlib, base64, re
    dashboard = tmp_path / "dashboard.html"
    data = {
        "runs": [{"run_start": "2025-01-01", "name": "run"}], "suites": [], "tests": [], "keywords": [],
        "exceptions": [{"run_start": "2025-01-01", "message": "Timeout error", "amount": 2}],
    }
    DashboardGenerator().generate_dashboard(
        name_dashboard=str(dashboard),
        data=data,
        generation_datetime=datetime(2025, 1, 1),
        dashboard_title="",
        server=False,
        json_config=None,
        message_config=[],
        quantity=20,
        use_logs=False,
        offline=False,
        force_json_config=False,
        no_autoupdate=False,
    )
    content = dashboard.read_text(encoding="utf-8")
    decoded = _embedded_payload(content, "exceptions")
    assert decoded[0]["message"] == "Timeout error"
    assert decoded[0]["amount"] == 2


def test_generate_dashboard_missing_exceptions_key_defaults_to_empty(tmp_path):
    """generate_dashboard() tolerates data lacking an 'exceptions' key (data.get default)."""
    dashboard = tmp_path / "dashboard.html"
    data = {"runs": [], "suites": [], "tests": [], "keywords": []}
    DashboardGenerator().generate_dashboard(
        name_dashboard=str(dashboard),
        data=data,
        generation_datetime=datetime(2025, 1, 1),
        dashboard_title="",
        server=False,
        json_config=None,
        message_config=[],
        quantity=20,
        use_logs=False,
        offline=False,
        force_json_config=False,
        no_autoupdate=False,
    )
    content = dashboard.read_text(encoding="utf-8")
    import json, zlib, base64, re
    decoded = _embedded_payload(content, "exceptions")
    assert decoded == []


def _title_contexts(content):
    js_title = content.split("var unified_dashboard_title = ", 1)[1].split("\n", 1)[0]
    html_title = content.split("<title>", 1)[1].split("</title>", 1)[0]
    return js_title, html_title


def test_generate_dashboard_title_is_escaped_per_context(tmp_path):
    """A quote in the title used to end the single-quoted JS string and break the whole script."""
    title = "Tim's \"board\" <b>&</script>"
    output = _call_generate(tmp_path, dashboard_title=title)
    js_title, html_title = _title_contexts(output.read_text(encoding="utf-8"))
    assert "</script>" not in js_title
    assert json.loads(js_title.replace("<\\/", "</")) == title
    assert html_title == "Tim&#x27;s &quot;board&quot; &lt;b&gt;&amp;&lt;/script&gt;"


def test_generate_dashboard_default_title_keeps_seconds_without_microseconds(tmp_path):
    output = _call_generate(tmp_path, dashboard_title="", generation_datetime=datetime(2025, 1, 1, 12, 34, 56))
    js_title, html_title = _title_contexts(output.read_text(encoding="utf-8"))
    assert js_title == '"Robot Framework Dashboard - 2025-01-01 12:34:56"'
    assert html_title == "Robot Framework Dashboard - 2025-01-01 12:34:56"


def test_generate_dashboard_configs_cannot_end_the_script_tag(tmp_path):
    """A '</script>' inside a JSON config or message config value would end the inline script."""
    json_config = '{"branding": {"title": "a</script><b>x</b>"}}'
    output = _call_generate(tmp_path, json_config=json_config, message_config=["fails at </script> step"])
    content = output.read_text(encoding="utf-8")
    script = content.split("var json_config = ", 1)[1].split("\n", 1)[0]
    assert "</" not in script
    assert json.loads(script.replace("<\\/", "</")) == json.loads(json_config)
    message_line = content.split("var message_config = ", 1)[1].split("\n", 1)[0]
    assert "</" not in message_line


def test_run_detail_scripts_spread_the_runs_over_small_scripts():
    scripts = DashboardGenerator()._run_detail_scripts(["{}"] * 5, script_size=30)
    pushed = re.findall(r'<script>runDetailPayloads\.push\(([^)]*)\);</script>', scripts)
    assert scripts.startswith("<script>var runDetailPayloads = [];</script>")
    assert len(pushed) > 1
    assert sum(len(json.loads(f"[{script}]")) for script in pushed) == 5


def test_run_detail_scripts_put_a_run_bigger_than_the_script_size_in_its_own_script():
    scripts = DashboardGenerator()._run_detail_scripts(["{}", "x" * 500, "{}"], script_size=30)
    pushed = re.findall(r'<script>runDetailPayloads\.push\(([^)]*)\);</script>', scripts)
    assert [len(json.loads(f"[{script}]")) for script in pushed] == [1, 1, 1]


def test_run_detail_scripts_without_runs_define_an_empty_list():
    assert DashboardGenerator()._run_detail_scripts([]) == "<script>var runDetailPayloads = [];</script>"
