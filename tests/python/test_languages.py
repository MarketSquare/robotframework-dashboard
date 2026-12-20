import re
from pathlib import Path

import pytest

from robotframework_dashboard.languages import (
    LANGUAGES,
    DEFAULT_LANGUAGE,
    resolve_language,
    unavailable_language_message,
)

I18N_DIR = Path(__file__).parent.parent.parent / "robotframework_dashboard" / "js" / "i18n"


@pytest.mark.parametrize(
    "code, expected",
    [
        ("fr", "fr"),
        ("FR", "fr"),
        (" nl ", "nl"),
        ("fr-BE", "fr"),
        ("nl_BE", "nl"),
        ("de-CH", "de"),
        ("en-US", "en"),
        ("it", None),
        ("pt-BR", None),
        ("french", None),
        ("", None),
    ],
)
def test_resolve_language(code, expected):
    assert resolve_language(code) == expected


def test_default_language_is_available():
    assert DEFAULT_LANGUAGE in LANGUAGES


def test_unavailable_language_message_names_the_language_and_links_a_prefilled_issue():
    lines = unavailable_language_message("it")
    assert lines == [
        "language 'it' is not available yet. Available languages: en, fr, de, nl.",
        "Request it at https://github.com/MarketSquare/robotframework-dashboard/issues/new"
        "?title=%5BTranslation%5D%20Add%20Italian%20(it)",
        'Mention the language and its code (e.g. "Italian (it)") and if you can review the translated texts.',
    ]


def test_unavailable_language_message_keeps_the_region_of_the_code():
    assert "Add%20Portuguese%20(pt-BR)" in unavailable_language_message("pt-BR")[1]


def test_unavailable_language_message_without_a_known_name_uses_the_code():
    lines = unavailable_language_message("klingon")
    assert lines[0].startswith("language 'klingon' is not available yet.")
    assert lines[1].endswith("?title=%5BTranslation%5D%20Add%20klingon")


def test_languages_match_the_javascript_registry():
    """languages.py, the LANGUAGES registry in js/i18n/i18n.js and the dictionary files must list the same codes"""
    registry = (I18N_DIR / "i18n.js").read_text(encoding="utf-8")
    block = re.search(r"const LANGUAGES = \{(.*?)\};", registry, re.DOTALL).group(1)
    registered = re.findall(r"^\s*(\w+): LANGUAGE_\w+,", block, re.MULTILINE)
    files = sorted(path.stem for path in I18N_DIR.glob("*.js") if path.stem != "i18n")
    assert registered == list(LANGUAGES)
    assert files == sorted(LANGUAGES)


@pytest.mark.parametrize("code", list(LANGUAGES))
def test_language_names_match_the_dictionaries(code):
    dictionary = (I18N_DIR / f"{code}.js").read_text(encoding="utf-8")
    assert f'name: "{LANGUAGES[code]}",' in dictionary
