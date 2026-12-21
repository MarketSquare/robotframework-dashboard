import { escape_html } from "../escape.js";
import { runs } from "../variables/data.js";
import { filteredRuns } from "../variables/globals.js";
import { get_run_label } from "../variables/settings.js";
import { open_test_log } from "../log.js";
import { get_run_status } from "../common.js";
import { show_custom_graph_tooltip, hide_custom_graph_tooltip } from "../customgraphs/tooltip.js";

// the status of a run as Robot Framework names it, badged like the test messages modal
const CUSTOM_GRAPH_RUN_STATUSES = { passed: "PASS", failed: "FAIL", skipped: "SKIP" };

function custom_graph_run_badge(run) {
    const status = CUSTOM_GRAPH_RUN_STATUSES[get_run_status(run)];
    return `<span class="badge test-status-badge test-status-${status.toLowerCase()} ms-3">${status}</span>`;
}

// the runs the modal lists, a click on one opens its log (at its suite or test when it has an id)
let shownCustomGraphRuns = [];
// (runStart, runLabel) => the hover details tooltip content of that run, or null
let runTooltip = null;

// opens the modal with the runs behind one value of a custom graph ([{ runStart, id }]), newest
// first; tooltip gives the hover details of a run, when the graph has them
function open_custom_graph_runs_modal(name, cellRuns, tooltip = null) {
    hide_custom_graph_tooltip();
    shownCustomGraphRuns = [...cellRuns].reverse();
    runTooltip = tooltip;
    document.getElementById("customGraphRunsName").textContent = name;
    document.getElementById("customGraphRunsSummary").textContent =
        `${shownCustomGraphRuns.length} runs, pick one to open its log`;
    document.getElementById("customGraphRunsList").innerHTML = shownCustomGraphRuns.map((entry, index) => {
        const run = filteredRuns.find(item => item.run_start === entry.runStart) ?? runs.find(item => item.run_start === entry.runStart);
        const label = run ? String(get_run_label(run) ?? entry.runStart) : entry.runStart;
        const start = label !== entry.runStart ? `<span class="text-secondary ms-2">${escape_html(entry.runStart)}</span>` : "";
        const badge = run ? custom_graph_run_badge(run) : "";
        return `<li class="list-group-item d-flex justify-content-between align-items-center" data-index="${index}" data-label="${escape_html(label)}">
                <span><a class="custom-graph-run-log" href="#" data-index="${index}" title="Open the log of this run">${escape_html(label)}</a>${start}</span>${badge}</li>`;
    }).join("");
    bootstrap.Modal.getOrCreateInstance(document.getElementById("customGraphRunsModal")).show();
}

function setup_custom_graph_runs_modal() {
    const list = document.getElementById("customGraphRunsList");
    list.addEventListener("mouseover", (event) => {
        const item = event.target.closest("li[data-index]");
        const entry = item ? shownCustomGraphRuns[Number(item.dataset.index)] : null;
        const content = entry && runTooltip ? runTooltip(entry.runStart, item.dataset.label) : null;
        if (!content) {
            hide_custom_graph_tooltip();
            return;
        }
        const rect = item.getBoundingClientRect();
        show_custom_graph_tooltip(content, rect.right, rect.top);
    });
    list.addEventListener("mouseleave", hide_custom_graph_tooltip);
    document.getElementById("customGraphRunsModal").addEventListener("hide.bs.modal", hide_custom_graph_tooltip);
    list.addEventListener("click", (event) => {
        const link = event.target.closest(".custom-graph-run-log");
        if (!link) return;
        event.preventDefault();
        const entry = shownCustomGraphRuns[Number(link.dataset.index)];
        if (!entry) return;
        bootstrap.Modal.getInstance(document.getElementById("customGraphRunsModal"))?.hide();
        open_test_log(entry.runStart, entry.id);
    });
}

export { open_custom_graph_runs_modal, setup_custom_graph_runs_modal };
