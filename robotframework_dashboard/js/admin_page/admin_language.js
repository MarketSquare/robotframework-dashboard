import { add_alert, escape_html } from "./admin_common.js";
import { DEFAULT_LANGUAGE, choose_language, translate_element, unavailable_language_message } from "../i18n/i18n.js";

// the language the server was started with (--language)
const default_language = "placeholder_language";

// the dashboard and the admin page share the localStorage of the server, so the language picked in the
// dashboard settings applies here too; a ?language= in the url overrides it
function setup_language() {
    let storedLanguage = null;
    try {
        storedLanguage = JSON.parse(localStorage.getItem("settings"))?.language ?? null;
    } catch {
        storedLanguage = null;
    }
    const urlLanguage = new URLSearchParams(window.location.search).get("language");
    const serverLanguage = default_language.includes("placeholder_") ? DEFAULT_LANGUAGE : default_language;
    const { language, unavailable } = choose_language([urlLanguage, storedLanguage, serverLanguage]);
    if (unavailable !== null) {
        const { lines, url } = unavailable_language_message(unavailable);
        const link = `<a href="${escape_html(url)}" target="_blank" rel="noopener">${escape_html(url)}</a>`;
        add_alert(lines.map(line => escape_html(line)).join("<br>").replace(escape_html(url), link), "warning", 30000);
    }
    document.documentElement.lang = language;
    if (language !== DEFAULT_LANGUAGE) translate_element(document);
}

export {
    setup_language,
};
