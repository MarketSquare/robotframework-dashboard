const CUSTOM_GRAPH_TOOLTIP_ID = "customGraphTooltip";
const CUSTOM_GRAPH_TOOLTIP_OFFSET = 12;

function hide_custom_graph_tooltip() {
    const element = document.getElementById(CUSTOM_GRAPH_TOOLTIP_ID);
    if (element) element.hidden = true;
}

function add_custom_graph_tooltip_line(parent, className, text) {
    const line = document.createElement("div");
    if (className) line.className = className;
    line.textContent = text;
    parent.appendChild(line);
}

// the runs, suites and failure messages of a value are more than fits on a small tile, and the
// tooltip on the canvas is cut off at its edges, so hover details use an element on the page
// that may overlap the rest of the dashboard (or a modal). Shows content ({ title, lines,
// sections }) next to the point x, y of the window
function show_custom_graph_tooltip(content, x, y) {
    let element = document.getElementById(CUSTOM_GRAPH_TOOLTIP_ID);
    if (!element) {
        element = document.createElement("div");
        element.id = CUSTOM_GRAPH_TOOLTIP_ID;
        element.className = "custom-graph-tooltip";
        document.body.appendChild(element);
        // the element is fixed to the window, so it would stay behind while the page scrolls away
        window.addEventListener("scroll", hide_custom_graph_tooltip, { passive: true });
    }
    element.replaceChildren();
    add_custom_graph_tooltip_line(element, "custom-graph-tooltip-title", content.title);
    content.lines.forEach(line => add_custom_graph_tooltip_line(element, "", line));
    for (const section of content.sections) {
        add_custom_graph_tooltip_line(element, "custom-graph-tooltip-section", section.label);
        section.items.forEach(item => add_custom_graph_tooltip_line(element, "custom-graph-tooltip-item", item));
    }
    element.hidden = false;
    // flipped to the other side of the point where it would leave the window
    const offset = CUSTOM_GRAPH_TOOLTIP_OFFSET;
    const left = x + offset + element.offsetWidth > window.innerWidth ? x - offset - element.offsetWidth : x + offset;
    const top = Math.min(y + offset, window.innerHeight - element.offsetHeight - offset);
    element.style.left = `${Math.max(offset, left)}px`;
    element.style.top = `${Math.max(offset, top)}px`;
}

export { show_custom_graph_tooltip, hide_custom_graph_tooltip };
