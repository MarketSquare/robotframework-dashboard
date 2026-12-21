// the per-run detail chunks written by run_details.py: decoding helpers without state, so they are unit tested

const RUN_DETAIL_DATASETS = ["suites", "tests", "keywords", "exceptions"];

// the decoded JSON size of the run details a tab keeps: the rows in memory take about twice that,
// plus the copies of the filters, which stays well below the memory a browser gives one tab
const RUN_DETAILS_MEMORY_BUDGET = 512 * 2 ** 20;

// values that repeat in every run: rows share one string instead of each holding a copy
const INTERNED_COLUMNS = new Set(["name", "full_name", "owner", "tags", "id"]);

function create_string_pool() {
    const pool = new Map();
    return value => {
        if (typeof value !== "string") return value;
        const known = pool.get(value);
        if (known !== undefined) return known;
        pool.set(value, value);
        return value;
    };
}

// rebuilds the row objects with the keys in column order; "c" holds the values every row of the run shares
function expand_rows(encoded, columns, intern = value => value) {
    if (!encoded) return [];
    if (encoded.o) return encoded.o;
    const constants = encoded.c ?? {};
    const plan = columns.map(column => ({
        column,
        constant: Object.hasOwn(constants, column),
        intern: INTERNED_COLUMNS.has(column),
    }));
    return encoded.r.map(values => {
        const row = {};
        let next = 0;
        for (const step of plan) {
            if (step.constant) {
                row[step.column] = constants[step.column];
            } else {
                const value = values[next++];
                row[step.column] = step.intern ? intern(value) : value;
            }
        }
        return row;
    });
}

function expand_run_details(encoded, columns, intern) {
    const details = {};
    for (const dataset of RUN_DETAIL_DATASETS) {
        details[dataset] = expand_rows(encoded?.[dataset], columns?.[dataset] ?? [], intern);
    }
    return details;
}

function suite_path_matches(fullName, path) {
    return fullName === path || fullName.startsWith(path + ".");
}

// the run_starts of the runs that have a suite at or below the path, read from the index
// so runs whose details are not decoded are found as well
function find_suite_path_run_starts(index, path) {
    const matching = new Set();
    index.suite_names.forEach((name, id) => {
        if (suite_path_matches(name, path)) matching.add(id);
    });
    const runStarts = new Set();
    index.suite_paths.forEach((ids, chunk) => {
        if (ids.some(id => matching.has(id))) runStarts.add(index.runs[chunk]);
    });
    return runStarts;
}

// the run_starts in their given order (most wanted first) up to the first that no longer fits the
// budget; the first always fits, a single run is never too big to show
function fit_run_starts_to_budget(runStarts, size_of, budget = RUN_DETAILS_MEMORY_BUDGET) {
    const kept = new Set();
    let total = 0;
    for (const runStart of runStarts) {
        if (kept.has(runStart)) continue;
        const size = size_of(runStart);
        if (kept.size > 0 && total + size > budget) break;
        kept.add(runStart);
        total += size;
    }
    return kept;
}

async function run_with_concurrency(items, limit, task) {
    let next = 0;
    const worker = async () => {
        while (next < items.length) await task(items[next++]);
    };
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

export {
    RUN_DETAIL_DATASETS,
    RUN_DETAILS_MEMORY_BUDGET,
    fit_run_starts_to_budget,
    create_string_pool,
    expand_rows,
    expand_run_details,
    find_suite_path_run_starts,
    run_with_concurrency,
    suite_path_matches,
};
