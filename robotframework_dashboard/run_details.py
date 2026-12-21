from json import dumps

DETAIL_DATASETS = ("suites", "tests", "keywords", "exceptions")


def build_run_details(data: dict):
    """Splits the suites, tests, keywords and exceptions into one chunk per run.

    The browser decodes only the chunks of the runs the filters select, so no
    single decoded string grows with the history. Returns the index (decoded at
    startup) and the JSON text of every chunk, in the order of data["runs"].
    """
    rows_by_run = {}
    for dataset in DETAIL_DATASETS:
        for row in data.get(dataset) or []:
            rows_by_run.setdefault(row["run_start"], {}).setdefault(dataset, []).append(row)
    columns = {dataset: _columns(data.get(dataset) or []) for dataset in DETAIL_DATASETS}

    index = {
        "columns": columns,
        "runs": [],
        "sizes": [],
        "suite_names": [],
        "suite_paths": [],
        "owners": [],
        "totals": {dataset: 0 for dataset in DETAIL_DATASETS},
    }
    suite_name_ids = {}
    # in order of first use, as the settings modal lists them
    owners = {}
    chunks = []
    seen = set()
    for run in data.get("runs") or []:
        run_start = run["run_start"]
        # runs that share a run_start share their detail rows, the browser matches on run_start
        if run_start in seen:
            continue
        seen.add(run_start)
        run_rows = rows_by_run.get(run_start, {})
        chunk = {}
        for dataset in DETAIL_DATASETS:
            rows = run_rows.get(dataset)
            if rows:
                chunk[dataset] = _encode_rows(rows, columns[dataset])
                index["totals"][dataset] += len(rows)
        paths = []
        for suite in run_rows.get("suites", []):
            name = suite.get("full_name")
            if name is None:
                continue
            if name not in suite_name_ids:
                suite_name_ids[name] = len(index["suite_names"])
                index["suite_names"].append(name)
            paths.append(suite_name_ids[name])
        owners.update((keyword["owner"], None) for keyword in run_rows.get("keywords", []) if keyword.get("owner"))
        text = dumps(chunk, separators=(",", ":"))
        index["runs"].append(run_start)
        index["sizes"].append(len(text))
        index["suite_paths"].append(sorted(set(paths)))
        chunks.append(text)
    index["owners"] = list(owners)
    return index, chunks


def _columns(rows: list):
    return list(rows[0].keys()) if rows else []


def _encode_rows(rows: list, columns: list):
    """Column values shared by every row of the run (run_start, run_alias, ...) are
    stored once, the other values as one array per row in column order."""
    if any(list(row.keys()) != columns for row in rows):
        # rows of a custom database backend without one shared set of keys
        return {"o": rows}
    first = rows[0]
    constants = {
        column: first[column]
        for column in columns
        if all(row[column] == first[column] for row in rows)
    }
    varying = [column for column in columns if column not in constants]
    return {"c": constants, "r": [[row[column] for column in varying] for row in rows]}
