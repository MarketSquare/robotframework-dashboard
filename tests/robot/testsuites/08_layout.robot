*** Settings ***
Documentation    This testsuite covers the layout editor of the generated HTML dashboard: hiding, resizing
...              and reordering GridStack graphs and sections, undo/redo, the custom stat and link widgets and the
...              custom graphs.
...              Every change is asserted in the DOM and in localStorage, and proven to survive a reload.

Resource    ../resources/keywords/dashboard-keywords.resource
Resource    ../resources/keywords/general-keywords.resource

Suite Setup    Start Browser
Suite Teardown    Close Browser
Test Setup    Run Keywords    Generate Shared Dashboard    Open Dashboard
Test Teardown    Close Dashboard


*** Test Cases ***
Hidden Graph Is Saved And Stays Hidden After Reload
    Grid Should Contain Graph    gridRun    Run Donut
    Enter Layout Edit Mode
    Hide Graph In Layout Editor    runDonut
    Graph Should Be Marked Hidden In Layout Editor    runDonut
    Save Layout
    Grid Should Not Contain Graph    gridRun    Run Donut
    # hidden graphs keep rendering in the section's hidden container so their data stays computed
    Get Element Count    selector=css=#runDataHidden #runDonutGraph    assertion_operator===    assertion_expected=1
    ${settings}    Get Settings From Local Storage
    Should Contain    ${settings}[view][dashboard][graphs][hide]    Run Donut
    Reload Dashboard
    Grid Should Not Contain Graph    gridRun    Run Donut
    Enter Layout Edit Mode
    Show Graph In Layout Editor    runDonut
    Save Layout
    Grid Should Contain Graph    gridRun    Run Donut

Resized Graph Is Saved And Restored After Reload
    Enter Layout Edit Mode
    Resize Graph In Layout Editor    gridRun    Run Statistics    8    6
    Save Layout
    ${layout}    Get Saved Graph Layout    gridRun    Run Statistics
    Should Be Equal As Integers    ${layout}[w]    8
    Should Be Equal As Integers    ${layout}[h]    6
    Reload Dashboard
    ${w}    ${h}    Get Graph Size In Grid    gridRun    Run Statistics
    Should Be Equal As Integers    ${w}    8
    Should Be Equal As Integers    ${h}    6

Undo And Redo Revert And Reapply A Layout Change
    Enter Layout Edit Mode
    Hide Graph In Layout Editor    runDonut
    Graph Should Be Marked Hidden In Layout Editor    runDonut
    Undo Layout Change
    Graph Should Be Marked Shown In Layout Editor    runDonut
    Redo Layout Change
    Graph Should Be Marked Hidden In Layout Editor    runDonut
    Save Layout
    Grid Should Not Contain Graph    gridRun    Run Donut

Reordered And Hidden Sections Are Saved And Restored After Reload
    Enter Layout Edit Mode
    Move Section Down In Layout Editor    run
    Hide Section In Layout Editor    test
    Save Layout
    ${settings}    Get Settings From Local Storage
    Should Be Equal    ${settings}[view][dashboard][sections][show]    ${{ ["Suite Statistics", "Run Statistics", "Keyword Statistics"] }}
    Should Be Equal    ${settings}[view][dashboard][sections][hide]    ${{ ["Test Statistics"] }}
    Reload Dashboard
    ${order}    Get Dashboard Section Order
    Should Be Equal    ${order}
    ...    ${{ ["suiteStatisticsSection", "runStatisticsSection", "keywordStatisticsSection", "testStatisticsSection:hidden"] }}

Custom Stat Widget Is Added, Saved And Deleted
    Enter Layout Edit Mode
    Add Stat Widget    run    run.passedRuns    My Passed Runs
    ${widgets}    Get Stat Widgets In Grid    gridRun
    Length Should Be    ${widgets}    1
    Should Be Equal    ${widgets}[0][0]    My Passed Runs
    Should Not Be Empty    ${widgets}[0][1]
    Save Layout
    Reload Dashboard
    ${widgets}    Get Stat Widgets In Grid    gridRun
    Should Be Equal    ${widgets}[0][0]    My Passed Runs
    ${settings}    Get Settings From Local Storage
    Length Should Be    ${settings}[statWidgets]    1
    Should Be Equal    ${settings}[statWidgets][0][statKey]    run.passedRuns
    Enter Layout Edit Mode
    Delete First Custom Widget    stat
    Save Layout
    ${widgets}    Get Stat Widgets In Grid    gridRun
    Should Be Empty    ${widgets}
    ${settings}    Get Settings From Local Storage
    Should Be Empty    ${settings}[statWidgets]

Custom Link Widget Is Added, Saved And Deleted
    Enter Layout Edit Mode
    Add Link Widget    suite    Docs    https://example.com/docs
    ${widgets}    Get Link Widgets In Grid    gridSuite
    Should Be Equal    ${widgets}    ${{ [["Docs", "https://example.com/docs"]] }}
    Save Layout
    Reload Dashboard
    ${widgets}    Get Link Widgets In Grid    gridSuite
    Should Be Equal    ${widgets}    ${{ [["Docs", "https://example.com/docs"]] }}
    ${settings}    Get Settings From Local Storage
    Should Be Equal    ${settings}[linkWidgets][0][url]    https://example.com/docs
    Enter Layout Edit Mode
    Delete First Custom Widget    link
    Save Layout
    ${widgets}    Get Link Widgets In Grid    gridSuite
    Should Be Empty    ${widgets}

Custom Graph From A Preset Is Added, Saved And Deleted
    Enter Layout Edit Mode
    Add Custom Graph From Preset    run    mostFailed
    ${graphs}    Get Custom Graphs In Grid    gridRun
    Length Should Be    ${graphs}    1
    Should Be Equal    ${graphs}[0][0]    Most failed tests
    Should Be True    0 < len($graphs[0][1]) <= 10
    Save Layout
    Reload Dashboard
    ${graphs}    Get Custom Graphs In Grid    gridRun
    Should Be Equal    ${graphs}[0][0]    Most failed tests
    ${settings}    Get Settings From Local Storage
    Should Be Equal    ${settings}[customGraphs][0][metric][agg]    fail_count
    Enter Layout Edit Mode
    Delete First Custom Graph    gridRun
    Save Layout
    ${graphs}    Get Custom Graphs In Grid    gridRun
    Should Be Empty    ${graphs}
    ${settings}    Get Settings From Local Storage
    Should Be Empty    ${settings}[customGraphs]

Custom Graph Built From Scratch Follows Its Edits
    Enter Layout Edit Mode
    Open Custom Graph Builder    test
    Pick Custom Graph Preset    ${EMPTY}
    Set Custom Graph X Axis    project_version
    Save Custom Graph
    ${graphs}    Get Custom Graphs In Grid    gridTest
    Should Be Equal    ${graphs}[0][2]    ${{ ["Passed", "Failed", "Skipped"] }}
    Should Contain    ${graphs}[0][1]    1.0
    Edit First Custom Graph    gridTest
    Set Custom Graph Chart Type    table
    Save Custom Graph
    Get Element Count    selector=css=#gridTest .custom-graph-table tbody tr    assertion_operator===    assertion_expected=${{ len($graphs[0][1]) }}
    Save Layout
    Reload Dashboard
    ${settings}    Get Settings From Local Storage
    Should Be Equal    ${settings}[customGraphs][0][viz][type]    table

Custom Graph Definition Is Pasted In The JSON Tab
    Enter Layout Edit Mode
    Add Custom Graph From JSON    suite
    ...    {"title": "Pass rate per run", "source": "runs", "x": {"field": "run"}, "metric": {"agg": "pass_rate"}, "viz": {"type": "line"}}
    ${graphs}    Get Custom Graphs In Grid    gridSuite
    Should Be Equal    ${graphs}[0][0]    Pass rate per run
    Should Be Equal As Integers    ${graphs}[0][3]    18
    Edit First Custom Graph    gridSuite
    Click    selector=id=customGraphJsonTab-tab
    Get Property    selector=id=customGraphJson    property=value    assertion_operator=contains    assertion_expected="pass_rate"

Deleting A Custom Graph Is Undone And Redone
    Enter Layout Edit Mode
    Add Custom Graph From Preset    keyword    keywordTimePerLibrary
    Delete First Custom Graph    gridKeyword
    ${graphs}    Get Custom Graphs In Grid    gridKeyword
    Should Be Empty    ${graphs}
    Undo Layout Change
    ${graphs}    Get Custom Graphs In Grid    gridKeyword
    Should Be Equal    ${graphs}[0][0]    Keyword time per library
    Redo Layout Change
    ${graphs}    Get Custom Graphs In Grid    gridKeyword
    Should Be Empty    ${graphs}

Custom Graph From A Settings JSON Without An Id Is Rendered
    [Documentation]    Graphs written by hand into a (--jsonconfig) settings JSON may leave out id and section.
    Apply Settings JSON
    ...    s.customGraphs = [{ title: "From config", source: "tests", x: { field: "run" }, series: { field: "status" }, metric: { agg: "count" }, viz: { type: "stacked_bar" } }]
    ${graphs}    Get Custom Graphs In Grid    gridRun
    Should Be Equal    ${graphs}[0][0]    From config
    Length Should Be    ${graphs}[0][1]    18
    Should Be Equal    ${graphs}[0][2]    ${{ ["Passed", "Failed", "Skipped"] }}

Custom Graph With An Inverted Order Shows The Most Recent Run First
    [Documentation]    Invert order in the builder reverses the X axis values and is saved as invertOrder.
    Enter Layout Edit Mode
    Open Custom Graph Builder    run
    Pick Custom Graph Preset    ${EMPTY}
    Save Custom Graph
    ${graphs}    Get Custom Graphs In Grid    gridRun
    ${labels}    Set Variable    ${graphs}[0][1]
    Edit First Custom Graph    gridRun
    Invert Custom Graph Order
    Save Custom Graph
    ${graphs}    Get Custom Graphs In Grid    gridRun
    Should Be Equal    ${graphs}[0][1]    ${{ list(reversed($labels)) }}
    Save Layout
    Reload Dashboard
    ${settings}    Get Settings From Local Storage
    Should Be Equal    ${settings}[customGraphs][0][invertOrder]    ${True}

Custom Graph With Columns Per View Scrolls Through The Runs
    [Documentation]    A graph with viz.columns shows that many runs at a time, the most recent ones first;
    ...    its scrollbar and shift + wheel over the chart page through the other runs.
    Apply Settings JSON
    ...    s.customGraphs = [{ id: "scroll", section: "run", title: "Scrolling", source: "tests", x: { field: "run" }, series: { field: "status" }, metric: { agg: "count" }, viz: { type: "stacked_bar", columns: 5 } }]
    Wait For Function    () => !!document.querySelector("#customGraph-scroll-body .custom-graph-scrollbar")    timeout=10s
    ${range}    Get Custom Graph X Range    scroll
    Should Be Equal    ${range}    ${{ [13, 17] }}
    Evaluate JavaScript    ${None}
    ...    () => { document.querySelector("#customGraph-scroll-body .custom-graph-scrollbar").scrollLeft = 0; }
    Wait For Function    () => Chart.getChart(document.getElementById("customGraph-scroll-graph")).scales.x.min === 0    timeout=5s
    ${range}    Get Custom Graph X Range    scroll
    Should Be Equal    ${range}    ${{ [0, 4] }}
    Hover    selector=id=customGraph-scroll-graph
    Keyboard Key    down    Shift
    Mouse Wheel    0    100
    Keyboard Key    up    Shift
    Wait For Function    () => Chart.getChart(document.getElementById("customGraph-scroll-graph")).scales.x.min > 0    timeout=5s
    ${range}    Get Custom Graph X Range    scroll
    Should Be Equal As Integers    ${{ ${range}[1] - ${range}[0] }}    4

Custom Graph Opens The Log Of A Clicked Value Or Lets You Pick A Run
    [Documentation]    A bar over project versions holds several runs: a click lists them newest first and opens
    ...    the log of the picked one; a click on its axis label lists them too. A heatmap cell of one test in one run opens its log at that test.
    [Setup]    Run Keywords    Generate Dashboard With Logs    Open Dashboard
    Apply Settings JSON
    ...    s.customGraphs = [{ id: "versions", section: "run", title: "Runs per version", source: "runs", x: { field: "project_version" }, metric: { agg: "count" }, viz: { type: "bar" } }, { id: "token", section: "run", title: "Token test", source: "tests", where: [{ field: "full_name", op: "is", value: "WebshopAPI.Auth Tokens.Obtain Token With Valid Credentials" }], x: { field: "run" }, series: { field: "name" }, metric: { agg: "count" }, viz: { type: "heatmap" } }]
    Wait For Function    () => !!Chart.getChart(document.getElementById("customGraph-token-graph"))    timeout=10s
    Record Opened Logs
    ${labels}    Evaluate JavaScript    ${None}    () => Chart.getChart(document.getElementById("customGraph-versions-graph")).data.labels
    Should Be Equal    ${labels}[0]    1.0
    Click Custom Graph Value    versions    0    0
    Wait For Modal Opened    customGraphRunsModal
    ${runs}    Get Runs In Custom Graph Runs Modal
    Length Should Be    ${runs}    7
    Should Start With    ${runs}[0]    2026-08-22 10:15:27
    Click    selector=css=#customGraphRunsList .custom-graph-run-log >> nth=0
    Wait For Elements State    selector=id=customGraphRunsModal    state=hidden    timeout=10s
    ${urls}    Get Opened Logs
    Length Should Be    ${urls}    1
    Should End With    ${urls}[0]    log-20260822-101527.html
    # the label of a column lists the same runs as its bar
    Click Custom Graph Axis Label    versions    0
    Wait For Modal Opened    customGraphRunsModal
    ${runs}    Get Runs In Custom Graph Runs Modal
    Length Should Be    ${runs}    7
    Click    selector=id=closeCustomGraphRuns
    Wait For Elements State    selector=id=customGraphRunsModal    state=hidden    timeout=10s
    # the last column is the most recent run with the test
    ${columns}    Evaluate JavaScript    ${None}    () => Chart.getChart(document.getElementById("customGraph-token-graph")).data.datasets[0].data.length
    Click Custom Graph Value    token    0    ${{ $columns - 1 }}
    Wait For Function    () => window.openedLogs.length === 2    timeout=5s
    ${urls}    Get Opened Logs
    Should End With    ${urls}[1]    log-20260910-060011.html#s1-s1-t1
    [Teardown]    Run Keywords    Close Dashboard    Remove Database And Dashboard With Index

Custom Graph Follows The Section Filters When Enabled
    Enter Layout Edit Mode
    Open Custom Graph Builder    test
    Pick Custom Graph Preset    slowestTests
    Follow Section Filters In Custom Graph Builder
    Save Custom Graph
    Save Layout
    Select Test In Test Statistics    Download Invoice
    ${graphs}    Get Custom Graphs In Grid    gridTest
    Should Be Equal    ${graphs}[0][1]    ${{ ["Download Invoice"] }}
    Select Test In Test Statistics    All
    ${graphs}    Get Custom Graphs In Grid    gridTest
    Should Be True    len($graphs[0][1]) > 1

Custom Graph Shows More Values In Fullscreen
    [Documentation]    A limited graph shows five times its limit in fullscreen, like the built-in top 10 -> top 50.
    Enter Layout Edit Mode
    Add Custom Graph From Preset    run    mostFailed
    Save Layout
    ${graphs}    Get Custom Graphs In Grid    gridRun
    Length Should Be    ${graphs}[0][1]    10
    Open First Custom Graph In Fullscreen    gridRun
    ${graphs}    Get Custom Graphs In Grid    gridRun
    Should Be True    len($graphs[0][1]) > 10
    Close Custom Graph Fullscreen With Escape
    ${graphs}    Get Custom Graphs In Grid    gridRun
    Length Should Be    ${graphs}[0][1]    10

Custom Graph Heatmap Shows A Cell Per Run And Test
    Enter Layout Edit Mode
    Add Custom Graph From Preset    run    failureHeatmap
    ${type}    Evaluate JavaScript    ${None}
    ...    () => Chart.getChart(document.querySelector('#gridRun [data-gs-id^="customGraph-"] canvas')).config.type
    Should Be Equal    ${type}    matrix
    ${graphs}    Get Custom Graphs In Grid    gridRun
    Should Be Equal    ${graphs}[0][0]    Failure heatmap
    # one cell per (run, test that failed at least once): 18 runs times at least one test
    Should Be True    ${graphs}[0][3] >= 18 and ${graphs}[0][3] % 18 == 0

All Stat Widgets Of A Section Are Added From The All Tab
    [Documentation]    The "All" tab lists every stat of the section with a toggle and an editable title;
    ...    reopening it marks the stats that already have a widget.
    Enter Layout Edit Mode
    Open Add All Stat Widgets Tab    run
    Get Element Count    selector=css=#addAllWidgetsList .add-all-widgets-toggle    assertion_operator===    assertion_expected=7
    Uncheck Checkbox    selector=id=addAllWidgetsToggle-run.skippedRuns
    Fill Text    selector=id=addAllWidgetsTitle-run.totalRuns    txt=Total Runs
    Confirm Add All Stat Widgets
    ${widgets}    Get Stat Widgets In Grid    gridRun
    Length Should Be    ${widgets}    6
    ${titles}    Evaluate    [widget[0] for widget in $widgets]
    Should Contain    ${titles}    Total Runs
    Should Not Contain    ${titles}    Skipped Runs
    Save Layout
    Reload Dashboard
    ${widgets}    Get Stat Widgets In Grid    gridRun
    Length Should Be    ${widgets}    6
    ${settings}    Get Settings From Local Storage
    Length Should Be    ${settings}[statWidgets]    6
    Enter Layout Edit Mode
    Open Add All Stat Widgets Tab    run
    Get Element Count    selector=css=#addAllWidgetsList .add-all-widgets-badge    assertion_operator===    assertion_expected=6
    Click    selector=id=addAllWidgetsToggleAll
    Get Element Count    selector=css=#addAllWidgetsList .add-all-widgets-toggle:checked    assertion_operator===    assertion_expected=0

Custom Section Divider In Unified View Is Added, Saved And Deleted
    Toggle Setting    toggleUnified    tab=defaults
    Wait For Dashboard Idle
    Enter Layout Edit Mode
    Add Custom Section    Smoke Suite
    ${titles}    Get Custom Section Titles In Grid
    Should Be Equal    ${titles}    ${{ ["Smoke Suite"] }}
    Save Layout
    Reload Dashboard
    ${titles}    Get Custom Section Titles In Grid
    Should Be Equal    ${titles}    ${{ ["Smoke Suite"] }}
    ${settings}    Get Settings From Local Storage
    Length Should Be    ${settings}[customSections]    1
    Should Be Equal    ${settings}[customSections][0][title]    Smoke Suite
    Enter Layout Edit Mode
    Delete First Custom Section
    Save Layout
    ${titles}    Get Custom Section Titles In Grid
    Should Be Empty    ${titles}
    ${settings}    Get Settings From Local Storage
    Should Be Empty    ${settings}[customSections]

Section Tracks Step Aside While The Layout Is Edited
    [Documentation]    The undo/redo buttons are centred over the navbar, where the section track sits,
    ...    so the track hides for as long as the layout is being edited.
    Wait For Elements State    selector=id=dashboardNavTrack    state=visible
    Enter Layout Edit Mode
    Wait For Elements State    selector=id=dashboardNavTrack    state=hidden
    Save Layout
    Wait For Elements State    selector=id=dashboardNavTrack    state=visible
