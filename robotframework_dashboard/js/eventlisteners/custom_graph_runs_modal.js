import { escape_html } from "../escape.js";
import { runs } from "../variables/data.js";
import { filteredRuns } from "../variables/globals.js";
import { get_run_label } from "../variables/settings.js";
import { open_test_log } from "../log.js";
import { get_run_status } from "../common.js";

const STATUS_BADGES = {
    failed: ["bg-danger", "Failed"],
    skipped: ["bg-warning text-dark", "Skipped"],
    passed: ["bg-success", "Passed"],
};

// the runs the modal lists, a click on one opens its log (at its suite or test when it has an id)
let shownCustomGraphRuns = [];

// opens the modal with the runs behind one value of a custom graph ([{ runStart, id }]), newest first
function open_custom_graph_runs_modal(name, cellRuns) {
    shownCustomGraphRuns = [...cellRuns].reverse();
    document.getElementById("customGraphRunsName").textContent = name;
    document.getElementById("customGraphRunsSummary").textContent =
        `${shownCustomGraphRuns.length} runs, pick one to open its log`;
    document.getElementById("customGraphRunsList").innerHTML = shownCustomGraphRuns.map((entry, index) => {
        const run = filteredRuns.find(item => item.run_start === entry.runStart) ?? runs.find(item => item.run_start === entry.runStart);
        const label = run ? String(get_run_label(run) ?? entry.runStart) : entry.runStart;
        const start = label !== entry.runStart ? `<span class="text-secondary ms-2">${escape_html(entry.runStart)}</span>` : "";
        const [badgeClass, badgeText] = run ? STATUS_BADGES[get_run_status(run)] : ["", ""];
        const badge = run ? `<span class="badge ${badgeClass} ms-3">${badgeText}</span>` : "";
        return `<li class="list-group-item d-flex justify-content-between align-items-center">
                <span><a class="custom-graph-run-log" href="#" data-index="${index}">${escape_html(label)}</a>${start}</span>${badge}</li>`;
    }).join("");
    bootstrap.Modal.getOrCreateInstance(document.getElementById("customGraphRunsModal")).show();
}

function setup_custom_graph_runs_modal() {
    document.getElementById("customGraphRunsList").addEventListener("click", (event) => {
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
