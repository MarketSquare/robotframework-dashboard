*** Settings ***
Documentation    This testsuite covers the server mode of robotdashboard (`--server`) end to end: a real
...              `robotdashboard --server` process per test, the REST API, the hosted dashboard in the
...              browser, log linking and the packaged Robot Framework listener uploading into it.

Resource    ../resources/keywords/server-keywords.resource

Suite Setup    Start Browser
Suite Teardown    Close Browser
Test Setup    Start Dashboard Server
Test Teardown    Stop Dashboard Server


*** Variables ***
${TWO_TEAMS}    {"teams": {"team-a": {"title": "Team A"}, "team-b": {}}}


*** Test Cases ***
Server Hosts The Dashboard And The Admin Page
    ${response}    Server Request    GET    /
    Should Be Equal As Integers    ${response}[status]    200
    Should Contain    ${response}[body]    <title>Robot Framework Dashboard</title>
    ${response}    Server Request    GET    /admin
    Should Be Equal As Integers    ${response}[status]    200
    Should Contain    ${response}[body]    <title>Admin Page</title>

Server Adds Outputs And Regenerates The Dashboard
    Server Should Have 0 Outputs
    Add Output Via Server    output-20260817-021512.xml    tags=prod:project_1    version=1.0
    Add Output Via Server    output-20260817-060004.xml    tags=dev:project_2
    ${outputs}    Get Server Outputs
    Length Should Be    ${outputs}    2
    Should Be Equal    ${outputs}[0][name]    WebshopUI
    Should Be Equal    ${outputs}[0][tags]    prod,project_1
    Should Be Equal    ${outputs}[1][name]    WebshopAPI
    Open Served Dashboard
    Should Show 2 Of 2 Runs
    Set Run Filter    value=WebshopUI
    Should Show 1 Of 1 Runs

Server Adds Raw Output Data With An Alias
    Add Output Data Via Server    output-20260818-021545.xml    alias=nightly-ui
    ${outputs}    Get Server Outputs
    Length Should Be    ${outputs}    1
    Should Be Equal    ${outputs}[0][alias]    nightly-ui

Server Removes Outputs By Tag, Index And Alias
    [Documentation]    Runs added by path get their file name as alias.
    Add Output Via Server    output-20260817-021512.xml    tags=keep
    Add Output Via Server    output-20260818-021545.xml    tags=drop
    Add Output Via Server    output-20260819-144031.xml    tags=keep
    Server Should Have 3 Outputs
    Remove Outputs Via Server    {"tags": ["drop"]}
    Server Should Have 2 Outputs
    Remove Outputs Via Server    {"indexes": ["-1"]}
    ${outputs}    Get Server Outputs
    Length Should Be    ${outputs}    1
    Should Be Equal    ${outputs}[0][alias]    output-20260817-021512
    Add Output Via Server    output-20260818-021545.xml
    Remove Outputs Via Server    {"aliases": ["output-20260817-021512"]}
    ${outputs}    Get Server Outputs
    Length Should Be    ${outputs}    1
    Should Be Equal    ${outputs}[0][alias]    output-20260818-021545
    Remove Outputs Via Server    {"all": true}
    Server Should Have 0 Outputs
    Open Served Dashboard
    Should Show 0 Of 0 Runs

Server Links Uploaded Logs To Their Runs
    [Documentation]    log-XYZ.html is stored in robot_logs/ and linked to the run of output-XYZ.xml;
    ...    the hosted dashboard then opens it through /log?path=.
    Add Output Via Server    output-20260817-021512.xml
    Add Log Via Server    log-20260817-021512.html    <html><body>uploaded log</body></html>
    ${logs}    Get Server Logs
    Should Be Equal    ${logs}    ${{ ["log-20260817-021512.html"] }}
    File Should Exist    path=${SERVER_DIR}/robot_logs/log-20260817-021512.html
    ${response}    Server Request    GET    /log?path=robot_logs/log-20260817-021512.html
    Should Be Equal As Integers    ${response}[status]    200
    Should Contain    ${response}[body]    uploaded log
    Open Served Dashboard
    ${run_path}    Evaluate JavaScript    ${None}    () => runs[0].path
    Should End With    ${run_path}    log-20260817-021512.html
    Server Request Should Succeed    DELETE    /remove-log    {"log_name": "log-20260817-021512.html"}
    ${logs}    Get Server Logs
    Should Be Empty    ${logs}

Server Requires Basic Auth For Admin And Mutations When Configured
    [Setup]    Start Dashboard Server    auth=True
    ${response}    Server Request    GET    /admin
    Should Be Equal As Integers    ${response}[status]    401
    ${response}    Server Request    GET    /admin    headers=${{ {"Authorization": "Basic d3Jvbmc6d3Jvbmc="} }}
    Should Be Equal As Integers    ${response}[status]    401
    ${headers}    Basic Auth Header
    ${response}    Server Request    GET    /admin    headers=${headers}
    Should Be Equal As Integers    ${response}[status]    200
    ${response}    Server Request    POST    /add-outputs    {"output_path": "${OUTPUTS_FOLDER}/output-20260817-021512.xml"}
    Should Be Equal As Integers    ${response}[status]    401
    Add Output Via Server    output-20260817-021512.xml    headers=${headers}
    # read-only endpoints and the dashboard itself stay open
    Server Should Have 1 Outputs
    ${response}    Server Request    GET    /
    Should Be Equal As Integers    ${response}[status]    200

Server Without Autoupdate Regenerates On Refresh Only
    [Setup]    Start Dashboard Server    extra_args=--noautoupdate
    Add Output Via Server    output-20260817-021512.xml
    Open Served Dashboard
    Should Show 0 Of 0 Runs
    Server Request Should Succeed    POST    /refresh-dashboard
    Open Served Dashboard
    Should Show 1 Of 1 Runs

Listener Uploads Output And Log To The Server
    ${result}    Run Robot With Dashboard Listener    listener_args=:tags=listener,ci:version=2.0:uploadlog=true
    Should Not Contain    ${result.stdout}    ERROR
    Should Contain    ${result.stdout}    robotdashboardlistener: starting processing output.xml
    ${outputs}    Get Server Outputs
    Length Should Be    ${outputs}    1
    Should Be Equal    ${outputs}[0][name]    Listener Suite
    Should Be Equal    ${outputs}[0][tags]    listener,ci
    ${logs}    Get Server Logs
    Should Be Equal    ${logs}    ${{ ["log-listener.html"] }}
    Open Served Dashboard
    Should Show 1 Of 1 Runs
    ${run}    Evaluate JavaScript    ${None}    () => ({ passed: runs[0].passed, failed: runs[0].failed, version: runs[0].project_version })
    Should Be Equal As Integers    ${run}[passed]    1
    Should Be Equal As Integers    ${run}[failed]    1
    Should Be Equal    ${run}[version]    2.0

Server Under A Base Path Serves Everything Below The Prefix
    [Documentation]    --basepath is for proxies that keep the prefix: every route moves below it, the bare
    ...    prefix and the root redirect to it with a trailing slash, and the links between pages stay below it.
    [Setup]    Start Dashboard Server    basepath=/tools/dashboards
    ${response}    Server Request    GET    /
    Should Be Equal As Integers    ${response}[status]    200
    Should Contain    ${response}[body]    <title>Robot Framework Dashboard</title>
    ${response}    Http    ${SERVER_ROOT}/admin
    Should Be Equal As Integers    ${response}[status]    404
    Go To    url=${SERVER_ROOT}/tools/dashboards
    Get Url    ==    ${SERVER_ROOT}/tools/dashboards/
    Go To    url=${SERVER_ROOT}/
    Get Url    ==    ${SERVER_ROOT}/tools/dashboards/
    Add Output Via Server    output-20260817-021512.xml
    Open Served Dashboard
    Should Show 1 Of 1 Runs
    Click    id=openDashboard
    Wait For Load State    load
    Get Url    ==    ${SERVER_URL}/admin
    Admin Run Table Should Contain    WebshopUI
    Click    text=Swagger API Docs
    Get Url    ==    ${SERVER_URL}/docs
    Swagger Should Execute Get Outputs Below    ${SERVER_URL}/get-outputs

Server Under A Base Path Opens Logs Below The Prefix
    [Setup]    Start Dashboard Server    basepath=/tools/dashboards
    Add Output Via Server    output-20260817-021512.xml
    Add Log Via Server    log-20260817-021512.html    <html><body>uploaded log</body></html>
    Open Served Dashboard
    ${log_url}    Evaluate JavaScript    ${None}
    ...    () => { let opened; window.open = (url) => { opened = url }; open_log_from_path(runs[0].path); return new URL(opened, location.href).href }
    Should Start With    ${log_url}    ${SERVER_URL}/log?path=
    Go To    url=${log_url}
    Browser.Get Text    body    ==    uploaded log

Listener Uploads Through The Base Path
    [Setup]    Start Dashboard Server    basepath=/tools/dashboards
    ${result}    Run Robot With Dashboard Listener    listener_args=:basepath=/tools/dashboards:uploadlog=true
    Should Not Contain    ${result.stdout}    ERROR
    Server Should Have 1 Outputs
    ${logs}    Get Server Logs
    Should Be Equal    ${logs}    ${{ ["log-listener.html"] }}

Dashboard, Admin Page And Docs Work Behind A Proxy That Strips The Prefix
    [Documentation]    Without --basepath the server never sees the prefix (Apache 'ProxyPass /dashboards/ ...'),
    ...    so this only works when every link and request of the pages is relative.
    Start Strip Prefix Proxy    /dashboards
    Go To    url=${SERVER_URL}/admin
    Fill Text    id=outputPath    ${OUTPUTS_FOLDER}/output-20260817-021512.xml
    Click    id=addOutputPath
    Admin Run Table Should Contain    WebshopUI
    Click    css=a#openDashboard
    Wait For Dashboard Ready
    Get Url    ^=    ${SERVER_URL}/
    Should Show 1 Of 1 Runs
    Click    id=openDashboard
    Wait For Load State    load
    Get Url    ==    ${SERVER_URL}/admin
    Click    text=Swagger API Docs
    Get Url    ==    ${SERVER_URL}/docs
    Swagger Should Execute Get Outputs Below    ${SERVER_URL}/get-outputs

Teams Have Their Own Dashboard, Admin Page And Database
    [Documentation]    --teams hosts a dashboard per team: a run added to one team is not in the other one,
    ...    neither in the endpoints nor in the data of the dashboard page.
    [Setup]    Start Dashboard Server    teams=${TWO_TEAMS}
    Add Output Via Server    output-20260817-021512.xml
    Use Team    team-b
    Add Output Via Server    output-20260817-060004.xml
    Add Output Via Server    output-20260818-021545.xml
    Server Should Have 2 Outputs
    Go To    url=${TEAMS_URL}/
    Click    text=Team A
    Wait For Dashboard Ready
    Get Title    ==    Robot Framework Dashboard - Team A
    Should Show 1 Of 1 Runs
    Click    id=openDashboard
    Wait For Load State    load
    Get Url    ==    ${TEAMS_URL}/team-a/admin
    Browser.Get Text    id=teamTitle    ==    Team A
    Admin Run Table Should Contain    WebshopUI
    Get Element Count    css=#runTable tbody tr    ==    1
    Open Served Dashboard
    Get Title    ==    Robot Framework Dashboard - team-b
    Should Show 2 Of 2 Runs

Teams Can Not Open Each Others Logs
    [Setup]    Start Dashboard Server    teams=${TWO_TEAMS}
    Add Output Via Server    output-20260817-021512.xml
    Add Log Via Server    log-20260817-021512.html    <html><body>log of team A</body></html>
    File Should Exist    path=${SERVER_DIR}/robot_logs/team-a/log-20260817-021512.html
    ${response}    Server Request    GET    /log?path=robot_logs/team-a/log-20260817-021512.html
    Should Contain    ${response}[body]    log of team A
    Use Team    team-b
    ${logs}    Get Server Logs
    Should Be Empty    ${logs}
    ${response}    Server Request    GET    /log?path=robot_logs/team-a/log-20260817-021512.html
    Should Be Equal As Integers    ${response}[status]    404

Listener Uploads To A Team Below A Base Path
    [Setup]    Start Dashboard Server    teams=${TWO_TEAMS}    basepath=/dashboards
    Use Team    team-b
    ${result}    Run Robot With Dashboard Listener    listener_args=:basepath=/dashboards/team-b:uploadlog=true
    Should Not Contain    ${result.stdout}    ERROR
    Server Should Have 1 Outputs
    Use Team    team-a
    Server Should Have 0 Outputs

Protected Dashboard Needs A Login And An Upload Token Can Only Upload
    [Documentation]    --protectdashboard and --uploadtoken on a server without teams.
    [Setup]    NONE
    ${hash}    Hash Secret    ci-token
    Start Dashboard Server    auth=True    extra_args=--protectdashboard --uploadtoken '${hash}'
    VAR    ${token}    {"Authorization": "Bearer ci-token"}
    ${admin}    Basic Auth Header
    FOR    ${path}    IN    /    /get-outputs    /get-logs    /docs    /log?path=x
        Server Should Answer 401 To GET ${path} With ${None}
        Server Should Answer 401 To GET ${path} With ${token}
    END
    Server Should Answer 401 To GET /admin With ${token}
    ${result}    Run Robot With Dashboard Listener    listener_args=:token=ci-token:uploadlog=true
    Should Not Contain    ${result.stdout}    ERROR
    ${response}    Server Request    GET    /get-outputs    headers=${admin}
    Length Should Be    ${response}[body]    1
    Log In The Browser As    ${SERVER_USER}    ${SERVER_PASS}
    Open Served Dashboard
    Should Show 1 Of 1 Runs

Teams With Logins Keep Each Others Users And Tokens Out
    [Documentation]    Both teams have a user 'lead' with another password, so a login can only match its own team.
    [Setup]    Start Dashboard Server With Team Logins
    ${viewer}    Basic Auth Header    viewer    viewer-secret
    ${lead_a}    Basic Auth Header    lead    lead-secret
    ${lead_b}    Basic Auth Header    lead    other-secret
    ${admin}    Basic Auth Header
    # team B is open for reading, but only its own writer and the admin can open its admin page
    Server Should Answer 200 To GET /get-outputs With ${None}
    Server Should Answer 200 To GET /admin With ${lead_b}
    Server Should Answer 200 To GET /admin With ${admin}
    Server Should Answer 401 To GET /admin With ${lead_a}
    # the token of team A doesn't work for team B
    ${result}    Run Robot With Dashboard Listener    listener_args=:basepath=/team-b:token=token-a
    Should Contain    ${result.stdout}    ERROR
    Server Should Have 0 Outputs
    Use Team    team-a
    ${result}    Run Robot With Dashboard Listener    listener_args=:basepath=/team-a:token=token-a:uploadlog=true
    Should Not Contain    ${result.stdout}    ERROR
    Server Should Answer 401 To GET /get-outputs With ${None}
    Server Should Answer 401 To GET /get-outputs With ${lead_b}
    Server Should Answer 401 To GET /admin With ${viewer}
    Server Should Answer 200 To GET /admin With ${lead_a}
    Log In The Browser As    viewer    viewer-secret
    Open Served Dashboard
    Get Title    ==    Robot Framework Dashboard - Team A
    Should Show 1 Of 1 Runs
