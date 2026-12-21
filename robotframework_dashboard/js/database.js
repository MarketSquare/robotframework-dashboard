import { runs, runDetailsIndex } from './variables/data.js';

// set default values
function setup_database_stats() {
    document.getElementById("stats").innerHTML = `<div class="list-group">
            <div class="list-group-item d-flex justify-content-between align-items-center">
                <span>Runs</span>
                <div class="d-flex align-items-center">
                    <span >${runs.length}</span>
                </div>
            </div>
            <div class="list-group-item d-flex justify-content-between align-items-center">
                <span>Suites</span>
                <div class="d-flex align-items-center">
                    <span >${runDetailsIndex.totals.suites ?? 0}</span>
                </div>
            </div>
            <div class="list-group-item d-flex justify-content-between align-items-center">
                <span>Tests</span>
                <div class="d-flex align-items-center">
                    <span >${runDetailsIndex.totals.tests ?? 0}</span>
                </div>
            </div>
            <div class="list-group-item d-flex justify-content-between align-items-center">
                <span>Keywords</span>
                <div class="d-flex align-items-center">
                    <span >${runDetailsIndex.totals.keywords ?? 0}</span>
                </div>
            </div>
        </div>`
}

export { setup_database_stats};