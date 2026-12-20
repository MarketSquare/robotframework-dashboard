import { settings } from './variables/settings.js';
import { set_local_storage_item } from './localstorage.js';
import { generate_id, apply_bg_class, fill_color_picker, build_move_controls_html, add_alert } from './common.js';
import { escape_html, is_safe_url } from './escape.js';
import { gridEditMode } from './variables/globals.js';
import { STAT_WIDGET_COLORS, STAT_WIDGET_BG_COLORS } from './variables/statwidgetdefs.js';
import { apply_widget_control_icons } from './theme.js';
import { t } from "./i18n/i18n.js";

function strip_protocol(url) {
    return url.replace(/^https?:\/\//, '');
}

function build_link_widget_html(widget, editMode) {
    const deleteBtn = editMode
        ? `<a class="delete-custom-link-widget information" role="button" aria-label="${t("widgets.removeWidget")}" data-title="${t("widgets.removeWidget")}" data-widget-id="${escape_html(widget.id)}"></a>`
        : '';
    // In non-edit mode wrap in a clickable div (not an <a> to avoid GridStack drag conflicts)
    const clickable = editMode ? '' : ' link-widget-clickable';
    const moveBtns = editMode ? build_move_controls_html(deleteBtn) : '';
    const displayUrl = strip_protocol(String(widget.url ?? ''));
    return `<div class="link-widget-inner${clickable}" data-href="${escape_html(widget.url)}" data-newtab="${widget.newTab ? '1' : '0'}">
                ${moveBtns}
                <div class="link-widget-label ${escape_html(widget.color)}" id="customLinkWidget-${escape_html(widget.id)}-label">${escape_html(widget.label)}</div>
                <div class="link-widget-url">${escape_html(displayUrl)}</div>
            </div>`;
}

function render_custom_link_widgets(gridStack, sectionKey, editMode) {
    const capSection = sectionKey.charAt(0).toUpperCase() + sectionKey.slice(1);
    const gridId     = `grid${capSection}`;
    const savedLayout = settings.layouts?.[gridId]
        ? JSON.parse(settings.layouts[gridId])
        : null;

    const widgets = (settings.linkWidgets || []).filter(w => w.section === sectionKey);
    for (const widget of widgets) {
        const saved = savedLayout?.find(l => l.id === `customLinkWidget-${widget.id}`);

        const item = document.createElement('div');
        item.classList.add('grid-stack-item');
        item.setAttribute('gs-w',     saved ? saved.w : 2);
        item.setAttribute('gs-h',     saved ? saved.h : 2);
        if (saved) {
            item.setAttribute('gs-x', saved.x);
            item.setAttribute('gs-y', saved.y);
        }
        item.setAttribute('gs-min-w', 1);
        item.setAttribute('gs-min-h', 1);
        item.setAttribute('gs-max-w', 12);
        item.setAttribute('gs-max-h', 12);
        item.setAttribute('data-gs-id', `customLinkWidget-${widget.id}`);
        item.innerHTML = `<div class="grid-stack-item-content">${build_link_widget_html(widget, editMode)}</div>`;
        gridStack.makeWidget(item);
        apply_bg_class(item, widget.bgColor);

        if (!editMode) {
            wire_link_click(item, widget);
        }
    }
}

function wire_link_click(itemEl, widget) {
    const inner = itemEl.querySelector('.link-widget-clickable');
    if (!inner) return;
    inner.addEventListener('click', () => {
        // Do not navigate if we are in edit mode (e.g. after toggling without re-render)
        if (gridEditMode) return;
        const url = widget.url;
        // widgets also come from stored settings and JSON configs, so check the url again
        if (!url || !is_safe_url(url)) return;
        if (widget.newTab) {
            window.open(url, '_blank', 'noopener,noreferrer');
        } else {
            window.location.href = url;
        }
    });
}

function add_custom_link_widget(section, label, url, newTab, color, bgColor) {
    const id     = generate_id();
    const widget = { id, section, label, url, newTab, color, bgColor };
    const list   = settings.linkWidgets ? [...settings.linkWidgets] : [];
    list.push(widget);
    set_local_storage_item('linkWidgets', list);
    return widget;
}

function remove_custom_link_widget(id) {
    const list = (settings.linkWidgets || []).filter(w => w.id !== id);
    set_local_storage_item('linkWidgets', list);
}

function populate_link_widget_colors() {
    const colorPicker = document.getElementById('addLinkWidgetColorPicker');
    const bgPicker    = document.getElementById('addLinkWidgetBgColorPicker');
    if (colorPicker) fill_color_picker(colorPicker, STAT_WIDGET_COLORS, 'white-text');
    if (bgPicker)    fill_color_picker(bgPicker,    STAT_WIDGET_BG_COLORS, '');
}

function setup_add_link_widget_modal() {
    populate_link_widget_colors();

    const labelInput = document.getElementById('addLinkWidgetLabel');

    document.getElementById('addLinkWidgetConfirm')?.addEventListener('click', () => {
        const modal    = document.getElementById('addLinkWidgetModal');
        const section  = modal.dataset.pendingSection || 'run';
        const label    = labelInput?.value.trim() || t("widgets.link");
        const url      = document.getElementById('addLinkWidgetUrl')?.value.trim() || '';
        const newTab   = document.getElementById('addLinkWidgetNewTab')?.checked !== false;
        const colorBtn = document.querySelector('#addLinkWidgetColorPicker .stat-color-btn.active');
        const color    = colorBtn?.dataset.color || 'white-text';
        const bgBtn    = document.querySelector('#addLinkWidgetBgColorPicker .stat-color-btn.active');
        const bgColor  = bgBtn?.dataset.color || '';

        if (!url) return;
        if (!is_safe_url(url)) {
            add_alert(t("widgets.linkNotAllowed"), "warning");
            return;
        }

        const widget = add_custom_link_widget(section, label, url, newTab, color, bgColor);

        const capSection = section.charAt(0).toUpperCase() + section.slice(1);
        const grid       = window[`grid${capSection}`];
        if (grid) {
            const item = document.createElement('div');
            item.classList.add('grid-stack-item');
            item.setAttribute('gs-w',     2);
            item.setAttribute('gs-h',     2);
            item.setAttribute('gs-min-w', 1);
            item.setAttribute('gs-min-h', 1);
            item.setAttribute('gs-max-w', 12);
            item.setAttribute('gs-max-h', 12);
            item.setAttribute('data-gs-id', `customLinkWidget-${widget.id}`);
            item.innerHTML = `<div class="grid-stack-item-content">${build_link_widget_html(widget, true)}</div>`;
            grid.makeWidget(item);
            apply_bg_class(item, widget.bgColor);
            apply_widget_control_icons(item);
            const deleteBtn = item.querySelector(`.delete-custom-link-widget[data-widget-id="${widget.id}"]`);
            if (deleteBtn) {
                deleteBtn.addEventListener('click', () => handle_delete_link_widget(widget.id, grid));
            }
        }

        // Push a history snapshot so undo/redo can reverse the add
        document.dispatchEvent(new CustomEvent("layout-user-action"));

        if (labelInput) labelInput.value = '';
        const urlInput = document.getElementById('addLinkWidgetUrl');
        if (urlInput) urlInput.value = '';
        bootstrap.Modal.getInstance(modal)?.hide();
    });
}

function wire_link_delete_buttons(gridStack, sectionKey) {
    const widgets = (settings.linkWidgets || []).filter(w => w.section === sectionKey);
    for (const widget of widgets) {
        const btn = document.querySelector(`.delete-custom-link-widget[data-widget-id="${widget.id}"]`);
        if (btn) {
            btn.addEventListener('click', () => handle_delete_link_widget(widget.id, gridStack));
        }
    }
}

function handle_delete_link_widget(id, gridStack) {
    const el = gridStack?.el?.querySelector(`[data-gs-id="customLinkWidget-${id}"]`);
    if (el && gridStack) {
        gridStack.removeWidget(el);
    }
    remove_custom_link_widget(id);
    document.dispatchEvent(new CustomEvent("layout-user-action"));
}

function open_add_link_widget_modal(sectionKey) {
    const modal = document.getElementById('addLinkWidgetModal');
    if (!modal) return;
    modal.dataset.pendingSection = sectionKey;
    bootstrap.Modal.getOrCreateInstance(modal).show();
}

export {
    render_custom_link_widgets,
    setup_add_link_widget_modal,
    wire_link_delete_buttons,
    open_add_link_widget_modal,
};
