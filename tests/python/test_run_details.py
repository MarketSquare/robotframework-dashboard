import json

from robotframework_dashboard.run_details import build_run_details


def _data(**datasets):
    data = {"runs": [], "suites": [], "tests": [], "keywords": [], "exceptions": []}
    data.update(datasets)
    return data


def _test(run_start, name, passed=1):
    return {"run_start": run_start, "name": name, "passed": passed, "run_alias": f"alias {run_start}"}


def test_one_chunk_per_run_in_run_order():
    data = _data(
        runs=[{"run_start": "r2"}, {"run_start": "r1"}],
        tests=[_test("r1", "A"), _test("r2", "B"), _test("r1", "C")],
    )
    index, chunks = build_run_details(data)
    assert index["runs"] == ["r2", "r1"]
    assert len(chunks) == 2
    assert index["totals"]["tests"] == 3


def test_values_shared_by_the_run_are_stored_once():
    data = _data(runs=[{"run_start": "r1"}], tests=[_test("r1", "A"), _test("r1", "B")])
    index, chunks = build_run_details(data)
    encoded = json.loads(chunks[0])["tests"]
    assert index["columns"]["tests"] == ["run_start", "name", "passed", "run_alias"]
    assert encoded["c"] == {"run_start": "r1", "passed": 1, "run_alias": "alias r1"}
    assert encoded["r"] == [["A"], ["B"]]


def test_rows_with_other_keys_are_stored_as_objects():
    rows = [_test("r1", "A"), {"run_start": "r1", "name": "B"}]
    _, chunks = build_run_details(_data(runs=[{"run_start": "r1"}], tests=rows))
    assert json.loads(chunks[0])["tests"] == {"o": rows}


def test_a_run_without_details_gets_an_empty_chunk():
    index, chunks = build_run_details(_data(runs=[{"run_start": "r1"}]))
    assert index["runs"] == ["r1"]
    assert json.loads(chunks[0]) == {}
    assert index["sizes"] == [2]


def test_runs_sharing_a_run_start_share_one_chunk():
    index, chunks = build_run_details(_data(runs=[{"run_start": "r1"}, {"run_start": "r1"}], tests=[_test("r1", "A")]))
    assert index["runs"] == ["r1"]
    assert len(chunks) == 1


def test_details_without_a_run_are_left_out():
    index, chunks = build_run_details(_data(runs=[{"run_start": "r1"}], tests=[_test("r9", "A")]))
    assert json.loads(chunks[0]) == {}
    assert index["totals"]["tests"] == 0


def test_suite_paths_list_the_suites_of_every_run():
    suites = [
        {"run_start": "r1", "full_name": "Web"},
        {"run_start": "r1", "full_name": "Web.Login"},
        {"run_start": "r2", "full_name": "Web.Login"},
        {"run_start": "r2", "full_name": "Web.Login"},
    ]
    index, _ = build_run_details(_data(runs=[{"run_start": "r1"}, {"run_start": "r2"}], suites=suites))
    assert index["suite_names"] == ["Web", "Web.Login"]
    assert index["suite_paths"] == [[0, 1], [1]]


def test_owners_in_order_of_first_use_without_empty_ones():
    keywords = [
        {"run_start": "r1", "name": "Click", "owner": "Browser"},
        {"run_start": "r1", "name": "Log", "owner": "BuiltIn"},
        {"run_start": "r2", "name": "Click", "owner": "Browser"},
        {"run_start": "r2", "name": "Mine", "owner": ""},
    ]
    index, _ = build_run_details(_data(runs=[{"run_start": "r1"}, {"run_start": "r2"}], keywords=keywords))
    assert index["owners"] == ["Browser", "BuiltIn"]


def test_missing_datasets_are_empty():
    index, chunks = build_run_details({"runs": [{"run_start": "r1"}], "tests": [_test("r1", "A")]})
    assert index["totals"] == {"suites": 0, "tests": 1, "keywords": 0, "exceptions": 0}
    assert set(json.loads(chunks[0])) == {"tests"}
