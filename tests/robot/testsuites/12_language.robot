*** Settings ***
Documentation    This testsuite covers the language of the dashboard: the --language default, the
...              language picked in the settings and the ?language= of the url

Resource    ../resources/keywords/dashboard-keywords.resource
Resource    ../resources/keywords/general-keywords.resource

Suite Setup    Start Browser
Suite Teardown    Close Browser
Test Setup    Generate Shared Dashboard
Test Teardown    Close Dashboard


*** Test Cases ***
English Is The Default Language
    Open Dashboard
    Dashboard Language Should Be    en
    Browser.Get Text    id=menuOverview    ==    Overview
    Get Selected Options    id=languageSelect    text    ==    Default (English)

Language Picked In The Settings Translates The Dashboard And Survives A Reload
    Open Dashboard
    Pick Language    nl
    Setting Should Be    language    nl
    Dashboard Language Should Be    nl
    Browser.Get Text    id=menuOverview    ==    Overzicht
    Browser.Get Text    id=menuCompare    ==    Vergelijken
    Reload Dashboard
    Dashboard Language Should Be    nl
    Pick Language    ${EMPTY}
    Dashboard Language Should Be    en
    Browser.Get Text    id=menuOverview    ==    Overview

Generated Language Is The Default And The Settings Override It
    Generate Shared Dashboard Variant    de    --language de
    Open Dashboard
    Dashboard Language Should Be    de
    Browser.Get Text    id=menuOverview    ==    Übersicht
    Get Selected Options    id=languageSelect    text    ==    Standard (Deutsch)
    Pick Language    fr
    Dashboard Language Should Be    fr
    Browser.Get Text    id=menuOverview    ==    Vue d'ensemble

Language In The Url Overrides The Settings And Translates Tables And Time Axes
    Open Dashboard
    Pick Language    de
    Open Dashboard With Query    language=nl-BE
    Dashboard Language Should Be    nl
    ${chart_language}    Evaluate JavaScript    ${None}
    ...    () => [Chart.defaults.locale, Chart.defaults.scales.time.time.displayFormats.day, typeof Chart.defaults.scales.time.adapters.date.locale.localize.month]
    Should Be Equal    ${chart_language}    ${{ ["nl", "d MMM", "function"] }}
    Open Tables Page
    Browser.Get Text    id=runTable_info    *=    resultaten

Picking A Language Drops The Language Of The Url
    Open Dashboard
    Open Dashboard With Query    language=fr
    Pick Language    nl
    Dashboard Language Should Be    nl
    ${search}    Evaluate JavaScript    ${None}    () => window.location.search
    Should Not Contain    ${search}    language=

The Default Language Can Be Picked Over The Language Of The Url
    Open Dashboard
    Open Dashboard With Query    language=fr
    Get Selected Options    id=languageSelect    value    ==    fr
    Pick Language    ${EMPTY}
    Dashboard Language Should Be    en

Unavailable Language Shows English With A Request Link
    Open Dashboard
    Open Dashboard With Query    language=it
    Dashboard Language Should Be    en
    Browser.Get Text    id=menuOverview    ==    Overview
    Browser.Get Text    id=alertContainer    *=    language 'it' is not available yet. Available languages: en, fr, de, nl.
    Get Attribute    css=#alertContainer a    href    *=    title=%5BTranslation%5D%20Add%20Italian%20(it)

Unavailable Language In The Url Shows The Language On Screen In The Settings
    Open Dashboard
    Pick Language    fr
    Open Dashboard With Query    language=it
    Dashboard Language Should Be    en
    Get Selected Options    id=languageSelect    value    ==    en
    Pick Language    fr
    Dashboard Language Should Be    fr

Filter Search Finds The Translated Labels
    Open Dashboard
    Open Dashboard With Query    language=fr
    Open Filter Dialog
    Click    selector=id=selectProjectVersion
    Fill Text    selector=id=projectVersionCheckBoxesFilter    txt=aucun
    Get Element States    css=#projectVersionList li:has(input[value="None"])    contains    visible
    Get Element States    css=#projectVersionList li:has(input[value="All"])    contains    hidden
    Get Checkbox State    id=projectVersionInputItemNone    ==    checked

Language Picked In The Settings Survives A Forced JSON Config Without A Language
    Generate Shared Dashboard Variant    forced    --forcejsonconfig
    Open Dashboard
    Pick Language    nl
    Dashboard Language Should Be    nl
    Setting Should Be    language    nl

Graphs And Tables Built In JavaScript Are Translated
    Open Dashboard
    Open Dashboard With Query    language=de
    Open Dashboard Page
    Browser.Get Text    id=runStatisticsTitle    ==    Statistik
    Browser.Get Text    id=runTitle    *=    Statistik der Läufe
    ${legend}    Evaluate JavaScript    ${None}
    ...    () => Chart.getChart("runStatisticsGraph").data.datasets.map(dataset => dataset.label)
    Should Be Equal    ${legend}    ${{ ["Fehlgeschlagen", "Übersprungen", "Bestanden"] }}
    Open Tables Page
    ${columns}    Evaluate JavaScript    ${None}
    ...    () => [1, 7].map(index => window.runTable.column(index).header().textContent)
    Should Be Equal    ${columns}    ${{ ["Vollständiger Name", "Dauer (s)"] }}
