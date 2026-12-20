import { describe, it, expect, afterEach, vi } from 'vitest';

vi.mock('@js/variables/data.js', () => import('./mocks/data.js'));
vi.mock('@js/variables/graphs.js', () => import('./mocks/graphs.js'));

import { readFileSync, readdirSync, statSync } from 'fs';
import { join, resolve } from 'path';
import {
    LANGUAGES,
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
} from '@js/i18n/i18n.js';
import { graphMetadata } from '@js/variables/graphmetadata.js';
import { get_information_texts } from '@js/variables/information.js';
import { STAT_WIDGET_DEFS } from '@js/variables/statwidgetdefs.js';
import { CUSTOM_GRAPH_PRESETS } from '@js/customgraphs/presets.js';

const PACKAGE_DIR = resolve(import.meta.dirname, '../../robotframework_dashboard');
const TEMPLATES = ['dashboard.html', 'admin.html'].map(name => join(PACKAGE_DIR, 'templates', name));
const ENGLISH = LANGUAGES.en.translations;
const TIME_UNITS = ['datetime', 'millisecond', 'second', 'minute', 'hour', 'day', 'week', 'month', 'quarter', 'year'];

function js_files(dir) {
    return readdirSync(dir).flatMap(name => {
        const path = join(dir, name);
        return statSync(path).isDirectory() ? js_files(path) : path.endsWith('.js') ? [path] : [];
    });
}

function placeholders(text) {
    return [...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();
}

// the text before the first child element, the part set_element_text replaces
function template_texts() {
    const texts = [];
    for (const template of TEMPLATES) {
        const html = readFileSync(template, 'utf8');
        for (const match of html.matchAll(/data-i18n="([^"]+)"[^>]*>([^<]*)/g)) {
            const text = match[2].replace(/\s+/g, ' ').trim().replace(/&amp;/g, '&');
            texts.push({ template, key: match[1], text });
        }
    }
    return texts;
}

afterEach(() => set_language('en'));

describe('resolve_language', () => {
    it.each([
        ['fr', 'fr'], ['FR', 'fr'], [' nl ', 'nl'], ['fr-BE', 'fr'], ['nl_BE', 'nl'], ['en-US', 'en'],
        ['it', null], ['pt-BR', null], ['', null], [null, null], [undefined, null],
    ])('%s -> %s', (code, expected) => {
        expect(resolve_language(code)).toBe(expected);
    });
});

describe('choose_language', () => {
    it('uses the first requested language that is set', () => {
        expect(choose_language([null, '', 'fr-BE', 'nl'])).toEqual({ language: 'fr', unavailable: null });
        expect(get_language()).toBe('fr');
    });

    it('falls back to English and reports an unavailable language instead of trying the next one', () => {
        expect(choose_language(['it', 'fr'])).toEqual({ language: 'en', unavailable: 'it' });
        expect(get_language()).toBe('en');
    });

    it('is English when nothing is requested', () => {
        expect(choose_language([null, undefined, ' '])).toEqual({ language: 'en', unavailable: null });
    });
});

describe('t', () => {
    it('returns the text of the current language', () => {
        expect(t('menu.overview')).toBe('Overview');
        set_language('fr');
        expect(t('menu.overview')).toBe("Vue d'ensemble");
    });

    it('falls back to English for a key the language does not have yet', () => {
        set_language('nl');
        const translations = LANGUAGES.nl.translations;
        const saved = translations['menu.overview'];
        delete translations['menu.overview'];
        try {
            expect(t('menu.overview')).toBe('Overview');
        } finally {
            translations['menu.overview'] = saved;
        }
    });

    it('shows an unknown key as the key itself', () => {
        expect(t('no.such.key')).toBe('no.such.key');
    });

    it('fills in parameters and leaves unknown ones as they are', () => {
        set_language('de');
        expect(t('settings.languageDefault', { language: 'Deutsch' })).toBe('Standard (Deutsch)');
        expect(t('settings.languageDefault')).toBe('Standard ({language})');
    });
});

describe('t_count', () => {
    it.each([
        ['en', 0, '0 runs'], ['en', 1, '1 run'], ['en', 2, '2 runs'],
        ['fr', 0, '0 exécution'], ['fr', 1, '1 exécution'], ['fr', 2, '2 exécutions'],
        ['de', 1, '1 Lauf'], ['de', 2, '2 Läufe'],
    ])('%s %i uses the plural rules of the language', (code, count, expected) => {
        set_language(code);
        const start = t_count('messages.runsWithMessage', count).split(' ').slice(0, 2).join(' ');
        expect(start).toBe(expected);
    });
});

describe('weekday_names', () => {
    it('starts on Sunday like Date.getDay()', () => {
        expect(weekday_names()).toEqual(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);
        set_language('nl');
        expect(weekday_names()[0]).toBe('zondag');
        expect(weekday_names()[6]).toBe('zaterdag');
    });
});

describe('format_decimal', () => {
    it('uses the decimal separator of the language', () => {
        expect(format_decimal('12.5')).toBe('12.5');
        set_language('de');
        expect(format_decimal('12.5')).toBe('12,5');
        expect(format_decimal(3)).toBe('3');
    });
});

describe('inline_label', () => {
    it('is lowercase, except in German where nouns keep their capital', () => {
        expect(inline_label('Run tags')).toBe('run tags');
        set_language('de');
        expect(inline_label('Dauer')).toBe('Dauer');
    });
});

describe('translate_columns', () => {
    it('keeps the database column names in English', () => {
        expect(translate_columns([{ title: 'elapsed_s', type: 'num' }])).toEqual([{ title: 'elapsed_s', type: 'num' }]);
    });

    it('translates the title and leaves the given columns as they are', () => {
        const columns = [{ title: 'elapsed_s', type: 'num' }];
        set_language('nl');
        expect(translate_columns(columns)).toEqual([{ title: 'Duur (s)', type: 'num' }]);
        expect(columns[0].title).toBe('elapsed_s');
    });
});

describe('translate_element', () => {
    function text_node(value) {
        return { nodeType: 3, nodeValue: value };
    }

    it('replaces the text and keeps child elements and surrounding whitespace', () => {
        const icon = { nodeType: 1 };
        const label = { childNodes: [text_node('\n  '), text_node('Language '), icon], dataset: { i18n: 'settings.language' } };
        const button = { childNodes: [], dataset: { i18n: 'common.close' }, prepend(text) { this.childNodes.unshift(text_node(text)); } };
        const input = { attributes: { 'data-i18n-placeholder': 'menu.tables' }, getAttribute(name) { return this.attributes[name]; }, setAttribute(name, value) { this.attributes[name] = value; } };
        const root = {
            querySelectorAll(selector) {
                if (selector === '[data-i18n]') return [label, button];
                if (selector === '[data-i18n-placeholder]') return [input];
                return [];
            },
        };
        set_language('nl');
        translate_element(root);
        expect(label.childNodes.map(node => node.nodeValue)).toEqual(['\n  ', 'Taal ', undefined]);
        expect(label.childNodes[2]).toBe(icon);
        expect(button.childNodes[0].nodeValue).toBe('Sluiten');
        expect(input.attributes.placeholder).toBe('Tabellen');
    });
});

describe('datatables_language', () => {
    it('keeps the DataTables defaults in English', () => {
        expect(datatables_language()).toEqual({});
    });

    it('translates the DataTables texts', () => {
        set_language('fr');
        const language = datatables_language();
        expect(language.search).toBe('Rechercher :');
        expect(language.entries).toEqual({ _: 'entrées', 1: 'entrée' });
        expect(language.aria.orderable).toBe(': activer pour trier');
        expect(language.aria.paginate.next).toBe('Page suivante');
    });
});

describe('unavailable_language_message', () => {
    it('has the same lines as the CLI (languages.py)', () => {
        const url = 'https://github.com/MarketSquare/robotframework-dashboard/issues/new?title=%5BTranslation%5D%20Add%20Italian%20(it)';
        expect(unavailable_language_message('it')).toEqual({
            lines: [
                "language 'it' is not available yet. Available languages: en, fr, de, nl.",
                `Request it at ${url}`,
                'Mention the language and its code (e.g. "Italian (it)") and if you can review the translated texts.',
            ],
            url,
        });
    });

    it('uses the code when it is not a language code', () => {
        expect(unavailable_language_message('<b>x</b>').url).toMatch(/Add%20%3Cb%3Ex%3C%2Fb%3E$/);
    });
});

describe('dictionaries', () => {
    const others = Object.keys(LANGUAGES).filter(code => code !== 'en');

    it.each(others)('%s has no keys that English does not have', code => {
        const unknown = Object.keys(LANGUAGES[code].translations).filter(key => !(key in ENGLISH));
        expect(unknown).toEqual([]);
    });

    it.each(others)('%s uses the same {parameters} as English', code => {
        const mismatched = Object.entries(LANGUAGES[code].translations)
            .filter(([key, text]) => key in ENGLISH && placeholders(text).join() !== placeholders(ENGLISH[key]).join())
            .map(([key]) => key);
        expect(mismatched).toEqual([]);
    });

    it.each(others)('%s has a date-fns locale and a format for every time unit', code => {
        expect(LANGUAGES[code].dateFnsLocale).toBeTruthy();
        expect(Object.keys(LANGUAGES[code].dateFormats).sort()).toEqual([...TIME_UNITS].sort());
    });

    // at runtime a missing key shows English, but a text added to en.js should not stay English unnoticed
    it.each(others)('%s translates every English text', code => {
        const missing = Object.keys(ENGLISH).filter(key => !(key in LANGUAGES[code].translations));
        expect(missing).toEqual([]);
    });

    it.each(Object.keys(LANGUAGES))('%s has no empty texts and a .one for every .other', code => {
        const { translations } = LANGUAGES[code];
        const broken = Object.keys(translations).filter(key => !translations[key].trim()
            || (key.endsWith('.other') && !(key.replace(/other$/, 'one') in translations)));
        expect(broken).toEqual([]);
    });

    // the rules of the stat widget and custom graph dialogs, a default title has to fit in them
    it.each(Object.keys(LANGUAGES))('%s has default titles that fit the title inputs', code => {
        const { translations } = LANGUAGES[code];
        const tooLong = Object.keys(translations).filter(key =>
            (key.startsWith('stats.') && translations[key].length > 40)
            || (/^presets\..*\.title$/.test(key) && translations[key].length > 60));
        expect(tooLong).toEqual([]);
    });
});

describe('keys used in the templates and the code', () => {
    it('every data-i18n key of the templates exists in English', () => {
        const unknown = template_texts().filter(({ key }) => !(key in ENGLISH)).map(({ key }) => key);
        expect(unknown).toEqual([]);
    });

    it('the templates keep the English text of their data-i18n key', () => {
        const different = template_texts()
            .filter(({ key, text }) => key in ENGLISH && text !== ENGLISH[key])
            .map(({ key, text }) => `${key}: "${text}" != "${ENGLISH[key]}"`);
        expect(different).toEqual([]);
    });

    it('every data-i18n-* attribute, t(), t_count() and ...Key key in the code exists in English', () => {
        const sources = [...TEMPLATES, ...js_files(join(PACKAGE_DIR, 'js'))].map(path => readFileSync(path, 'utf8'));
        const keys = new Set();
        for (const source of sources) {
            for (const match of source.matchAll(/data-i18n-[a-z-]+="([^"]+)"/g)) keys.add(match[1]);
            for (const match of source.matchAll(/\bt\(\s*["']([^"']+)["']/g)) keys.add(match[1]);
            for (const match of source.matchAll(/\bt_count\(\s*["']([^"']+)["']/g)) keys.add(`${match[1]}.other`);
            for (const match of source.matchAll(/\w+Key: ["'](\w+(?:\.\w+)+)["']/g)) keys.add(match[1]);
        }
        expect(keys.size).toBeGreaterThan(300);
        expect([...keys].filter(key => !(key in ENGLISH))).toEqual([]);
    });

    it('every key built from a name in the code exists in English', () => {
        const presetTexts = CUSTOM_GRAPH_PRESETS.flatMap(({ key, spec }) => [
            `presets.${key}.label`, `presets.${key}.description`, ...(spec ? [`presets.${key}.title`] : []),
        ]);
        const unifiedGraphs = graphMetadata.filter(({ key, label }) => !/^(Compare|Table) /.test(label)
            && label !== 'Run Donut Total' && label !== 'Suite Folder Fail Donut').map(({ key }) => `graphs.${key}`);
        const columns = ['tables.js', 'notes.js']
            .map(name => readFileSync(join(PACKAGE_DIR, 'js/graph_creation', name), 'utf8'))
            .flatMap(source => [...source.matchAll(/(?:title: |_column\()"(\w+)"/g)].map(match => `columns.${match[1]}`));
        const keys = [...presetTexts, ...unifiedGraphs, ...columns, ...STAT_WIDGET_DEFS.map(({ key }) => `stats.${key}`)];
        expect(keys.filter(key => !(key in ENGLISH))).toEqual([]);
    });

    it('the graph html only holds texts that exist in English', () => {
        const unknown = graphMetadata.flatMap(({ html = '' }) => [...html.matchAll(/data-i18n="([^"]+)"[^>]*>([^<]*)/g)])
            .filter(([, key, text]) => ENGLISH[key] !== text.trim()).map(([, key]) => key);
        expect(unknown).toEqual([]);
    });

    it('every tooltip has a text', () => {
        const unknown = Object.entries(get_information_texts()).filter(([, text]) => /^\w+(\.\w+)+$/m.test(text));
        expect(unknown).toEqual([]);
    });
});
