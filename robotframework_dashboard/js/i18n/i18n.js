// Shared by the dashboard and the admin page bundle, so it imports nothing but the dictionaries.
import { LANGUAGE_EN } from "./en.js";
import { LANGUAGE_FR } from "./fr.js";
import { LANGUAGE_DE } from "./de.js";
import { LANGUAGE_NL } from "./nl.js";

// must match LANGUAGES in languages.py (checked by tests/python/test_languages.py)
const LANGUAGES = {
    en: LANGUAGE_EN,
    fr: LANGUAGE_FR,
    de: LANGUAGE_DE,
    nl: LANGUAGE_NL,
};
const DEFAULT_LANGUAGE = "en";
const TRANSLATION_ISSUE_URL = "https://github.com/MarketSquare/robotframework-dashboard/issues/new";
const I18N_ATTRIBUTES = {
    "data-i18n-title": "title",
    "data-i18n-placeholder": "placeholder",
    "data-i18n-aria-label": "aria-label",
};

let currentLanguage = DEFAULT_LANGUAGE;

// the available language for a code, a region code falls back to its base language (fr-BE -> fr)
function resolve_language(code) {
    if (typeof code !== "string") return null;
    const normalized = code.trim().toLowerCase().replace(/_/g, "-");
    if (Object.hasOwn(LANGUAGES, normalized)) return normalized;
    const base = normalized.split("-")[0];
    return Object.hasOwn(LANGUAGES, base) ? base : null;
}

function set_language(code) {
    currentLanguage = resolve_language(code) ?? DEFAULT_LANGUAGE;
    return currentLanguage;
}

function get_language() {
    return currentLanguage;
}

// the text of a key in the current language with its {name} parameters filled in,
// falling back to English and then to the key itself
function t(key, params = {}) {
    const text = LANGUAGES[currentLanguage].translations[key] ?? LANGUAGE_EN.translations[key] ?? key;
    return text.replace(/\{(\w+)\}/g, (match, name) => (Object.hasOwn(params, name) ? String(params[name]) : match));
}

// the text of a key for an amount: key.one or key.other by the plural rules of the language, {count} is the amount
function t_count(key, count, params = {}) {
    const form = new Intl.PluralRules(currentLanguage).select(count) === "one" ? "one" : "other";
    return t(`${key}.${form}`, { count, ...params });
}

// the weekday names, starting on Sunday like Date.getDay()
function weekday_names() {
    const format = new Intl.DateTimeFormat(currentLanguage, { weekday: "long", timeZone: "UTC" });
    // 2023-01-01 is a Sunday
    return Array.from({ length: 7 }, (_, day) => format.format(new Date(Date.UTC(2023, 0, 1 + day))));
}

// an already formatted number with the decimal separator of the language
function format_decimal(text) {
    const separator = new Intl.NumberFormat(currentLanguage).formatToParts(1.5).find(part => part.type === "decimal").value;
    return String(text).replace(".", separator);
}

// a label used inside a sentence, German nouns keep their capital
function inline_label(label) {
    return currentLanguage === "de" ? label : label.toLowerCase();
}

// picks the first requested language that is set, an unavailable one falls back to English
// and is returned as unavailable so the page can tell the user
function choose_language(requested) {
    const code = requested.find(value => typeof value === "string" && value.trim() !== "");
    if (code === undefined) return { language: set_language(DEFAULT_LANGUAGE), unavailable: null };
    const language = resolve_language(code);
    return { language: set_language(language), unavailable: language === null ? code.trim() : null };
}

// translates the data-i18n texts and data-i18n-* attributes below root
function translate_element(root) {
    root.querySelectorAll("[data-i18n]").forEach(element => set_element_text(element, t(element.dataset.i18n)));
    for (const [attribute, target] of Object.entries(I18N_ATTRIBUTES)) {
        root.querySelectorAll(`[${attribute}]`).forEach(element => {
            element.setAttribute(target, t(element.getAttribute(attribute)));
        });
    }
}

// replaces only the text, so child elements such as the info icons of the settings labels stay
function set_element_text(element, text) {
    const node = Array.from(element.childNodes).find(child => child.nodeType === 3 && child.nodeValue.trim() !== "");
    if (!node) {
        element.prepend(text);
        return;
    }
    const value = node.nodeValue;
    node.nodeValue = value.match(/^\s*/)[0] + text + value.match(/\s*$/)[0];
}

// the DataTables language option, English keeps the DataTables defaults
function datatables_language() {
    if (currentLanguage === DEFAULT_LANGUAGE) return {};
    return {
        emptyTable: t("datatables.emptyTable"),
        info: t("datatables.info"),
        infoEmpty: t("datatables.infoEmpty"),
        infoFiltered: t("datatables.infoFiltered"),
        lengthMenu: t("datatables.lengthMenu"),
        loadingRecords: t("datatables.loadingRecords"),
        search: t("datatables.search"),
        zeroRecords: t("datatables.zeroRecords"),
        entries: { _: t("datatables.entries"), 1: t("datatables.entry") },
        aria: {
            orderable: t("datatables.ariaOrderable"),
            orderableReverse: t("datatables.ariaOrderableReverse"),
            orderableRemove: t("datatables.ariaOrderableRemove"),
            paginate: {
                first: t("datatables.ariaFirst"),
                previous: t("datatables.ariaPrevious"),
                next: t("datatables.ariaNext"),
                last: t("datatables.ariaLast"),
            },
        },
    };
}

// DataTables columns with their title translated, the title is the name of the database column
function translate_columns(columns) {
    return columns.map(column => ({ ...column, title: t(`columns.${column.title}`) }));
}

// the same lines as unavailable_language_message in languages.py, always in English; the language
// names come from Intl.DisplayNames here and from its table in languages.py
function unavailable_language_message(code) {
    const value = String(code).trim();
    let name = null;
    if (/^[A-Za-z]{2}([-_][A-Za-z0-9]{2,8})*$/.test(value)) {
        const base = value.toLowerCase().split(/[-_]/)[0];
        try {
            name = new Intl.DisplayNames(["en"], { type: "language", fallback: "none" }).of(base) ?? null;
        } catch {
            name = null;
        }
    }
    const language = name ? `${name} (${value})` : value;
    const url = `${TRANSLATION_ISSUE_URL}?title=${encodeURIComponent(`[Translation] Add ${language}`)}`;
    return {
        lines: [
            `language '${value}' is not available yet. Available languages: ${Object.keys(LANGUAGES).join(", ")}.`,
            `Request it at ${url}`,
            'Mention the language and its code (e.g. "Italian (it)") and if you can review the translated texts.',
        ],
        url,
    };
}

export {
    LANGUAGES,
    DEFAULT_LANGUAGE,
    resolve_language,
    set_language,
    get_language,
    t,
    t_count,
    weekday_names,
    format_decimal,
    inline_label,
    choose_language,
    translate_element,
    datatables_language,
    translate_columns,
    unavailable_language_message,
};
