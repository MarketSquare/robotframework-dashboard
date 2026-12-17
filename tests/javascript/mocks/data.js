// Mock for variables/data.js — provides lightweight test data
// instead of compressed data from the HTML template

const runs = [];
const suites = [];
const tests = [];
const keywords = [];
const exceptions = [];
const runDetailsIndex = { columns: {}, runs: [], sizes: [], suite_names: [], suite_paths: [], owners: [], totals: {} };
const runDetailsVersion = 0;
const ensure_run_details = async () => false;
const get_run_details_size = () => 0;
const message_config = "placeholder_message_config";
const force_json_config = false;
const json_config = "placeholder_json_config";
let filteredAmount = 0;
const filteredAmountDefault = 0;
const use_logs = false;
const server = false;
const unified_dashboard_title = "Robot Framework Dashboard";
const no_auto_update = false;

export {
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
    no_auto_update,
};
