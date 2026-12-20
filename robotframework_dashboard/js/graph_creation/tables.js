import { filteredRuns, filteredSuites, filteredTests, filteredKeywords, filteredExceptions } from "../variables/globals.js";
import { parse_test_attempts } from "../graph_data/helpers.js";
import { settings } from "../variables/settings.js";
import { notesStore, get_raw_run_start, get_test_note } from "../notes/store.js";
import { note_search_text, note_cell_html } from "../notes/format.js";
import { escape_html } from "../escape.js";
import { datatables_language, translate_columns } from "../i18n/i18n.js";

// the note column renders its edit button from the source row, DataTables numbers the rows in the
// order they were added (also after clear), so meta.row is the index into this array
let testTableRows = [];

function _get_run_table_data() {
    return filteredRuns.map(run => [
        run.run_start, run.full_name, run.name, run.total, run.passed, run.failed,
        run.skipped, run.elapsed_s, run.start_time, run.project_version, run.tags, run.run_alias, run.metadata,
        run.custom_filters ?? "",
    ]);
}

function _get_suite_table_data() {
    return filteredSuites.map(suite => [
        suite.run_start, suite.full_name, suite.name, suite.total, suite.passed, suite.failed,
        suite.skipped, suite.elapsed_s, suite.start_time, suite.run_alias, suite.id,
    ]);
}

function _get_test_table_data() {
    testTableRows = filteredTests;
    const withNotes = settings.show.notes;
    return filteredTests.map(test => {
        const row = [
            test.run_start, test.full_name, test.name, test.passed, test.failed, test.skipped,
            test.elapsed_s, test.start_time, test.message, test.tags, test.run_alias, test.id,
            parse_test_attempts(test).map(attempt => attempt.status).join(" → "),
        ];
        if (withNotes) row.push(note_search_text(get_test_note(notesStore, get_raw_run_start(test), test.full_name)));
        return row;
    });
}

function _get_keyword_table_data() {
    return filteredKeywords.map(keyword => [
        keyword.run_start, keyword.name, keyword.passed, keyword.failed, keyword.skipped,
        keyword.times_run, keyword.total_time_s, keyword.average_time_s, keyword.min_time_s,
        keyword.max_time_s, keyword.run_alias, keyword.owner,
    ]);
}

function _get_exception_table_data() {
    return filteredExceptions.map(exception => [
        exception.run_start, exception.message, exception.amount, exception.run_alias,
    ]);
}

// DataTables detects the type of a column by checking every cell on every update, which is slow
// for large tables, so the columns get the type it would detect. Only the version is left to the
// detection, because it can be numeric or free text depending on the project.
function run_start_column() { return { title: "run", type: "date" }; }
function number_column(title) { return { title, type: "num" }; }
// DataTables renders cell data as HTML, so the displayed text is escaped
function text_render(data, type) { return type === "display" ? escape_html(data) : data; }
function text_column(title, type = "string") { return { title, type, render: text_render }; }
// a message starting with *HTML* is shown as HTML without the marker, like in the Robot Framework log
function message_render(data, type) {
    if (type !== "display") return data;
    const message = String(data ?? "");
    return message.startsWith("*HTML*") ? message.slice(6).trimStart() : escape_html(message);
}
function test_note_column() {
    return {
        title: "note", type: "string",
        render: (data, type, row, meta) => {
            const test = testTableRows[meta.row];
            if (type !== "display" || !test) return data;
            const runStart = get_raw_run_start(test);
            return note_cell_html(runStart, test.full_name, get_test_note(notesStore, runStart, test.full_name));
        },
    };
}
const runColumns = [
    run_start_column(), text_column("full_name"), text_column("name"), number_column("total"),
    number_column("passed"), number_column("failed"), number_column("skipped"), number_column("elapsed_s"),
    text_column("start_time"), { title: "version", render: text_render }, text_column("tags"), text_column("alias"), text_column("metadata"),
    text_column("custom_filters"),
];
const suiteColumns = [
    run_start_column(), text_column("full_name"), text_column("name"), number_column("total"),
    number_column("passed"), number_column("failed"), number_column("skipped"), number_column("elapsed_s"),
    text_column("start_time"), text_column("alias"), text_column("id"),
];
const testColumns = [
    run_start_column(), text_column("full_name"), text_column("name"),
    number_column("passed"), number_column("failed"), number_column("skipped"), number_column("elapsed_s"),
    text_column("start_time"), { title: "message", type: "html", render: message_render }, text_column("tags"), text_column("alias"), text_column("id"),
    text_column("attempts", "string-utf8"),
];
const keywordColumns = [
    run_start_column(), text_column("name"), number_column("passed"), number_column("failed"),
    number_column("skipped"), number_column("times_run"), number_column("total_execution_time"),
    number_column("average_execution_time"), number_column("min_execution_time"),
    number_column("max_execution_time"), text_column("alias"), text_column("owner"),
];
const exceptionColumns = [
    run_start_column(), text_column("message"), number_column("amount"), text_column("alias"),
];

function create_data_table(tableId, columns, getDataFn) {
    if (window[tableId]) window[tableId].destroy();
    window[tableId] = new DataTable(`#${tableId}`, {
        layout: { topStart: "info", bottomStart: null },
        columns: translate_columns(columns),
        data: getDataFn(),
        scrollX: true,
        autoWidth: false,
        language: datatables_language(),
    });
}
function create_run_table() { create_data_table("runTable", runColumns, _get_run_table_data); }
function create_suite_table() { create_data_table("suiteTable", suiteColumns, _get_suite_table_data); }
// the note column only exists while notes are enabled (settings.show.notes)
function get_test_columns() { return settings.show.notes ? [...testColumns, test_note_column()] : testColumns; }
function create_test_table() { create_data_table("testTable", get_test_columns(), _get_test_table_data); }
function create_keyword_table() { create_data_table("keywordTable", keywordColumns, _get_keyword_table_data); }
function create_exception_table() { create_data_table("exceptionTable", exceptionColumns, _get_exception_table_data); }

function update_data_table(tableId, columns, getDataFn) {
    if (!window[tableId]) { create_data_table(tableId, columns, getDataFn); return; }
    window[tableId].clear();
    window[tableId].rows.add(getDataFn());
    window[tableId].draw();
}
function update_run_table() { update_data_table("runTable", runColumns, _get_run_table_data); }
function update_suite_table() { update_data_table("suiteTable", suiteColumns, _get_suite_table_data); }
function update_test_table() {
    const columns = get_test_columns();
    // toggling notes adds or removes a column, which needs a new table
    if (window.testTable && window.testTable.columns().count() !== columns.length) {
        create_data_table("testTable", columns, _get_test_table_data);
        return;
    }
    update_data_table("testTable", columns, _get_test_table_data);
}
function update_keyword_table() { update_data_table("keywordTable", keywordColumns, _get_keyword_table_data); }
function update_exception_table() { update_data_table("exceptionTable", exceptionColumns, _get_exception_table_data); }

export {
    create_run_table,
    create_suite_table,
    create_test_table,
    create_keyword_table,
    create_exception_table,
    update_run_table,
    update_suite_table,
    update_test_table,
    update_keyword_table,
    update_exception_table
};