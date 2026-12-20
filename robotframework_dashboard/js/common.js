import { inFullscreen } from "./variables/globals.js";
import { t, t_count, format_decimal } from "./i18n/i18n.js";

// function to get a higher folder path based on the full_path or partial full_path provided
function get_next_folder_level(currentPath, fullPath) {
    const fullParts = fullPath.split(".");
    const currentParts = currentPath.split(".");
    if (
        currentParts.length < fullParts.length &&
        fullParts.slice(0, currentParts.length).join(".") === currentPath
    ) {
        return fullParts.slice(0, currentParts.length + 1).join(".");
    }
    return currentPath;
}

// helper to format seconds into d/h/m/s + 100ths of a second
function format_duration(seconds) {
    if (seconds < 60) {
        // keep up to 2 decimals for sub-minute values
        const fixed = seconds.toFixed(2);
        return `${format_decimal(fixed.replace(/\.?0+$/, ""))}${t("units.second")}`; // strip trailing zeros
    }

    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const sec = Math.floor(seconds % 60);

    let parts = [];
    if (days > 0) parts.push(`${days}${t("units.day")}`);
    if (hours > 0) parts.push(`${hours}${t("units.hour")}`);
    if (minutes > 0) parts.push(`${minutes}${t("units.minute")}`);
    if (sec > 0 && days === 0) parts.push(`${sec}${t("units.second")}`); // only show seconds if <1d
    return parts.join(" ");
}

// returns run card duration class
function compare_to_average(duration, average, percent) {
    const threshold = parseFloat(percent) / 100;
    return duration < average * (1 - threshold) ? 'text-passed' :
        duration > average * (1 + threshold) ? 'text-failed' : '';
}

// function to convert to camelcase
function space_to_camelcase(string) {
    return string.replace(/(?:^\w|[A-Z]|\b\w)/g, function (word, index) {
        return index === 0 ? word.toLowerCase() : word.toUpperCase();
    }).replace(/\s+/g, "");
}

// function to convert to camelcase from underscores
function underscore_to_camelcase(str) {
    return str.replace(/_(.)/g, (match, group) => group.toUpperCase());
}

// function to convert camelcose to underscores
function camelcase_to_underscore(str) {
    return str
        .replace(/([A-Z]+)/g, "_$1")     // Prefix all capital groups with _
        .replace(/^_/, "")               // Remove leading underscore if it appears
        .toLowerCase();                  // Convert everything to lowercase
}

// function to convert a date object to the desired string format
function format_date_to_string(date) {
    const pad = (n) => n.toString().padStart(2, "0");
    const year = date.getFullYear();
    const month = pad(date.getMonth() + 1); // Months are 0-indexed
    const day = pad(date.getDate());
    const hours = pad(date.getHours());
    const minutes = pad(date.getMinutes());
    const seconds = pad(date.getSeconds());
    return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}

// function to parse a run_start string ("YYYY-MM-DD HH:MM:SS[.ffffff][±HH:MM]") into a Date
// timestamps without a timezone offset are interpreted as local time, returns null when unparsable
function parse_run_start(run_start) {
    if (!run_start) return null;
    let value = String(run_start).trim();
    let timezone = "";
    const suffix = get_tz_suffix(value);
    if (suffix) {
        timezone = suffix;
        value = value.slice(0, -6);
    } else if (value.endsWith("Z")) {
        timezone = "Z";
        value = value.slice(0, -1);
    }
    // normalize to ISO-8601 with at most milliseconds, browsers handle microseconds inconsistently
    value = value.replace(" ", "T").replace(/(\.\d{3})\d+$/, "$1");
    const date = new Date(`${value}${timezone}`);
    return isNaN(date.getTime()) ? null : date;
}

// function to format how long ago a run was executed, showing the 2 largest relevant units
// e.g. "15 minutes ago", "3 hours 20 minutes ago", "4 days 2 hours ago"
function format_relative_time(run_start, now = new Date()) {
    const date = parse_run_start(run_start);
    if (!date) return "";
    const ago = (...parts) => t("time.ago", { time: parts.map(([amount, unit]) => t_count(`time.${unit}`, amount)).join(" ") });
    const totalSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);
    if (totalSeconds < 0) return t("time.justNow"); // future timestamps (clock skew/timezone mismatch)
    if (totalSeconds < 60) return ago([totalSeconds, "second"]);
    const totalMinutes = Math.floor(totalSeconds / 60);
    if (totalMinutes < 60) return ago([totalMinutes, "minute"]);
    const totalHours = Math.floor(totalMinutes / 60);
    if (totalHours < 24) {
        const minutes = totalMinutes % 60;
        return minutes
            ? ago([totalHours, "hour"], [minutes, "minute"])
            : ago([totalHours, "hour"]);
    }
    const days = Math.floor(totalHours / 24);
    const hours = totalHours % 24;
    return hours
        ? ago([days, "day"], [hours, "hour"])
        : ago([days, "day"]);
}

// function to format a run_start into a readable absolute timestamp (used for tooltips)
// keeps the stored timezone offset when present and drops sub-second precision
function format_run_start_exact(run_start) {
    if (!run_start) return "";
    let value = String(run_start).trim();
    let timezone = "";
    const suffix = get_tz_suffix(value);
    if (suffix) {
        timezone = ` ${suffix}`;
        value = value.slice(0, -6);
    } else if (value.endsWith("Z")) {
        timezone = " +00:00";
        value = value.slice(0, -1);
    }
    return `${value.replace("T", " ").replace(/\.\d+$/, "")}${timezone}`;
}

// function to transform an output.xml path to a log.html path
function transform_file_path(filePath) {
    const normalizedPath = filePath.replace(/\\/g, "/");
    const pathSegments = normalizedPath.split("/");
    const filename = pathSegments.pop();
    const updatedFilename = filename.replace(/output/g, "log").replace(/\.xml$/i, ".html");
    const updatedPath = [...pathSegments, updatedFilename].join("/");
    return filePath.includes("\\") ? updatedPath.replace(/\//g, "\\") : updatedPath;
}

// function used to combine paths to open the correct log file, used in combination with a file server
function combine_paths(baseUrlStr, relativePath) {
    const baseUrl = new URL(baseUrlStr);
    const baseParts = baseUrl.pathname.split("/").filter(Boolean);
    const relParts = relativePath.replaceAll("\\", "/").split("/").filter(Boolean);
    // Find the first matching folder name from the relative path in the base path
    let match = null;
    for (let i = 0; i < relParts.length; i++) {
        const folder = relParts[i];
        const baseMatchIndex = baseParts.lastIndexOf(folder);
        if (baseMatchIndex !== -1) {
            match = { baseIndex: baseMatchIndex, relIndex: i };
            break;
        }
    }

    let combinedParts;
    if (match) {
        const baseSlice = baseParts.slice(0, match.baseIndex);
        const relSlice = relParts.slice(match.relIndex);
        combinedParts = [...baseSlice, ...relSlice];
    } else {
        combinedParts = relParts;
    }

    // Resolve "." and ".."
    const resolvedParts = [];
    for (const part of combinedParts) {
        if (part === ".") continue;
        if (part === "..") {
            if (resolvedParts.length > 0) resolvedParts.pop();
        } else {
            resolvedParts.push(part);
        }
    }

    return baseUrl.origin + "/" + resolvedParts.join("/");
}

// function to add an alert to the page
let alertTimeoutId = null;

function add_alert(message, category, timeout = 5000) {
    const alertHTML = `<div class="row alert alert-${category} alert-dismissible" role="alert">
                <div class="col">${message}</div>
                <div class="col-auto">
                    <span onclick="close_alert()" type="button" class="close" data-dismiss="alert" aria-label="${t("common.close")}">
                        <span aria-hidden="true">&times;</span>
                    </span>
                </div>
            </div>`
    document.getElementById("alertContainer").innerHTML = alertHTML

    // the container holds one alert, so the timer of a replaced alert must not close the new one
    clearTimeout(alertTimeoutId);
    alertTimeoutId = setTimeout(() => {
        close_alert()
    }, timeout);
}

// function to close the alerts
function close_alert() {
    document.getElementById("alertContainer").innerHTML = ""
}

// delay in milliseconds
function debounce(func, delay) {
    let timeout;
    return function (...args) {
        clearTimeout(timeout);
        timeout = setTimeout(() => {
            func.apply(this, args);
        }, delay);
    };
}

function show_graph_loading(elementId) {
    const el = document.getElementById(elementId);
    if (!el) return;
    const container = el.closest('.grid-stack-item-content') || el.closest('.table-section');
    if (!container || container.querySelector('.graph-loading-overlay')) return;
    // When in fullscreen, only show overlay on the fullscreen container
    if (inFullscreen && !container.classList.contains('fullscreen')) return;
    const overlay = document.createElement('div');
    overlay.className = 'graph-loading-overlay';
    overlay.innerHTML = '<div class="ball-grid-beat ball-grid-beat-sm"><div></div><div></div><div></div><div></div><div></div><div></div><div></div><div></div><div></div></div>';
    container.appendChild(overlay);
}

function hide_graph_loading(elementId) {
    const el = document.getElementById(elementId);
    if (!el) return;
    const container = el.closest('.grid-stack-item-content') || el.closest('.table-section');
    if (!container) return;
    const overlay = container.querySelector('.graph-loading-overlay');
    if (overlay) overlay.remove();
}

function update_graphs_with_loading(elementIds, updateFn) {
    elementIds.forEach(id => show_graph_loading(id));
    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            updateFn();
            elementIds.forEach(id => hide_graph_loading(id));
        });
    });
}

// Show a semi-transparent loading overlay for filter/update operations
// Unlike setup_spinner, this does NOT hide sections - it overlays on top of existing content
function show_loading_overlay() {
    let overlay = document.getElementById("filterLoadingOverlay");
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = "filterLoadingOverlay";
        overlay.className = "filter-loading-overlay";
        overlay.innerHTML = '<div class="ball-grid-beat"><div></div><div></div><div></div><div></div><div></div><div></div><div></div><div></div><div></div></div>';
        document.body.appendChild(overlay);
    }
    overlay.style.display = "flex";
}

function hide_loading_overlay() {
    fade_out(document.getElementById("filterLoadingOverlay"));
}

// Fade an element in or out with the Web Animations API.
// A visible element is left alone by fade_in, a hidden one by fade_out, like jQuery did. The
// element carries the "fading" class while the tween runs so the test-only idle hook can wait for it.
function fade_in(element, duration = 200) {
    if (!element || getComputedStyle(element).display !== "none") return;
    element.style.display = ""; // also for a [hidden] element, so a later hidden = false shows it
    if (element.hidden) return;
    element.classList.add("fading");
    const animation = element.animate([{ opacity: 0 }, { opacity: 1 }], { duration });
    animation.finished.finally(() => element.classList.remove("fading"));
}
function fade_out(element, duration = 200) {
    if (!element || getComputedStyle(element).display === "none") return;
    element.classList.add("fading");
    const animation = element.animate([{ opacity: 1 }, { opacity: 0 }], { duration, fill: "forwards" });
    animation.finished.then(() => {
        element.style.display = "none";
        animation.cancel(); // drop the forwards fill so the element is not stuck transparent when shown again
    }).finally(() => element.classList.remove("fading"));
}

// test tags are stored as "[tag1, tag2]"; an array (already parsed) is returned as-is
function parse_test_tags(value) {
    if (Array.isArray(value)) return value;
    if (!value) return [];
    return String(value).replace(/^\[|\]$/g, "").split(",").map(tag => tag.trim()).filter(Boolean);
}

function get_tz_suffix(s) {
    const suffix = s.slice(-6);
    return /^[+-]\d{2}:\d{2}$/.test(suffix) ? suffix : "";
}

function strip_tz_suffix(s) {
    return get_tz_suffix(s) ? s.slice(0, -6) : s;
}

// a run belongs to one project per project_* run tag and always to the project of its run
// name, mirroring the grouping of the overview page (prepare_projects_grouped_data). The
// keys are prefixed so a run name can never collide with a run tag, the same way the
// python side groups them (database.py _get_run_projects)
function get_run_projects(run) {
    const projects = [];
    for (const tag of String(run.tags ?? "").split(",")) {
        if (tag.toLowerCase().startsWith("project_")) projects.push(`tag:${tag}`);
    }
    projects.push(`name:${run.name}`);
    return projects;
}

// metadata is stored as a python list repr: "['Browser: chromium', 'Team: Storefront']". Each item is read
// as a quoted string, so a repr escape such as \x07 can't break the parsing. Metadata strings never change
// after the data is decoded, so the result is cached
const parsedMetadataCache = new Map();

// cached: the value of one dimension is read once per run per filter pass, and the option
// availability computation walks every run once per dimension on top of that.
const parsedCustomFiltersCache = new Map();

function parse_custom_filters(cfStr) {
    if (!cfStr) return {};
    const cached = parsedCustomFiltersCache.get(cfStr);
    if (cached) return cached;
    const result = {};
    String(cfStr).split(":").forEach(part => {
        const eq = part.indexOf("=");
        if (eq > 0) {
            result[part.slice(0, eq).trim()] = part.slice(eq + 1).trim();
        }
    });
    parsedCustomFiltersCache.set(cfStr, result);
    return result;
}

function parse_metadata_items(metadata) {
    if (!metadata) return [];
    const cached = parsedMetadataCache.get(metadata);
    if (cached) return cached;
    const items = (String(metadata).match(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g) || [])
        .map(item => item.slice(1, -1).replace(/\\(['"\\])/g, "$1"));
    parsedMetadataCache.set(metadata, items);
    return items;
}

// every overview project (run names and project_ tags) found in a list of runs, sorted. A name
// and a tag that are spelled the same are one project, like the overview's own grouping.
function get_project_names(runList) {
    const names = new Set();
    for (const run of runList) {
        for (const project of get_run_projects(run)) names.add(project.replace(/^(tag|name):/, ""));
    }
    return [...names].sort();
}

// one status per run, shared by the overview cards, their pass rates and the date histogram:
// a run with only skipped tests is skipped, not passed
function get_run_status(run) {
    if (run.failed > 0) { return "failed"; }
    if (run.skipped > 0 && run.passed === 0) { return "skipped"; }
    return "passed";
}

function generate_id() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
        return crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    }
    return Math.random().toString(36).slice(2, 14);
}

function apply_bg_class(itemEl, bgColor) {
    const content = itemEl.querySelector('.grid-stack-item-content');
    if (!content) return;
    content.classList.remove('blue-bg', 'green-bg', 'red-bg', 'yellow-bg');
    if (bgColor) content.classList.add(bgColor);
}

function build_move_controls_html(deleteBtnHtml = '') {
    return `<div class="custom-widget-move-controls">
                <a class="move-to-first-graph information" data-title="${t("controls.moveToFirst")}"></a>
                <a class="move-to-last-graph information" data-title="${t("controls.moveToLast")}"></a>
                ${deleteBtnHtml}
            </div>`;
}

function fill_color_picker(picker, colors, defaultValue) {
    picker.innerHTML = '';
    for (const c of colors) {
        const btn = document.createElement('button');
        btn.type          = 'button';
        btn.className     = 'btn btn-outline-light btn-sm stat-color-btn';
        btn.dataset.color = c.value;
        btn.textContent   = t(c.labelKey);
        if (c.value === defaultValue) btn.classList.add('active');
        btn.addEventListener('click', () => {
            picker.querySelectorAll('.stat-color-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
        });
        picker.appendChild(btn);
    }
}

export {
    camelcase_to_underscore,
    get_next_folder_level,
    format_duration,
    compare_to_average,
    space_to_camelcase,
    underscore_to_camelcase,
    format_date_to_string,
    parse_run_start,
    format_relative_time,
    format_run_start_exact,
    transform_file_path,
    combine_paths,
    add_alert,
    close_alert,
    debounce,
    show_graph_loading,
    hide_graph_loading,
    update_graphs_with_loading,
    show_loading_overlay,
    hide_loading_overlay,
    fade_in,
    fade_out,
    strip_tz_suffix,
    parse_test_tags,
    get_run_projects,
    get_project_names,
    parse_metadata_items,
    parse_custom_filters,
    get_tz_suffix,
    generate_id,
    get_run_status,
    apply_bg_class,
    fill_color_picker,
    build_move_controls_html,
};