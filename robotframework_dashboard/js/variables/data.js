import { RUN_DETAIL_DATASETS, RUN_DETAILS_MEMORY_BUDGET, create_string_pool, expand_run_details, run_with_concurrency } from "../run_details.js";

// the input data, filled by load_data() which main() awaits before anything reads it. The runs are
// all decoded at startup, the suites/tests/keywords/exceptions only hold the rows of the runs that
// ensure_run_details() decoded: the filter pipeline asks for the runs it selects
let runs = [];
let suites = [];
let tests = [];
let keywords = [];
let exceptions = [];
// suite names, keyword owners and row counts of every run, decoded or not
let runDetailsIndex = { columns: {}, runs: [], sizes: [], suite_names: [], suite_paths: [], owners: [], totals: {} };
// increases whenever decoded rows are added, so caches built on the arrays know to rebuild
let runDetailsVersion = 0;
let runDetailChunks = new Map();
const decodedRunDetails = new Map();
let decodedRunDetailsSize = 0;
const internString = create_string_pool();

async function load_data() {
    let index;
    [runs, index] = await Promise.all([
        decode_and_decompress("placeholder_runs"),
        decode_and_decompress("placeholder_run_details_index"),
    ]);
    if (index?.runs) runDetailsIndex = index;
    runDetailChunks = new Map(runDetailsIndex.runs.map((runStart, chunk) => [runStart, chunk]));
}

// the decoded JSON size of a run's details (run_details.py), what the memory budget counts
function get_run_details_size(runStart) {
    return runDetailsIndex.sizes[runDetailChunks.get(runStart)] ?? 0;
}

// decodes the details of the given (stored, untransformed) run_starts that are not decoded yet.
// Decoded runs stay for the next filter change, until keeping them would pass the memory budget:
// then the runs that are not asked for now are dropped. Resolves to true when the rows changed
async function ensure_run_details(runStarts) {
    const wanted = new Set();
    for (const runStart of runStarts) {
        const chunk = runDetailChunks.get(runStart);
        if (chunk !== undefined) wanted.add(chunk);
    }
    const missing = [...wanted].filter(chunk => !decodedRunDetails.has(chunk));
    const missingSize = missing.reduce((total, chunk) => total + (runDetailsIndex.sizes[chunk] ?? 0), 0);
    let dropped = false;
    if (decodedRunDetailsSize + missingSize > RUN_DETAILS_MEMORY_BUDGET) {
        for (const chunk of [...decodedRunDetails.keys()]) {
            if (wanted.has(chunk)) continue;
            decodedRunDetails.delete(chunk);
            decodedRunDetailsSize -= runDetailsIndex.sizes[chunk] ?? 0;
            dropped = true;
        }
    }
    if (missing.length === 0 && !dropped) return false;
    await run_with_concurrency(missing, 8, async chunk => {
        if (decodedRunDetails.has(chunk)) return;
        decodedRunDetails.set(chunk, await decode_run_details(chunk));
        decodedRunDetailsSize += runDetailsIndex.sizes[chunk] ?? 0;
    });
    // rebuilt in run order, so the rows keep the order a full decode would give them
    const chunks = [...decodedRunDetails.keys()].sort((a, b) => a - b);
    const rebuilt = {};
    for (const dataset of RUN_DETAIL_DATASETS) {
        rebuilt[dataset] = chunks.flatMap(chunk => decodedRunDetails.get(chunk)[dataset]);
    }
    ({ suites, tests, keywords, exceptions } = rebuilt);
    runDetailsVersion++;
    return true;
}

// one base64 payload per run, pushed by the small scripts dashboard.py writes before this one
const runDetailPayloadList = typeof runDetailPayloads === "undefined" ? [] : runDetailPayloads;

async function decode_run_details(chunk) {
    const payload = runDetailPayloadList[chunk];
    const encoded = payload ? await decode_and_decompress(payload) : null;
    return expand_run_details(encoded, runDetailsIndex.columns, internString);
}

// the payloads are zlib compressed JSON, inflated with the native DecompressionStream
async function decode_and_decompress(base64Str) {
    if (base64Str.includes("placeholder_")) return [];
    // a plain loop is much faster than Uint8Array.from with a map callback on large payloads
    const binaryStr = atob(base64Str);
    const compressedData = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i++) {
        compressedData[i] = binaryStr.charCodeAt(i);
    }
    const stream = new Blob([compressedData]).stream().pipeThrough(new DecompressionStream("deflate"));
    return new Response(stream).json();
}

var unified_dashboard_title = '"placeholder_dashboard_title"'
var message_config = '"placeholder_message_config"'
var force_json_config = "placeholder_force_json_config"
var json_config = "placeholder_json_config"
var filteredAmount = "placeholder_amount"
var filteredAmountDefault = 0
const use_logs = "placeholder_use_logs"
const server = "placeholder_server"
const no_auto_update = "placeholder_no_autoupdate"
if (!message_config.includes("placeholder_message_config")) { message_config = JSON.parse(message_config) }

export {
    load_data,
    ensure_run_details,
    get_run_details_size,
    runDetailsIndex,
    runDetailsVersion,
    runs,
    suites,
    tests,
    keywords,
    exceptions,
    message_config,
    force_json_config,
    json_config,
    filteredAmount,
    filteredAmountDefault,
    use_logs,
    server,
    unified_dashboard_title,
    no_auto_update
};