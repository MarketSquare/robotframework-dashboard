*** Settings ***
Library    Collections
Library    String
Library    json
Library    Browser
Library    DocTest.VisualTest    embed_screenshots=True    screenshot_format=png
Library    SnapshotLibrary    snapshot_directory=${CURDIR}/../__snapshots__
Resource    ../variables/variables.resource


*** Variables ***
${ROOT_FOLDER}    ${CURDIR}/../../../..
${SCREENSHOT_FOLDER}    ${ROOT_FOLDER}/results/browser/screenshot
${REFERENCE_FOLDER}    ${CURDIR}/../dashboard_output


*** Keywords ***
Start Browser
    New Browser    browser=chromium    headless=${True}

Stop Browser
    Close Browser

Open Dashboard
    New Context    colorScheme=dark    viewport={"width": 1920, "height": 2000}
    New Page    url=file:${ROOT_FOLDER}/robotdashboard_${DASHBOARD_INDEX}.html
    Wait For Dashboard Ready

Open Dashboard With Query
    [Documentation]    Loads the dashboard with a query string, the way a shared or bookmarked link opens it.
    [Arguments]    ${query}
    Go To    url=file:${ROOT_FOLDER}/robotdashboard_${DASHBOARD_INDEX}.html?${query}
    Wait For Dashboard Ready

Url Query Should Be
    [Documentation]    The filters are written to the url after the filter pass, so wait for the render first.
    [Arguments]    ${query}
    Wait For Dashboard Idle
    ${search}    Evaluate JavaScript    ${None}    () => window.location.search
    Should Be Equal    ${search}    ?${query}

Reload Dashboard
    [Documentation]    Reloads the page the way a user would (F5) and re-injects the test-only idle hook,
    ...    which a reload drops. Use to prove that a change survived in localStorage.
    Reload
    Wait For Dashboard Ready

Wait For Dashboard Reload
    [Documentation]    For actions that call location.reload() themselves (apply/reset settings): waits
    ...    until the old document is gone - the injected idle hook disappears with it - before waiting
    ...    for the new one, otherwise the ready check can pass on the page that is about to unload.
    Wait Until Keyword Succeeds    10s    200ms    Idle Hook Should Be Gone
    Wait For Dashboard Ready

Idle Hook Should Be Gone
    ${gone}    Evaluate JavaScript    ${None}    () => window.dashboard_is_idle === undefined
    Should Be True    ${gone}

Wait For Dashboard Ready
    [Documentation]    Waits for the initial render of a freshly loaded dashboard page and installs the
    ...    test-only idle hook. Shared by Open Dashboard, Reload Dashboard and the server suite.
    Wait For Elements State    selector=id=loading    state=hidden
    # the relative run times on the overview cards ("2 hours ago") change as time passes,
    # hide them so the screenshot comparisons stay deterministic
    Add Style Tag    content=.run-card-run-time { visibility: hidden; }
    # chart animations are disabled through tests/robot/resources/test_config.json (-j), so Chart.js draws synchronously
    # test-only render-state hook, injected here so the shipped dashboard carries no test code
    ${script}    Get File    path=${CURDIR}/../scripts/dashboard_idle.js
    Evaluate JavaScript    ${None}    ${script}
    Wait For Dashboard Idle

Wait For Dashboard Idle
    [Documentation]    Waits until the dashboard reports that all rendering has finished: no spinner,
    ...    overlay, modal, fade or Chart.js animation, and 50 ms without any of those
    ...    (window.dashboard_is_idle, injected by Open Dashboard from resources/scripts/dashboard_idle.js).
    ...    Use before every screenshot or DOM assertion that follows a filter/settings change instead of sleeping.
    Wait For Function    () => window.dashboard_is_idle()    timeout=10s    polling=raf

Close Dashboard
    Close Page
    Close Context

Open Overview Page
    Click    selector=id=menuOverview
    Wait For Elements State    selector=id=overviewLatestRunsSection
    Wait For Elements State    selector=id=overviewTotalStatsSection

Enable Run Tags On Overview Page
    Click    selector=id=settings
    Click    selector=id=overview-tab
    Click    selector=id=switchRunTags
    Click    selector=id=closeSettings

Open Dashboard Page From Overview Project Card
    [Arguments]    ${project}
    Click    selector=id=overviewLatest${project}Card0
    Wait For Elements State    selector=id=runStatisticsSection

Open Dashboard Page
    Click    selector=id=menuDashboard
    Wait For Elements State    selector=id=runStatisticsSection

Open Compare Page
    Click    selector=id=menuCompare
    Wait For Elements State    selector=id=compareStatisticsSection

Open Tables Page
    Click    selector=id=menuTables
    Wait For Elements State    selector=id=tablesStatisticsSection

Validate Screenshot
    [Arguments]    ${screenshot}    ${reference}    ${threshold}=${EMPTY}
    VAR    ${reference}    ${REFERENCE_FOLDER}/${reference}.png
    VAR    ${screenshot}    ${SCREENSHOT_FOLDER}/${screenshot}.png
    IF    "${threshold}"=="${EMPTY}"    VAR    ${threshold}    0.005    # 99.5% accuracy by default
    Compare Images    reference_image=${reference}    candidate_image=${screenshot}    threshold=${threshold}

Validate Component
    [Documentation]    Screenshot of one element compared with dashboard_output/<name>.png. Names start
    ...    with the page they show: overview, dashboard, compare or tables.
    [Arguments]    ${id}    ${name}    ${threshold}=${EMPTY}
    Wait For Dashboard Idle
    Take Screenshot    filename=${SCREENSHOT_FOLDER}/${name}    selector=id=${id}
    Validate Screenshot    screenshot=${name}    reference=${name}    threshold=${threshold}

Get Section Graph Data
    [Documentation]    Labels and dataset values of every Chart.js graph inside a section, keyed by
    ...    canvas id. Dates are returned as local wall-clock text, so the result does not depend
    ...    on the browser time zone (runDurationGraph holds Date objects).
    [Arguments]    ${section}
    ${data}    Evaluate JavaScript    ${None}
    ...    () => {
    ...        const local = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace('T', ' ');
    ...        const plain = v => v instanceof Date ? local(v)
    ...            : Array.isArray(v) ? v.map(plain)
    ...            : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]))
    ...            : v;
    ...        return Object.fromEntries(
    ...            [...document.querySelectorAll('#${section} canvas')]
    ...                .map(canvas => [canvas.id, Chart.getChart(canvas)])
    ...                .filter(([id, chart]) => chart)
    ...                .map(([id, chart]) => [id, {
    ...                    labels: plain(chart.data.labels),
    ...                    datasets: chart.data.datasets.map(d => ({label: d.label ?? null, data: plain(d.data)}))
    ...                }]));
    ...    }
    RETURN    ${data}

Validate Section Data
    [Documentation]    Data counterpart of Validate Component: compares what the graphs of a section
    ...    plot with the snapshot resources/__snapshots__/<suite>/<name>.json. Exact, unlike the
    ...    pixel comparison, and a failure names the changed value. With ``text=True`` the visible
    ...    text of the section is compared as well (<name>_text.txt), for HTML cards such as the
    ...    overview. Use it for states that only change the data; keep one Validate Component per
    ...    section for how it looks.
    [Arguments]    ${id}    ${name}    ${text}=${False}
    Wait For Dashboard Idle
    Wait For Elements State    selector=id=${id}    state=attached
    ${data}    Get Section Graph Data    ${id}
    Should Match Snapshot    ${data}    name=${name}    shared=True
    IF    ${text}
        ${content}    Browser.Get Text    selector=id=${id}
        Should Match Snapshot    ${content}    name=${name}_text    shared=True
    END

Validate Table Data
    [Documentation]    Compares the rows a DataTable shows on its current page, plus its total row
    ...    count, with the snapshot resources/__snapshots__/<suite>/<name>.json. The full table
    ...    content is already covered by the database tests.
    [Arguments]    ${table}    ${name}
    Wait For Dashboard Idle
    ${data}    Evaluate JavaScript    ${None}
    ...    () => ({
    ...        total: window['${table}'].rows({search: 'applied'}).count(),
    ...        rows: window['${table}'].rows({page: 'current'}).data().toArray()
    ...    })
    Should Match Snapshot    ${data}    name=${name}    shared=True

Set Test Statistics Rerun View
    [Arguments]    ${view}
    Select Options By    id=testRerunView    value    ${view}
    Wait For Elements State    selector=id=loading    state=hidden

Get Rerun Marked Bar Count
    [Documentation]    Bars in a timeline graph that carry the rerun border (blue, width 3).
    [Arguments]    ${graph}=testStatisticsGraph
    ${count}    Evaluate JavaScript    ${None}    () => window.${graph}.data.datasets.filter(dataset => dataset.borderWidth === 3).reduce((sum, dataset) => sum + dataset.data.length, 0)
    RETURN    ${count}

Set Compare Tests Rerun View
    [Arguments]    ${view}
    Select Options By    id=compareRerunView    value    ${view}
    Wait For Elements State    selector=id=loading    state=hidden

Get Test Count With Attempts
    [Documentation]    Tests in the filtered data that carry a rerun attempt history.
    ${count}    Evaluate JavaScript    ${None}    () => filteredTests.filter(test => test.attempts).length
    RETURN    ${count}

Wait For Modal Opened
    [Documentation]    Waits until the opening animation of the modal ${modal_id} is finished. Bootstrap ignores a
    ...    hide() that arrives while a modal is still animating open, so a confirm button clicked within
    ...    that animation (filling a form is faster than the 300 ms fade) leaves the modal on screen.
    [Arguments]    ${modal_id}
    Wait For Function
    ...    () => { const modal = document.getElementById("${modal_id}"); return modal.classList.contains("show") && getComputedStyle(modal).opacity === "1" && !bootstrap.Modal.getInstance(modal)?._isTransitioning; }
    ...    timeout=10s

Open Filter Dialog
    [Documentation]    Bootstrap ignores a hide() that arrives while the modal is still animating
    ...    open, which leaves the modal on screen for good and makes every later click fail, so
    ...    wait until the opening animation is really finished.
    Click    selector=id=filters
    Wait For Function
    ...    () => { const modal = document.getElementById("filtersModal"); return modal.classList.contains("show") && getComputedStyle(modal).opacity === "1" && !bootstrap.Modal.getInstance(modal)?._isTransitioning; }
    ...    timeout=10s

Close Filter Dialog
    Click    selector=id=closeFilters
    Wait For Elements State    selector=id=filtersModal    state=hidden    timeout=10s

Modal Buttons Should Be Right Aligned
    [Documentation]    The dashboard modals use their own button group instead of Bootstrap's .btn-close;
    ...    the last button must sit at the right edge of the modal header (Bootstrap 5.3.1+ stopped
    ...    spacing the header itself, see css/components/06-graphs.css).
    [Arguments]    ${modal}    ${last_button}
    Wait For Elements State    selector=id=${last_button}    state=visible
    ${header}    Get BoundingBox    selector=id=${modal} >> .modal-header
    ${button}    Get BoundingBox    selector=id=${last_button}
    ${gap}    Evaluate    (${header}[x] + ${header}[width]) - (${button}[x] + ${button}[width])
    Should Be True    0 <= ${gap} <= 32    msg=Last modal button ends ${gap}px before the header edge

Set Run Filter
    [Arguments]    ${value}
    Open Filter Dialog
    Select Options By    id=runs    value    ${value}
    Close Filter Dialog

Set Run Tags Filter
    [Documentation]    Checks the given run tags; strict=True also unchecks every other tag. The wanted
    ...    tags are checked first because "All" refuses to be unchecked while it is the only selection.
    [Arguments]    @{tags}    ${strict}=False
    Open Filter Dialog
    Click    selector=id=selectRunTags
    FOR    ${tag}    IN    @{tags}
        Check Checkbox    selector=id=runTagCheckBox${tag}
    END
    IF    ${strict}
        ${elements}    Get Elements    selector=id=runTag >> css=input.form-check-input
        FOR    ${element}    IN    @{elements}
            ${id}    Get Attribute    ${element}    id
            ${tag}    Replace String    string=${id}    search_for=runTagCheckBox    replace_with=${EMPTY}
            IF    "${id}".startswith("runTagCheckBox") and $tag not in $tags
                Uncheck Checkbox    selector=id=${id}
            END
        END
    END
    Close Filter Dialog

Set Versions Filter
    [Arguments]    @{versions}
    Open Filter Dialog
    Click    selector=id=selectProjectVersion
    FOR    ${version}    IN    @{versions}
        Check Checkbox    selector=id=projectVersionInputItem${version}
    END
    Close Filter Dialog

Set Date Filter
    [Arguments]    ${fromDate}=${None}    ${fromTime}=${None}    ${toDate}=${None}    ${toTime}=${None}
    Open Filter Dialog
    Sleep    time_=500ms
    IF    '${fromDate}' != '${None}'    Type Text    selector=id=fromDate    txt=${fromDate}    clear=True
    IF    '${fromTime}' != '${None}'    Type Text    selector=id=fromTime    txt=${fromTime}    clear=True
    IF    '${toDate}' != '${None}'    Type Text    selector=id=toDate    txt=${toDate}    clear=True
    IF    '${toTime}' != '${None}'    Type Text    selector=id=toTime    txt=${toTime}    clear=True
    Close Filter Dialog

Wait For Date Histogram
    [Documentation]    The histogram is drawn on shown.bs.modal, which can fire a moment after
    ...    Open Filter Dialog is satisfied, and a filter change redraws it on the next frame.
    Wait For Function    () => !!window.dateHistogramChart    timeout=10s

Date Histogram Bucket Label Should Be
    [Documentation]    The "1 bar = <unit>" label next to the histogram: the bucket size the
    ...    current window was drawn with.
    [Arguments]    ${label}
    Wait For Date Histogram
    Browser.Get Text    selector=id=dateHistogramBucket    assertion_operator===    assertion_expected=${label}

Get Date Histogram Run Count
    [Documentation]    Every bar of every status added up: the runs the bars cover.
    Wait For Date Histogram
    ${total}    Evaluate JavaScript    ${None}
    ...    () => window.dateHistogramChart.data.datasets.reduce((sum, dataset) => sum + dataset.data.reduce((a, b) => a + b, 0), 0)
    RETURN    ${total}

Date Histogram Should Hold ${runs} Runs
    ${total}    Get Date Histogram Run Count
    Should Be Equal As Integers    ${total}    ${runs}

Date Histogram Pixel At
    [Documentation]    The page coordinates of a fraction of the plotted chart area, so a gesture
    ...    aims at the bars instead of at the axis labels and the padding around them.
    [Arguments]    ${fraction}
    ${box}    Get BoundingBox    selector=id=dateHistogramGraph
    ${area}    Evaluate JavaScript    ${None}
    ...    () => { const area = window.dateHistogramChart.chartArea; return { left: area.left, right: area.right, top: area.top, bottom: area.bottom }; }
    ${x}    Evaluate    ${box}[x] + ${area}[left] + (${area}[right] - ${area}[left]) * ${fraction}
    ${y}    Evaluate    ${box}[y] + (${area}[top] + ${area}[bottom]) / 2
    RETURN    ${x}    ${y}

Drag On Date Histogram
    [Documentation]    Drags across part of the histogram, which selects that part of the window and
    ...    zooms into it.
    [Arguments]    ${from_fraction}    ${to_fraction}
    Wait For Date Histogram
    ${from_x}    ${y}    Date Histogram Pixel At    ${from_fraction}
    ${to_x}    ${y}    Date Histogram Pixel At    ${to_fraction}
    Mouse Move    ${from_x}    ${y}
    Mouse Button    down
    Mouse Move    ${to_x}    ${y}    steps=10
    Mouse Button    up

Click On Highest Date Histogram Bar
    [Documentation]    A click without a drag selects the single bucket under the pointer. The
    ...    fullest bar is the one to aim at: a bucket without runs leaves nothing to draw.
    Wait For Date Histogram
    ${fraction}    Evaluate JavaScript    ${None}
    ...    () => { const chart = window.dateHistogramChart; const totals = chart.data.labels.map((label, index) => chart.data.datasets.reduce((sum, dataset) => sum + dataset.data[index], 0)); return (totals.indexOf(Math.max(...totals)) + 0.5) / totals.length; }
    ${x}    ${y}    Date Histogram Pixel At    ${fraction}
    Mouse Move    ${x}    ${y}
    Mouse Button    down
    Mouse Button    up

Set Amount Filter
    [Arguments]    ${amount}    ${close_filter_dialog}=True
    Open Filter Dialog
    Fill Text    selector=id=amount    txt=${amount}
    IF    ${close_filter_dialog}    Close Filter Dialog

Change Settings
    Click    selector=id=themeDark
    Click    selector=id=settings
    Click    selector=id=toggleLegends
    Click    selector=id=toggleAxisTitles
    Select Options By    id=toggleBarRounding    value    0
    Click    selector=id=labels-time-tab
    Click    selector=id=toggleLabels
    Click    selector=id=closeSettings

Add Filter Profile For
    [Arguments]    @{selected_filters}    ${profile_name}
    Add Filter Profile ${profile_name} For    @{selected_filters}

Add Filter Profile ${profile_name} For
    [Arguments]    @{selected_filters}    ${open_filter_dialog}=True
    IF    ${open_filter_dialog}   Open Filter Dialog
    Click    selector=id=addFilterProfile
    Fill Text    selector=id=filterProfileName    txt=${profile_name}
    VAR    @{filters}    Runs    RunTags    Versions    FromDate    FromTime    ToDate    ToTime    Amount
    FOR    ${filter}    IN    @{filters}
        ${check}    Evaluate    '${filter}' in @{selected_filters}
        IF    ${check}
            Check Checkbox    selector=id=profileCheck${filter}
        ELSE
            Uncheck Checkbox    selector=id=profileCheck${filter}
        END
    END
    Click    selector=id=saveFilterProfile
    Close Filter Dialog

Apply Filter Profile
    [Arguments]    ${profile_name}
    Open Filter Dialog
    Click    selector=id=selectFilterProfile
    Click    selector=id=profile${profile_name}
    Take Screenshot
    Close Filter Dialog

Get Settings From Local Storage
    [Documentation]    The persisted settings object (localStorage key `settings`) as a dictionary.
    ${settings_str}    LocalStorage Get Item    key=settings
    ${settings}    Loads    ${settings_str}
    RETURN    ${settings}

Get Filter Profile Settings
    [Arguments]    ${profile_name}
    ${settings}    Get Settings From Local Storage
    VAR    ${filter_profile}     ${settings}[filterProfiles][${profile_name}]
    RETURN    ${filter_profile}

Filter Profile ${profile_name} Should Not Exist
    ${settings}    Get Settings From Local Storage
    Dictionary Should Not Contain Key    ${settings}[filterProfiles]    ${profile_name}

Reset Filters
    Open Filter Dialog
    Click    selector=id=resetFilters
    Close Filter Dialog

Filter Profile ${profile_name} Should Be
    [Arguments]    ${filter_value_str}
    ${settings}    Get Filter Profile Settings    profile_name=${profile_name}
    ${expected}    Evaluate    ${filter_value_str}
    Should Be Equal    first=${settings}    second=${expected}

Validate Selected Run Tags Of Filter Profile ${profile_name}
    [Arguments]    @{tags}    ${strict}=True
    ${settings}    Get Filter Profile Settings    profile_name=${profile_name}
    VAR    ${run_tags}    ${settings}[runTags]
    VAR    @{checked_tags}    @{EMPTY}
    FOR    ${run_tag}    IN    @{run_tags}
        Log    ${run_tag}
        IF    ${run_tag}[checked]
            Append To List    ${checked_tags}    ${run_tag}[id]
        END
    END
    FOR    ${tag}    IN    @{tags}
        List Should Contain Value    list_=${checked_tags}    value=${tag}
    END
    IF    '${strict}' == 'True'
        FOR    ${tag}    IN    @{checked_tags}
            List Should Contain Value    list_=${tags}    value=${tag}
        END
    END

Validate Filter Settings
    [Arguments]    ${runs}=${EMPTY}
    ...    ${runTags}=${EMPTY}
    ...    ${versions}=${EMPTY}
    ...    ${fromDate}=${EMPTY}
    ...    ${fromTime}=${EMPTY}
    ...    ${toDate}=${EMPTY}
    ...    ${toTime}=${EMPTY}
    ...    ${amount}=${EMPTY}

    Open Filter Dialog
    IF    len("${runs}")    Get Selected Options    id=runs    value    ==    ${runs}
    IF    len("${runTags}")
        VAR    @{selected_run_tags}    @{EMPTY}
        ${elements}    Get Elements    selector=id=runTag >> css=input.form-check-input
        FOR    ${element}    IN    @{elements}
            ${id}    Get Attribute    ${element}    id
            IF    "${id}".startswith("runTagCheckBox")
                ${state}    Get Checkbox State    selector=${element}
                IF    ${state}
                    ${tag}    Replace String    string=${id}    search_for=runTagCheckBox    replace_with=${EMPTY}
                    Append To List    ${selected_run_tags}    ${tag}
                END
            END
        END
        Log    ${selected_run_tags}
        Should Be True    ${selected_run_tags} == "${runTags}".split()
    END

    IF    len("${versions}")
        VAR    @{selected_versions}    @{EMPTY}
        ${elements}    Get Elements    selector=id=projectVersionList >> css=input.form-check-input
        FOR    ${element}    IN    @{elements}
            ${id}    Get Attribute    ${element}    id
            IF    "${id}".startswith("projectVersionInputItem")
                ${state}    Get Checkbox State    selector=${element}
                IF    ${state}
                    ${version}    Replace String    string=${id}    search_for=projectVersionInputItem    replace_with=${EMPTY}
                    Append To List    ${selected_versions}    ${version}
                END
            END
        END
        Log    ${selected_versions}
        Should Be True    ${selected_versions} == "${versions}".split()
    END
    IF    len("${fromDate}")    Browser.Get Text    id=fromDate    ==    ${fromDate}
    IF    len("${fromTime}")    Browser.Get Text    id=fromTime    ==    ${fromTime}
    IF    len("${toDate}")    Browser.Get Text    id=toDate    ==    ${toDate}
    IF    len("${toTime}")    Browser.Get Text    id=toTime    ==    ${toTime}
    IF    len("${amount}")    Browser.Get Text    id=amount    ==    ${amount}

    Close Filter Dialog

Should Show ${runs} Of ${total_runs} Runs
    Get Property    selector=id=runTitle >> h6    property=innerText    assertion_operator===    assertion_expected=showing ${runs} of ${total_runs} runs

Set Run Tags Mode
    [Documentation]    Tag Mode select (AND/OR/NOT) inside the collapsed run tags filter.
    [Arguments]    ${mode}
    Open Filter Dialog
    Click    selector=id=selectRunTags
    Select Options By    id=tagMode    value    ${mode}
    Close Filter Dialog

Set Metadata Filter
    [Arguments]    ${value}
    Open Filter Dialog
    Select Options By    id=metadata    value    ${value}
    Close Filter Dialog

Select Suite Path
    [Documentation]    Clicks one child button of the suite path navigator (breadcrumb + children).
    [Arguments]    ${name}
    Open Filter Dialog
    Click    selector=id=suitePathChildren >> text="${name}"
    Get Property    selector=id=suitePathValue    property=value    assertion_operator===    assertion_expected=${name}
    Close Filter Dialog

Delete Filter Profile
    [Documentation]    The x behind a profile in the profile list, followed by the confirm dialog.
    ...    The delete span id is profileCheck<name>, the same prefix as the field checkboxes.
    [Arguments]    ${profile_name}
    Open Filter Dialog
    Click    selector=id=selectFilterProfile
    Click    selector=id=profileCheck${profile_name}
    Confirm Action
    Close Filter Dialog

Update Active Filter Profile
    [Documentation]    The Update button that appears next to the profile select once the filters
    ...    differ from the applied profile (together with the modified dot).
    Open Filter Dialog
    Wait For Elements State    selector=id=profileModifiedDot    state=visible
    Click    selector=id=updateFilterProfile
    Wait For Elements State    selector=id=profileModifiedDot    state=hidden
    Close Filter Dialog

Merge Filter Profiles Into
    [Arguments]    ${left}    ${right}    ${new_name}
    Open Filter Dialog
    Click    selector=id=mergeFilterProfiles
    Wait For Modal Opened    mergeProfilesModal
    Select Options By    id=mergeProfileLeft    value    ${left}
    Select Options By    id=mergeProfileRight    value    ${right}
    Fill Text    selector=id=mergeProfileNewName    txt=${new_name}
    Click    selector=id=saveMergeProfile
    Wait For Elements State    selector=id=mergeProfilesModal    state=hidden
    Close Filter Dialog

Confirm Action
    [Documentation]    Presses OK in the confirm dialog (confirm_action in eventlisteners/confirm_modal.js). Waits for the
    ...    fade-in to finish first: Bootstrap ignores hide() while the modal is still transitioning, so an
    ...    early click would leave the dialog open. wait_for_hidden=False for actions that reload the page.
    [Arguments]    ${wait_for_hidden}=True
    Wait For Function    () => getComputedStyle(document.getElementById("confirmModal")).opacity === "1"    timeout=5s
    Click    selector=id=confirmOk
    IF    ${wait_for_hidden}    Wait For Elements State    selector=id=confirmModal    state=hidden

Open Settings Tab
    [Documentation]    Waits for the modal fade to finish, the tab panes are only filled on its shown event.
    [Arguments]    ${tab}
    Click    selector=id=settings
    Wait For Function
    ...    () => { const modal = document.getElementById("settingsModal"); return modal.classList.contains("show") && getComputedStyle(modal).opacity === "1" && !bootstrap.Modal.getInstance(modal)?._isTransitioning; }
    ...    timeout=10s
    Click    selector=id=${tab}-tab

Close Settings
    Click    selector=id=closeSettings
    Wait For Dashboard Idle

Toggle Setting
    [Documentation]    Clicks one switch in the settings modal; ${tab} is the settings tab it lives on.
    [Arguments]    ${element_id}    ${tab}=appearance
    Open Settings Tab    ${tab}
    Click    selector=id=${element_id}
    Close Settings

Select Setting
    [Arguments]    ${element_id}    ${value}    ${tab}=appearance
    Open Settings Tab    ${tab}
    Select Options By    id=${element_id}    value    ${value}
    Close Settings

Setting Should Be
    [Documentation]    Compares one dot-path of the persisted settings (e.g. show.legends) with a value.
    [Arguments]    ${path}    ${expected}
    ${value}    Evaluate JavaScript    ${None}    () => JSON.parse(localStorage.getItem("settings")).${path}
    Should Be Equal    ${value}    ${expected}

Apply Settings JSON
    [Documentation]    Edits the settings JSON in the settings modal JSON tab through ${patch}, a JS
    ...    statement that receives the parsed settings as `s`, then applies it (reloads the page).
    [Arguments]    ${patch}
    Open Settings Tab    json
    Wait For Function    () => document.getElementById("settingsTextArea").value.length > 0    timeout=10s
    Evaluate JavaScript    ${None}
    ...    () => { const area = document.getElementById("settingsTextArea"); const s = JSON.parse(area.value); ${patch}; area.value = JSON.stringify(s); }
    Click    selector=id=applySettings
    Confirm Action    wait_for_hidden=False
    Wait For Dashboard Reload

Reset Settings To Default
    Open Settings Tab    json
    Click    selector=id=resetSettings
    Confirm Action    wait_for_hidden=False
    Wait For Dashboard Reload

Enter Layout Edit Mode
    Click    selector=id=customizeLayout
    Wait For Dashboard Idle

Save Layout
    Click    selector=id=saveLayout
    Wait For Dashboard Idle

Undo Layout Change
    Click    selector=id=undoLayout
    Wait For Dashboard Idle

Redo Layout Change
    Click    selector=id=redoLayout
    Wait For Dashboard Idle

Hide Graph In Layout Editor
    [Documentation]    ${graph_key} is the graphmetadata key (runDonut), the buttons are <key>Shown/<key>Hidden.
    [Arguments]    ${graph_key}
    Click    selector=id=${graph_key}Shown
    Wait For Dashboard Idle

Show Graph In Layout Editor
    [Arguments]    ${graph_key}
    Click    selector=id=${graph_key}Hidden
    Wait For Dashboard Idle

Graph Should Be Marked Hidden In Layout Editor
    [Arguments]    ${graph_key}
    Get Property    selector=id=${graph_key}Hidden    property=hidden    assertion_operator===    assertion_expected=${False}
    Get Property    selector=id=${graph_key}Shown    property=hidden    assertion_operator===    assertion_expected=${True}

Graph Should Be Marked Shown In Layout Editor
    [Arguments]    ${graph_key}
    Get Property    selector=id=${graph_key}Shown    property=hidden    assertion_operator===    assertion_expected=${False}
    Get Property    selector=id=${graph_key}Hidden    property=hidden    assertion_operator===    assertion_expected=${True}

Grid Should Contain Graph
    [Documentation]    ${label} is the graphmetadata label (Run Donut), used as data-gs-id of the tile.
    [Arguments]    ${grid}    ${label}
    Get Element Count    selector=css=#${grid} [data-gs-id="${label}"]    assertion_operator===    assertion_expected=1

Grid Should Not Contain Graph
    [Arguments]    ${grid}    ${label}
    Get Element Count    selector=css=#${grid} [data-gs-id="${label}"]    assertion_operator===    assertion_expected=0

Resize Graph In Layout Editor
    [Documentation]    Resizes through the GridStack API (a mouse drag of the resize handle is not
    ...    deterministic in headless runs); what is under test is that save/restore keeps the size.
    [Arguments]    ${grid}    ${label}    ${w}    ${h}
    Evaluate JavaScript    ${None}
    ...    () => { window.${grid}.update(document.querySelector('#${grid} [data-gs-id="${label}"]'), { w: ${w}, h: ${h} }); }
    Wait For Dashboard Idle

Get Graph Size In Grid
    [Arguments]    ${grid}    ${label}
    ${w}    Get Attribute    selector=css=#${grid} [data-gs-id="${label}"]    attribute=gs-w
    ${h}    Get Attribute    selector=css=#${grid} [data-gs-id="${label}"]    attribute=gs-h
    RETURN    ${w}    ${h}

Get Saved Graph Layout
    [Documentation]    The {x, y, w, h, id} entry of one graph in settings.layouts.<grid> (a JSON string).
    [Arguments]    ${grid}    ${label}
    ${settings}    Get Settings From Local Storage
    ${layout}    Loads    ${settings}[layouts][${grid}]
    FOR    ${entry}    IN    @{layout}
        IF    $entry["id"] == $label    RETURN    ${entry}
    END
    Fail    msg=No saved layout entry for graph "${label}" in ${grid}

Get Dashboard Section Order
    [Documentation]    Ids of the dashboard page sections in DOM order, hidden ones suffixed with ":hidden".
    ${order}    Evaluate JavaScript    ${None}
    ...    () => [...document.querySelectorAll("#dashboard [id$=StatisticsSection]")].map(el => el.hidden ? el.id + ":hidden" : el.id)
    RETURN    ${order}

Hide Section In Layout Editor
    [Arguments]    ${section}
    Click    selector=id=${section}SectionShown
    Wait For Dashboard Idle

Move Section Down In Layout Editor
    [Arguments]    ${section}
    Click    selector=id=${section}SectionMoveDown
    Wait For Dashboard Idle

Add Stat Widget
    [Documentation]    Adds a custom stat widget through the "+" in the section header (edit mode only).
    ...    ${stat} is the statwidgetdefs key, e.g. run.passedRuns.
    [Arguments]    ${section}    ${stat}    ${title}
    Click    selector=id=${section}AddStatWidgetHeader
    Wait For Modal Opened    addStatWidgetModal
    Select Options By    id=addStatWidgetStat    value    ${stat}
    Fill Text    selector=id=addStatWidgetTitle    txt=${title}
    Click    selector=id=addStatWidgetConfirm
    Wait For Dashboard Idle

Add Link Widget
    [Arguments]    ${section}    ${label}    ${url}
    Click    selector=id=${section}AddLinkWidgetHeader
    Wait For Modal Opened    addLinkWidgetModal
    Fill Text    selector=id=addLinkWidgetLabel    txt=${label}
    Fill Text    selector=id=addLinkWidgetUrl    txt=${url}
    Click    selector=id=addLinkWidgetConfirm
    Wait For Dashboard Idle

Delete First Custom Widget
    [Documentation]    The x on a custom widget tile, shown in edit mode only. ${type} is stat or link.
    [Arguments]    ${type}
    Click    selector=css=.delete-custom-${type}-widget
    Wait For Dashboard Idle

Open Custom Graph Builder
    [Documentation]    The custom graph "+" in the section header (edit mode only); opens on the gallery tab.
    [Arguments]    ${section}
    Click    selector=id=${section}AddCustomGraphHeader
    Wait For Modal Opened    customGraphModal
    Wait For Elements State    selector=id=customGraphGallery    state=visible

Pick Custom Graph Preset
    [Documentation]    ${preset} is the key in customgraphs/presets.js (mostFailed), an empty string starts from scratch.
    [Arguments]    ${preset}
    Click    selector=css=.custom-graph-preset[data-preset="${preset}"]
    Wait For Elements State    selector=id=customGraphForm    state=visible

Save Custom Graph
    Wait For Elements State    selector=id=customGraphSave    state=enabled
    Click    selector=id=customGraphSave
    Wait For Dashboard Idle

Add Custom Graph From Preset
    [Arguments]    ${section}    ${preset}
    Open Custom Graph Builder    ${section}
    Pick Custom Graph Preset    ${preset}
    Save Custom Graph

Add Custom Graph From JSON
    [Documentation]    Pastes ${definition} (a graph definition as JSON) in the JSON tab of the builder and saves it.
    [Arguments]    ${section}    ${definition}
    Open Custom Graph Builder    ${section}
    Click    selector=id=customGraphJsonTab-tab
    Wait For Elements State    selector=id=customGraphJson    state=visible
    Fill Text    selector=id=customGraphJson    txt=${definition}
    Save Custom Graph

Edit First Custom Graph
    [Documentation]    The pencil on the first custom graph tile of ${grid} (edit mode only); opens on the builder tab.
    [Arguments]    ${grid}
    Click    selector=css=#${grid} .edit-custom-graph >> nth=0
    Wait For Elements State    selector=id=customGraphForm    state=visible

Set Custom Graph X Axis
    [Arguments]    ${field}
    Select Options By    id=customGraphX    value    ${field}

Set Custom Graph Chart Type
    [Documentation]    ${type} is a viz key from customgraphs/spec.js: line, bar, stacked_bar, hbar, donut or table.
    [Arguments]    ${type}
    Click    selector=css=.custom-graph-viz-btn[data-viz="${type}"]

Invert Custom Graph Order
    Check Checkbox    selector=id=customGraphInvertOrder

Follow Section Filters In Custom Graph Builder
    [Documentation]    The switch is only offered in the suite, test and keyword sections.
    Check Checkbox    selector=id=customGraphSectionFilters

Open First Custom Graph In Fullscreen
    [Documentation]    Fullscreen redraws the chart in a setTimeout, so this waits for the redrawn chart
    ...    instead of the idle hook.
    [Arguments]    ${grid}
    Click    selector=css=#${grid} .custom-graph-controls .fullscreen-graph >> nth=0
    Wait For Elements State    selector=css=#${grid} .grid-stack-item-content.fullscreen canvas    state=visible
    Wait For Function    () => Chart.getChart(document.querySelector("#${grid} .grid-stack-item-content.fullscreen canvas")) !== undefined

Close Custom Graph Fullscreen With Escape
    Keyboard Key    press    Escape
    Wait For Elements State    selector=css=.grid-stack-item-content.fullscreen    state=detached
    Wait For Dashboard Idle

Delete First Custom Graph
    [Arguments]    ${grid}
    Click    selector=css=#${grid} .delete-custom-graph >> nth=0
    Wait For Dashboard Idle

Get Custom Graphs In Grid
    [Documentation]    [title, x labels, dataset labels, points in the first dataset] of every custom graph tile.
    ...    Custom graph charts are not kept on window, Chart.getChart finds them through their canvas;
    ...    a tile that shows a table or a message has no chart and returns empty labels.
    [Arguments]    ${grid}
    ${graphs}    Evaluate JavaScript    ${None}
    ...    () => [...document.querySelectorAll('#${grid} [data-gs-id^="customGraph-"]')].map(el => { const canvas = el.querySelector("canvas"); const chart = canvas ? Chart.getChart(canvas) : null; return [el.querySelector("h6").innerText, chart?.data.labels ?? [], chart ? chart.data.datasets.map(dataset => dataset.label) : [], chart?.data.datasets[0]?.data.length ?? 0]; })
    RETURN    ${graphs}

Get Custom Graph X Range
    [Documentation]    [min, max] of the x scale of the custom graph with id ${id}: the columns in view.
    [Arguments]    ${id}
    ${range}    Evaluate JavaScript    ${None}
    ...    () => { const scale = Chart.getChart(document.getElementById("customGraph-${id}-graph")).scales.x; return [scale.min, scale.max]; }
    RETURN    ${range}

Record Opened Logs
    [Documentation]    Replaces window.open, so the urls of opened logs can be read with Get Opened Logs.
    Evaluate JavaScript    ${None}
    ...    () => { window.openedLogs = []; window.open = (url) => { window.openedLogs.push(url); return null; }; }

Get Opened Logs
    ${urls}    Evaluate JavaScript    ${None}    () => window.openedLogs
    RETURN    ${urls}

Click Custom Graph Value
    [Documentation]    Clicks the value ${index} of dataset ${dataset} (a bar, point or heatmap cell) of the custom graph with id ${id}.
    [Arguments]    ${id}    ${dataset}    ${index}
    Scroll To Element    selector=id=customGraph-${id}-graph
    Wait For Dashboard Idle
    ${point}    Evaluate JavaScript    ${None}
    ...    () => {
    ...        const canvas = document.getElementById('customGraph-${id}-graph');
    ...        const rect = canvas.getBoundingClientRect();
    ...        const center = Chart.getChart(canvas).getDatasetMeta(${dataset}).data[${index}].getCenterPoint();
    ...        return { x: rect.left + center.x, y: rect.top + center.y };
    ...    }
    Mouse Button    click    ${point}[x]    ${point}[y]

Click Custom Graph Axis Label
    [Documentation]    Clicks the label of column ${index} on the X axis of the custom graph with id ${id}, just below the axis line.
    [Arguments]    ${id}    ${index}
    Scroll To Element    selector=id=customGraph-${id}-graph
    Wait For Dashboard Idle
    ${point}    Evaluate JavaScript    ${None}
    ...    () => {
    ...        const canvas = document.getElementById('customGraph-${id}-graph');
    ...        const rect = canvas.getBoundingClientRect();
    ...        const scale = Chart.getChart(canvas).scales.x;
    ...        return { x: rect.left + scale.getPixelForValue(${index}), y: rect.top + scale.top + 4 };
    ...    }
    Mouse Button    click    ${point}[x]    ${point}[y]

Get Runs In Custom Graph Runs Modal
    [Documentation]    The run labels the run picker of a custom graph lists, newest first.
    ${runs}    Evaluate JavaScript    ${None}
    ...    () => [...document.querySelectorAll('#customGraphRunsList .custom-graph-run-log')].map(link => link.textContent)
    RETURN    ${runs}

Get Stat Widgets In Grid
    [Documentation]    [title, value] of every custom stat widget tile in the grid.
    [Arguments]    ${grid}
    ${widgets}    Evaluate JavaScript    ${None}
    ...    () => [...document.querySelectorAll('#${grid} [data-gs-id^="customStatWidget-"]')].map(el => [el.querySelector(".stat-widget-title").innerText, el.querySelector(".stat-value").innerText])
    RETURN    ${widgets}

Get Link Widgets In Grid
    [Documentation]    [label, href] of every custom link widget tile in the grid.
    [Arguments]    ${grid}
    ${widgets}    Evaluate JavaScript    ${None}
    ...    () => [...document.querySelectorAll('#${grid} [data-gs-id^="customLinkWidget-"] .link-widget-inner')].map(el => [el.querySelector(".link-widget-label").innerText, el.dataset.href])
    RETURN    ${widgets}

Select Suite In Suite Statistics
    [Arguments]    ${suite}
    Select Options By    id=suiteSelectSuites    value    ${suite}
    Wait For Dashboard Idle

Select Suite In Test Statistics
    [Arguments]    ${suite}
    Select Options By    id=suiteSelectTests    value    ${suite}
    Wait For Dashboard Idle

Select Test In Test Statistics
    [Arguments]    ${test}
    Select Options By    id=testSelect    value    ${test}
    Wait For Dashboard Idle

Select Test Tag In Test Statistics
    [Arguments]    ${tag}
    Select Options By    id=testTagsSelect    value    ${tag}
    Wait For Dashboard Idle

Select Keyword In Keyword Statistics
    [Arguments]    ${keyword}
    Select Options By    id=keywordSelect    value    ${keyword}
    Wait For Dashboard Idle

Get Graph Labels
    [Documentation]    The category labels of a Chart.js graph (window.<graphId>): the x axis, or the rows of a timeline.
    [Arguments]    ${graph}
    ${labels}    Evaluate JavaScript    ${None}    () => window.${graph}.data.labels
    RETURN    ${labels}

Get Graph Dataset Labels
    [Documentation]    The dataset (legend) labels of a Chart.js graph (window.<graphId>).
    [Arguments]    ${graph}
    ${labels}    Evaluate JavaScript    ${None}    () => window.${graph}.data.datasets.map(dataset => dataset.label)
    RETURN    ${labels}

Graph Legend Should Be Hidden
    [Arguments]    ${graph}
    ${display}    Evaluate JavaScript    ${None}    () => window.${graph}.options.plugins.legend.display
    Should Not Be True    ${display}

Get Select Options
    [Arguments]    ${select_id}
    ${options}    Evaluate JavaScript    ${None}    () => [...document.querySelectorAll("#${select_id} option")].map(option => option.value)
    RETURN    ${options}

# compare page section filters
Select Compare Run
    [Documentation]    Picks the option of compareRun<n> whose value starts with ${run_start}: the run_start
    ...    labels carry a timezone offset that differs per machine, so only the wall-clock part is given.
    ...    "None" clears the slot. Returns the selected option value.
    [Arguments]    ${n}    ${run_start}
    ${options}    Get Select Options    compareRun${n}
    ${matches}    Evaluate    [option for option in $options if option.startswith("""${run_start}""")]
    Length Should Be    ${matches}    1    msg=No unique compareRun${n} option starts with ${run_start}: ${options}
    Select Options By    id=compareRun${n}    value    ${matches}[0]
    Wait For Dashboard Idle
    RETURN    ${matches}[0]

Set Compare Tests Status Filter
    [Documentation]    The Status select on the compare Tests graph: All / Passed / Failed / Skipped.
    [Arguments]    ${status}
    Select Options By    id=compareNoChanges    value    ${status}
    Wait For Dashboard Idle

Toggle Compare Tests Only Changes
    Click    selector=id=compareOnlyChanges
    Wait For Dashboard Idle

Toggle Compare Suite Paths
    Click    selector=id=switchSuitePathsCompareSection
    Wait For Dashboard Idle

# custom filters (--customfilters key=value pairs, one dropdown per key)
Get Custom Filter Dimensions
    [Documentation]    The custom filter keys shown in the filter modal on the active page, in display order.
    ...    Keys hidden for that page in "Settings > Filters" are left out.
    ${dimensions}    Evaluate JavaScript    ${None}
    ...    () => [...document.querySelectorAll('#customFiltersList > .list-group-item:not([hidden])')].map(el => el.id.replace("customFilter_", ""))
    RETURN    ${dimensions}

Get Overview Run Card Custom Filter Keys
    [Documentation]    The distinct custom filter keys rendered on the Overview run cards, sorted.
    ${keys}    Evaluate JavaScript    ${None}
    ...    () => [...new Set([...document.querySelectorAll('.run-card-custom-filter span')].map(el => el.textContent.trim().replace(":", "")))].sort()
    RETURN    ${keys}

Hide Custom Filters On Page
    [Documentation]    Checks custom filter keys in "Settings > Filters" so they are hidden on one page;
    ...    ${page} is the capitalized page name (Overview, Dashboard, Compare or Tables).
    [Arguments]    ${page}    @{dimensions}
    Open Settings Tab    filters-settings
    Click    selector=id=selectHiddenCustomFilters${page}
    FOR    ${dimension}    IN    @{dimensions}
        Check Checkbox    selector=id=hiddenCustomFilters${page}List >> css=input[value="${dimension}"]
    END
    Close Settings

Get Custom Filter Values
    [Documentation]    The checkbox values of one custom filter dropdown (All, None and the run values).
    [Arguments]    ${dimension}
    ${values}    Evaluate JavaScript    ${None}
    ...    () => [...document.querySelectorAll('#customFilter_${dimension}_List input.form-check-input')].map(input => input.value)
    RETURN    ${values}

Set Custom Filter
    [Documentation]    Checks the given values of one custom filter; strict=True also unchecks every other
    ...    value ("All" refuses to be unchecked while it is the only selection, so the wanted values go first).
    [Arguments]    ${dimension}    @{values}    ${strict}=False
    Open Filter Dialog
    Click    selector=id=selectCustomFilter_${dimension}
    FOR    ${value}    IN    @{values}
        Check Checkbox    selector=id=customFilter_${dimension}_List_${value}
    END
    IF    ${strict}
        ${all_values}    Get Custom Filter Values    ${dimension}
        FOR    ${value}    IN    @{all_values}
            IF    $value not in $values
                Uncheck Checkbox    selector=id=customFilter_${dimension}_List_${value}
            END
        END
    END
    Close Filter Dialog

Set Custom Filter Mode
    [Documentation]    Mode select (OR/AND/NOT) inside one custom filter dropdown.
    [Arguments]    ${dimension}    ${mode}
    Open Filter Dialog
    Click    selector=id=selectCustomFilter_${dimension}
    Select Options By    id=customFilter_${dimension}_Mode    value    ${mode}
    Close Filter Dialog

Check Custom Filter Value
    [Documentation]    Checks one value of a custom filter and closes its dropdown again, without
    ...    closing the filter dialog, so the effect on the other filters can be inspected.
    [Arguments]    ${dimension}    ${value}
    Click    selector=id=selectCustomFilter_${dimension}
    Check Checkbox    selector=id=customFilter_${dimension}_List_${value}
    Click    selector=id=selectCustomFilter_${dimension}

# filter option availability (run counts + greying out of options that match no runs)
Get Custom Filter Option Counts
    [Documentation]    The run count shown behind every value of one custom filter dropdown, as
    ...    {value: count}. Values without a count are left out.
    [Arguments]    ${dimension}
    ${counts}    Evaluate JavaScript    ${None}
    ...    () => Object.fromEntries([...document.querySelectorAll('#customFilter_${dimension}_List input.form-check-input')].map(input => [input.value, input.closest("li").querySelector(".filter-option-count")]).filter(([value, count]) => count).map(([value, count]) => [value, Number(count.textContent.replace(/[()]/g, ""))]))
    RETURN    ${counts}

Get Unavailable Custom Filter Values
    [Documentation]    The values of one custom filter dropdown that are greyed out because they
    ...    match no runs with the other filters applied.
    [Arguments]    ${dimension}
    ${values}    Evaluate JavaScript    ${None}
    ...    () => [...document.querySelectorAll('#customFilter_${dimension}_List li.filter-option-unavailable input.form-check-input')].map(input => input.value)
    RETURN    ${values}

Custom Filter Option Counts Should Be
    [Documentation]    The counts are refreshed one animation frame after a filter changes, so the
    ...    comparison is retried for a moment.
    [Arguments]    ${dimension}    ${expected}
    Wait Until Keyword Succeeds    5x    200ms    Custom Filter Option Counts Are    ${dimension}    ${expected}

Custom Filter Option Counts Are
    [Documentation]    One comparison attempt of Custom Filter Option Counts Should Be.
    [Arguments]    ${dimension}    ${expected}
    ${counts}    Get Custom Filter Option Counts    ${dimension}
    Should Be Equal    ${counts}    ${expected}

Unavailable Custom Filter Values Should Be
    [Documentation]    Like Custom Filter Option Counts Should Be, for the greyed out values.
    [Arguments]    ${dimension}    ${expected}
    Wait Until Keyword Succeeds    5x    200ms    Unavailable Custom Filter Values Are    ${dimension}    ${expected}

Unavailable Custom Filter Values Are
    [Documentation]    One comparison attempt of Unavailable Custom Filter Values Should Be.
    [Arguments]    ${dimension}    ${expected}
    ${values}    Get Unavailable Custom Filter Values    ${dimension}
    Should Be Equal    ${values}    ${expected}

# "All" tab of the Add Stat Widget modal
Open Add All Stat Widgets Tab
    [Documentation]    Opens the Add Stat Widget modal of a section (edit mode only) on its "All" tab and
    ...    waits for the toggle list, which is built on the tab's shown event.
    [Arguments]    ${section}
    Click    selector=id=${section}AddStatWidgetHeader
    Wait For Modal Opened    addStatWidgetModal
    Click    selector=id=addStatWidgetAllTab-tab
    Wait For Elements State    selector=css=#addAllWidgetsList .add-all-widgets-toggle >> nth=0    state=visible

Confirm Add All Stat Widgets
    Click    selector=id=addAllWidgetsConfirm
    Wait For Dashboard Idle

# custom sections (unified view only)
Add Custom Section
    [Documentation]    Adds a section divider through the "+" section button in the unified grid header
    ...    (edit mode only).
    [Arguments]    ${title}
    Click    selector=id=unifiedAddSectionHeader
    Wait For Modal Opened    addCustomSectionModal
    Fill Text    selector=id=addCustomSectionTitle    txt=${title}
    Click    selector=id=addCustomSectionConfirm
    Wait For Dashboard Idle

Get Custom Section Titles In Grid
    ${titles}    Evaluate JavaScript    ${None}
    ...    () => [...document.querySelectorAll('#gridUnified [data-gs-id^="customSection-"] .custom-section-title')].map(el => el.innerText)
    RETURN    ${titles}

Delete First Custom Section
    Click    selector=css=.delete-custom-section
    Wait For Dashboard Idle

# navigation: the segmented section tracks and the sidebar drawer
Get Section Track Items
    [Documentation]    The labels of the items that a page's section track currently shows, in track order.
    [Arguments]    ${track}
    ${labels}    Evaluate JavaScript    ${None}
    ...    () => [...document.querySelectorAll('#${track} .nav-track-item')].filter(item => !item.hidden).map(item => item.textContent)
    RETURN    ${labels}

Get Active Section Track Item
    [Documentation]    The label of the filled pill in a page's section track, or an empty string when none is active.
    [Arguments]    ${track}
    ${label}    Evaluate JavaScript    ${None}
    ...    () => (document.querySelector('#${track} .nav-track-item.active') || {textContent: ''}).textContent
    RETURN    ${label}

Section Track Item Should Be Active
    [Arguments]    ${track}    ${label}
    ${active}    Get Active Section Track Item    ${track}
    Should Be Equal    ${active}    ${label}

Get Stale Section Track Items
    [Documentation]    Track items whose section is gone or hidden. Always empty: a track item that
    ...    outlives its section scrolls nowhere and lies about what the page holds.
    [Arguments]    ${track}    ${prefix}
    ${stale}    Evaluate JavaScript    ${None}
    ...    () => [...document.querySelectorAll('#${track} a')].filter(item => { const section = document.getElementById(item.id.replace(/^${prefix}-/, '').replace(/Nav$/, '')); return !section || section.offsetParent === null; }).map(item => item.id)
    RETURN    ${stale}

Open Sidebar Drawer
    [Documentation]    Narrows the viewport until the navbar overflows into the hamburger, then opens the drawer.
    Set Viewport Size    width=700    height=900
    Wait For Elements State    selector=id=navHamburger    state=visible    timeout=10s
    Click    selector=id=navHamburger
    Wait For Elements State    selector=css=.sidenav.sidenav-open    state=visible

Get Sidebar Group Labels
    [Documentation]    The page labels in the drawer, in order.
    ${labels}    Evaluate JavaScript    ${None}
    ...    () => [...document.querySelectorAll('#sidenavBody .sidenav-group-header .sidenav-nav-item')].map(el => el.textContent)
    RETURN    ${labels}

Get Expanded Sidebar Sub Items
    [Documentation]    The labels of the sub-items that the drawer currently shows, across all expanded groups.
    ${labels}    Evaluate JavaScript    ${None}
    ...    () => [...document.querySelectorAll('#sidenavBody .sidenav-subgroup:not([hidden]) .sidenav-sub-item')].map(el => el.textContent)
    RETURN    ${labels}

Toggle Active Sidebar Group
    Click    selector=css=#sidenavBody .sidenav-group-header.active .sidenav-group-toggle

Enable Test Notes
    [Documentation]    Turns on the opt-in Test Notes setting (settings.show.notes, off by default).
    Open Settings Tab    defaults
    Check Checkbox    id=toggleNotes
    Close Settings

Disable Test Notes
    Open Settings Tab    defaults
    Uncheck Checkbox    id=toggleNotes
    Close Settings

Right Click Bar In Graph
    [Documentation]    Right-clicks the first timeline bar of ${status} (failed, passed or skipped) in a graph.
    ...    Scrolls the graph into view first: a scroll closes the notes menu, so it must be finished before the click.
    [Arguments]    ${graph}    ${status}=failed
    Scroll To Element    selector=id=${graph}
    Wait For Dashboard Idle
    ${point}    Evaluate JavaScript    ${None}
    ...    () => {
    ...        const colors = { failed: 'rgba(206, 62, 1, 0.7)', passed: 'rgba(151, 189, 97, 0.7)', skipped: 'rgba(254, 216, 79, 0.7)' };
    ...        const canvas = document.getElementById('${graph}');
    ...        const chart = Chart.getChart(canvas);
    ...        const rect = canvas.getBoundingClientRect();
    ...        const index = chart.data.datasets.findIndex(dataset => dataset.backgroundColor === colors['${status}']);
    ...        const bar = chart.getDatasetMeta(index).data[0].getProps(['x', 'y', 'base'], true);
    ...        return { x: rect.left + (bar.x + bar.base) / 2, y: rect.top + bar.y };
    ...    }
    Mouse Button    click    ${point}[x]    ${point}[y]    button=right

Click First Message In Messages Graph
    [Documentation]    Clicks the most common message of the test messages graph: its bar in the bar view, its
    ...    label on the message axis in the timeline view (a timeline point opens the log of its run).
    Scroll To Element    selector=id=testMessagesGraph
    Wait For Dashboard Idle
    ${point}    Evaluate JavaScript    ${None}
    ...    () => {
    ...        const canvas = document.getElementById('testMessagesGraph');
    ...        const chart = Chart.getChart(canvas);
    ...        const rect = canvas.getBoundingClientRect();
    ...        if (chart.options.indexAxis === 'y') {
    ...            const axis = chart.scales.y;
    ...            return { x: rect.left + (axis.left + axis.right) / 2, y: rect.top + axis.getPixelForValue(0) };
    ...        }
    ...        const bar = chart.getDatasetMeta(0).data[0].getProps(['x', 'y', 'base'], true);
    ...        return { x: rect.left + bar.x, y: rect.top + (bar.y + bar.base) / 2 };
    ...    }
    Mouse Button    click    ${point}[x]    ${point}[y]
    Wait For Modal Opened    messageTestsModal

Get Tests In Message Tests Modal
    [Documentation]    The rows of the message tests modal as "<test name> (<number of runs>)".
    ${tests}    Evaluate JavaScript    ${None}
    ...    () => [...document.querySelectorAll('#messageTestsList li')].map(item => item.firstElementChild.textContent + ' (' + item.lastElementChild.textContent + ')')
    RETURN    ${tests}

Close Message Tests Modal
    Click    selector=id=closeMessageTests
    Wait For Elements State    selector=id=messageTestsModal    state=hidden    timeout=10s

Click Test Label In Graph
    [Documentation]    Clicks the label of a test on the test axis of a timeline or scatter graph, which opens the
    ...    full messages of that test.
    [Arguments]    ${graph}    ${label}
    Scroll To Element    selector=id=${graph}
    Wait For Dashboard Idle
    # a click that lands while the page still settles (parallel runs) opens nothing, it is tried again
    Wait Until Keyword Succeeds    3x    1s    Click Test Label And Wait For Modal    ${graph}    ${label}

Click Test Label And Wait For Modal
    [Arguments]    ${graph}    ${label}
    ${point}    Evaluate JavaScript    ${None}
    ...    (args) => {
    ...        const [graph, label] = args;
    ...        const canvas = document.getElementById(graph);
    ...        const chart = Chart.getChart(canvas);
    ...        const labels = chart.data.labelClick.labels ?? chart.data.labels;
    ...        const axis = chart.scales.y;
    ...        const rect = canvas.getBoundingClientRect();
    ...        return { x: rect.left + (axis.left + axis.right) / 2, y: rect.top + axis.getPixelForValue(labels.indexOf(label)) };
    ...    }
    ...    arg=${{ ["${graph}", "${label}"] }}
    Mouse Button    click    ${point}[x]    ${point}[y]
    Wait For Modal Opened    testMessagesModal

Get Messages In Test Messages Modal
    [Documentation]    The full message of every run in the test messages modal, newest first.
    ${messages}    Evaluate JavaScript    ${None}
    ...    () => [...document.querySelectorAll('#testMessagesList > li > pre.full-message')].map(message => message.textContent)
    RETURN    ${messages}

Close Test Messages Modal
    Click    selector=id=closeTestMessages
    Wait For Elements State    selector=id=testMessagesModal    state=hidden    timeout=10s

Right Click Empty Area In Graph
    [Documentation]    Right-clicks the top left corner of a graph canvas, where no bar is drawn.
    [Arguments]    ${graph}
    Scroll To Element    selector=id=${graph}
    Wait For Dashboard Idle
    ${point}    Evaluate JavaScript    ${None}
    ...    () => { const rect = document.getElementById('${graph}').getBoundingClientRect(); return { x: rect.left + 3, y: rect.top + 3 }; }
    Mouse Button    click    ${point}[x]    ${point}[y]    button=right

Note Context Menu Should Offer
    [Arguments]    @{actions}
    ${offered}    Evaluate JavaScript    ${None}
    ...    () => [...document.querySelectorAll('#noteContextMenu [data-note-action]')].map(item => item.textContent)
    Lists Should Be Equal    ${offered}    ${actions}

Note Context Menu Should Not Be Shown
    Get Element Count    selector=id=noteContextMenu    assertion_operator===    assertion_expected=0

Choose Note Menu Action
    [Documentation]    edit, delete or log
    [Arguments]    ${action}
    Click    selector=css=#noteContextMenu [data-note-action="${action}"]

Wait For Note Editor
    Wait For Function
    ...    () => { const modal = document.getElementById("noteEditorModal"); return modal.classList.contains("show") && getComputedStyle(modal).opacity === "1"; }
    ...    timeout=5s

Add Category In Note Editor
    [Arguments]    ${name}
    Click    selector=id=noteEditorShowNewCategory
    Fill Text    selector=id=noteEditorNewCategoryName    txt=${name}
    Click    selector=id=noteEditorAddCategory

Get Note Editor Category Choices
    [Documentation]    The entries of the category chooser in the note editor as [name, dot color] pairs, "" for no color.
    ${choices}    Evaluate JavaScript    ${None}
    ...    () => [...document.querySelectorAll('#noteEditorCategoryMenu [data-category-id]')].map(item => [item.textContent.trim(), item.querySelector('.note-color-dot').style.getPropertyValue('--note-color').trim()])
    RETURN    ${choices}

Choose Category In Note Editor
    [Arguments]    ${name}
    Click    selector=id=noteEditorCategoryButton
    Click    selector=css=#noteEditorCategoryMenu .dropdown-item >> text="${name}"

Save Note In Editor
    [Arguments]    ${text}
    Wait For Note Editor
    Fill Text    selector=id=noteEditorText    txt=${text}
    Click    selector=id=noteEditorSave
    Wait For Elements State    selector=id=noteEditorModal    state=hidden
    Wait For Dashboard Idle

Get Notes From Local Storage
    [Documentation]    The stored notes (localStorage key `notes`) as a dictionary.
    ${notes_str}    LocalStorage Get Item    key=notes
    ${notes}    Loads    ${notes_str}
    RETURN    ${notes}

Get Stored Note Texts
    [Documentation]    The texts of all stored test notes, sorted.
    ${texts}    Evaluate JavaScript    ${None}
    ...    () => {
    ...        const notes = JSON.parse(localStorage.getItem('notes') ?? '{"tests": {}}');
    ...        return Object.values(notes.tests).flatMap(byTest => Object.values(byTest)).map(note => note.text).sort();
    ...    }
    RETURN    ${texts}

Store Notes In Browser
    [Documentation]    Replaces the stored notes and reloads, as if they were saved in an earlier session.
    [Arguments]    ${notes}
    ${notes_str}    Dumps    ${notes}
    LocalStorage Set Item    key=notes    value=${notes_str}
    Reload Dashboard

Get Noted Bar Count
    [Documentation]    Bars in a timeline graph that carry the note border (width 4, the rerun border is 3).
    [Arguments]    ${graph}=testStatisticsGraph
    ${count}    Evaluate JavaScript    ${None}    () => window.${graph}.data.datasets.filter(dataset => dataset.borderWidth === 4).reduce((sum, dataset) => sum + dataset.data.length, 0)
    RETURN    ${count}

Get Test Notes Widget Notes
    [Documentation]    The note column texts of the Test Notes widget rows that have a note.
    Scroll To Element    selector=id=testNotesTable
    ${notes}    Evaluate JavaScript    ${None}
    ...    () => [...document.querySelectorAll('#testNotesTable .note-cell')].map(cell => cell.textContent.trim()).filter(Boolean)
    RETURN    ${notes}

Open Notes Modal
    [Arguments]    ${tab}=notes-list
    Click    selector=id=notes
    Wait For Function
    ...    () => { const modal = document.getElementById("notesModal"); return modal.classList.contains("show") && getComputedStyle(modal).opacity === "1"; }
    ...    timeout=10s
    Click    selector=id=${tab}-tab

Import Notes JSON
    [Documentation]    Waits for the import message, the dashboard is never idle while the notes modal is open.
    [Arguments]    ${notes}
    ${notes_str}    Dumps    ${notes}
    Fill Text    selector=id=importNotesText    txt=${notes_str}
    Click    selector=id=importNotes
    Wait For Elements State    selector=css=#alertContainer .alert    state=visible

Download Notes JSON
    [Documentation]    Clicks the export button and returns the downloaded notes as a dictionary.
    ${download}    Promise To Wait For Download    saveAs=${ROOT_FOLDER}/results/notes_export_${DASHBOARD_INDEX}.json
    Click    selector=id=downloadNotes
    ${file}    Wait For    ${download}
    ${content}    Get File    ${file}[saveAs]
    ${notes}    Loads    ${content}
    RETURN    ${notes}

Fill Browser Storage
    [Documentation]    Fills localStorage with ${characters} characters of filler under its own key.
    [Arguments]    ${characters}
    Evaluate JavaScript    ${None}    () => localStorage.setItem('filler', 'x'.repeat(${characters}))
