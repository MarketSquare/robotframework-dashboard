import { settings } from "./variables/settings.js";
import { default_language, force_json_config, json_config } from "./variables/data.js";
import { add_alert } from "./common.js";
import { escape_html } from "./escape.js";
import { set_local_storage_item } from "./localstorage.js";
import {
    LANGUAGES,
    DEFAULT_LANGUAGE,
    resolve_language,
    get_language,
    t,
    choose_language,
    translate_element,
    unavailable_language_message,
} from "./i18n/i18n.js";

// the language the dashboard was generated with (--language)
function generated_language() {
    return default_language.includes("placeholder_") ? DEFAULT_LANGUAGE : default_language;
}

let languagePicked = false;

// runs before anything renders: the url (?language=fr) overrides the language picked in the settings,
// which overrides the language the dashboard was generated with
function setup_language() {
    const urlLanguage = new URLSearchParams(window.location.search).get("language");
    const { language, unavailable } = choose_language([urlLanguage, settings.language, generated_language()]);
    if (unavailable !== null) show_unavailable_language_alert(unavailable);
    document.documentElement.lang = language;
    if (language !== DEFAULT_LANGUAGE) {
        translate_element(document);
        apply_chart_language(LANGUAGES[language]);
    }
    setup_language_select(urlLanguage, unavailable === null ? null : language);
}

function show_unavailable_language_alert(code) {
    const { lines, url } = unavailable_language_message(code);
    const link = `<a href="${escape_html(url)}" target="_blank" rel="noopener">${escape_html(url)}</a>`;
    const html = lines.map(line => escape_html(line)).join("<br>").replace(escape_html(url), link);
    add_alert(html, "warning", 30000);
}

// month names and time axis formats of the time scales, and the number format of every axis
function apply_chart_language(language) {
    Chart.defaults.locale = get_language();
    const timeScale = Chart.defaults.scales.time;
    const locale = window.dateFns?.locale?.[language.dateFnsLocale];
    if (locale) timeScale.adapters = { ...timeScale.adapters, date: { ...timeScale.adapters?.date, locale } };
    timeScale.time = { ...timeScale.time, displayFormats: { ...timeScale.time?.displayFormats, ...language.dateFormats } };
}

// "" follows the language the dashboard was generated with; the select shows the language on screen,
// so a language from the url can be changed back to the default. fallbackLanguage is the language
// shown instead of an unavailable one, so picking the stored language still fires a change
function setup_language_select(urlLanguage, fallbackLanguage = null) {
    const select = document.getElementById("languageSelect");
    if (!select) return;
    const generatedName = LANGUAGES[resolve_language(generated_language()) ?? DEFAULT_LANGUAGE].name;
    select.innerHTML = "";
    select.add(new Option(t("settings.languageDefault", { language: generatedName }), ""));
    for (const [code, language] of Object.entries(LANGUAGES)) {
        select.add(new Option(language.name, code));
    }
    select.value = fallbackLanguage ?? resolve_language(urlLanguage) ?? resolve_language(settings.language) ?? "";
    // a forced config would set its language again on the reload
    if (force_json_config && typeof json_config !== "string" && json_config.language !== undefined) {
        select.disabled = true;
        select.title = t("settings.languageForced");
    }
    select.addEventListener("change", () => {
        languagePicked = true;
        set_local_storage_item("language", select.value);
    });
}

function language_was_picked() {
    return languagePicked;
}

// the texts are rendered in many places, so a new language is applied by loading the page again;
// a ?language= in the url would override the new choice, so it is dropped, unless the choice could
// not be stored and the url is the only way it survives the reload
function reload_with_new_language() {
    const url = new URL(window.location.href);
    url.searchParams.delete("language");
    if (settings.language && !language_is_stored()) url.searchParams.set("language", settings.language);
    window.location.replace(url.toString());
}

function language_is_stored() {
    try {
        return JSON.parse(localStorage.getItem("settings"))?.language === settings.language;
    } catch {
        return false;
    }
}

export {
    setup_language,
    language_was_picked,
    reload_with_new_language,
};
