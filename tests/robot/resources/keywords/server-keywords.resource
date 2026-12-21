*** Settings ***
Documentation    Keywords for the --server end-to-end tests: one robotdashboard server process per test on
...              its own port and in its own working directory, driven through the REST API with the
...              Browser library's Http keyword and opened in the browser like a user would.
Library    OperatingSystem
Library    Process
Library    Browser
Resource    dashboard-keywords.resource
Resource    general-keywords.resource


*** Variables ***
${SERVER_BASE_PORT}    8600
${PROXY_BASE_PORT}    9600
${SERVER_USER}    admin
${SERVER_PASS}    secret
${SERVER_DIR}    ${None}
${SERVER_URL}    ${None}
${SERVER_ROOT}    ${None}
${TEAMS_URL}    ${None}
${SERVER_PORT}    ${None}
${PROXY_STARTED}    ${False}
${OUTPUTS_FOLDER}    ${CURDIR}/../outputs


*** Keywords ***
Start Dashboard Server
    [Documentation]    Starts `robotdashboard --server` in a fresh directory below the results folder
    ...    (the server writes robot_dashboard.html, the database and robot_logs/ into its working
    ...    directory). The port is derived from the shared dashboard index so parallel tests never
    ...    collide. ${auth}=True adds ${SERVER_USER}:${SERVER_PASS}; ${extra_args} are appended as-is.
    ...    ${basepath} starts it with --basepath: ${SERVER_URL} then ends in the prefix, ${SERVER_ROOT} never does.
    ...    ${teams} is the content of a --teams file; every keyword then works on the first team until `Use Team`.
    [Arguments]    ${auth}=False    ${extra_args}=${EMPTY}    ${basepath}=${EMPTY}    ${teams}=${None}
    ${index}    Get Dashboard Index
    Release Lock    name=dashboard_index
    VAR    ${DASHBOARD_INDEX}    ${index}    scope=test
    ${port}    Evaluate    ${SERVER_BASE_PORT} + ${index}
    VAR    ${SERVER_PORT}    ${port}    scope=test
    VAR    ${SERVER_ROOT}    http://127.0.0.1:${port}    scope=test
    VAR    ${SERVER_URL}    ${SERVER_ROOT}${basepath}    scope=test
    VAR    ${TEAMS_URL}    ${SERVER_URL}    scope=test
    IF    $basepath    VAR    ${extra_args}    ${extra_args} --basepath ${basepath}
    VAR    ${SERVER_DIR}    ${OUTPUT_DIR}/server_${index}    scope=test
    Create Directory    path=${SERVER_DIR}
    VAR    ${database}    robotresults.db
    IF    $teams
        Create File    path=${SERVER_DIR}/teams.json    content=${teams}
        VAR    ${extra_args}    ${extra_args} --teams teams.json
        VAR    ${database}    robotresults_{team}.db
        Use Team    ${{ list(json.loads($teams)["teams"])[0] }}
    END
    VAR    ${server}    127.0.0.1:${port}
    IF    ${auth}    VAR    ${server}    ${server}:${SERVER_USER}:${SERVER_PASS}
    Start Process    robotdashboard --server ${server} -d ${database} ${extra_args}
    ...    shell=True    cwd=${SERVER_DIR}    alias=dashboard_server
    ...    stdout=${SERVER_DIR}/server_stdout.txt    stderr=STDOUT
    # the Http keyword runs fetch() inside the page, so the page must be on the server's origin
    # (the API sends no CORS headers); the JSON endpoint is the lightest page to park it on
    New Context    colorScheme=dark    viewport={"width": 1920, "height": 2000}
    New Page
    Wait Until Keyword Succeeds    30s    500ms    Go To    url=${SERVER_URL}/get-outputs
    VAR    ${headers}    ${None}
    IF    ${auth}
        ${headers}    Basic Auth Header
    END
    Server Should Respond    ${headers}

Use Team
    [Documentation]    Points every keyword of this file at the endpoints of one team of a --teams server.
    [Arguments]    ${team}
    VAR    ${SERVER_URL}    ${TEAMS_URL}/${team}    scope=test

Start Strip Prefix Proxy
    [Documentation]    Puts a proxy in front of the running server that serves it under ${prefix} and strips
    ...    the prefix before forwarding, like Apache's ProxyPass; ${SERVER_URL} then points at the proxy.
    ...    The server runs without --basepath, so only relative links keep working.
    [Arguments]    ${prefix}
    ${port}    Evaluate    ${PROXY_BASE_PORT} + ${DASHBOARD_INDEX}
    Start Process    ${{sys.executable}}    ${CURDIR}/../scripts/strip_prefix_proxy.py    ${port}    ${SERVER_PORT}    ${prefix}
    ...    alias=strip_proxy    stdout=${SERVER_DIR}/proxy_stdout.txt    stderr=STDOUT
    VAR    ${PROXY_STARTED}    ${True}    scope=test
    VAR    ${SERVER_URL}    http://127.0.0.1:${port}${prefix}    scope=test
    Wait Until Keyword Succeeds    30s    500ms    Go To    url=${SERVER_URL}/get-outputs
    Server Should Respond

Stop Dashboard Server
    Close Page
    Close Context
    IF    ${PROXY_STARTED}
        Terminate Process    handle=strip_proxy    kill=True
        ${proxy_log}    Get File    path=${SERVER_DIR}/proxy_stdout.txt
        Log    ${proxy_log}
    END
    ${result}    Terminate Process    handle=dashboard_server    kill=True
    ${stdout}    Get File    path=${SERVER_DIR}/server_stdout.txt
    Log    ${stdout}

Server Should Respond
    [Arguments]    ${headers}=${None}
    ${response}    Server Request    GET    /get-outputs    headers=${headers}
    Should Be Equal As Integers    ${response}[status]    200

Hash Secret
    [Documentation]    The hash of a password or upload token, made with the command of the docs.
    [Arguments]    ${secret}
    ${result}    Run Process    echo ${secret} | robotdashboard --hashpassword    shell=True
    Should Be Equal As Integers    ${result.rc}    0
    RETURN    ${result.stdout.strip()}

Start Dashboard Server With Team Logins
    [Documentation]    Team A only shows its dashboard after a login and has a reader 'viewer', a writer 'lead'
    ...    and an upload token 'token-a'. Team B is open for reading and has its own writer 'lead'.
    ...    The admin of the server is ${SERVER_USER}. The passwords are 'viewer-secret', 'lead-secret' and
    ...    'other-secret' (lead of team B).
    ${viewer}    Hash Secret    viewer-secret
    ${lead_a}    Hash Secret    lead-secret
    ${lead_b}    Hash Secret    other-secret
    ${token}    Hash Secret    token-a
    ${teams}    Evaluate
    ...    json.dumps({"teams": {"team-b": {"users": [{"name": "lead", "password_hash": $lead_b, "role": "writer"}]}, "team-a": {"title": "Team A", "protect_reads": True, "users": [{"name": "viewer", "password_hash": $viewer, "role": "reader"}, {"name": "lead", "password_hash": $lead_a, "role": "writer"}], "upload_tokens": [{"name": "ci", "token_hash": $token}]}}})
    ...    modules=json
    Start Dashboard Server    auth=True    teams=${teams}

Log In The Browser As
    [Documentation]    Replaces the browser page by one that answers the login prompt of the server.
    [Arguments]    ${user}    ${password}
    Close Context
    # the Browser library fills in $user and $password itself, so they don't end up in the log
    New Context    colorScheme=dark    viewport={"width": 1920, "height": 2000}
    ...    httpCredentials={"username": "$user", "password": "$password"}
    New Page

Server Should Answer ${status} To ${method} ${path} With ${headers}
    ${response}    Server Request    ${method}    ${path}    headers=${headers}
    Should Be Equal As Integers    ${response}[status]    ${status}

Basic Auth Header
    [Arguments]    ${user}=${SERVER_USER}    ${password}=${SERVER_PASS}
    ${token}    Evaluate    base64.b64encode(($user + ":" + $password).encode()).decode()    modules=base64
    RETURN    {"Authorization": "Basic ${token}"}

Server Request
    [Documentation]    One REST call; ${body} is a JSON string. Returns the Browser Http response dict
    ...    (status, body - parsed when JSON - and headers).
    [Arguments]    ${method}    ${path}    ${body}=${None}    ${headers}=${None}
    IF    $headers is None    VAR    &{headers}    &{EMPTY}
    ${response}    Http    ${SERVER_URL}${path}    method=${method}    body=${body}    headers=${headers}
    Log    ${response}
    RETURN    ${response}

Server Request Should Succeed
    [Documentation]    Runs the request and checks the ResponseMessage success flag of a mutation endpoint.
    [Arguments]    ${method}    ${path}    ${body}=${None}    ${headers}=${None}
    ${response}    Server Request    ${method}    ${path}    ${body}    ${headers}
    Should Be Equal As Integers    ${response}[status]    200
    Should Be Equal    ${response}[body][success]    1    msg=${response}[body][message]
    RETURN    ${response}

Add Output Via Server
    [Documentation]    POST /add-outputs with a fixture path; ${tags} colon separated like the CLI.
    ...    The alias of a run added by path is its file name (output_alias only applies to output_data).
    [Arguments]    ${output_name}    ${tags}=${EMPTY}    ${version}=${EMPTY}    ${headers}=${None}
    ${tag_list}    Evaluate    [tag for tag in $tags.split(":") if tag]
    ${body}    Evaluate
    ...    json.dumps({"output_path": $OUTPUTS_FOLDER + "/" + $output_name, "output_tags": $tag_list, "output_version": $version or None})
    ...    modules=json
    ${response}    Server Request Should Succeed    POST    /add-outputs    ${body}    ${headers}
    RETURN    ${response}

Add Output Data Via Server
    [Documentation]    POST /add-outputs with the raw XML of a fixture in output_data.
    [Arguments]    ${output_name}    ${alias}
    ${xml}    Get File    path=${OUTPUTS_FOLDER}/${output_name}
    ${body}    Evaluate    json.dumps({"output_data": $xml, "output_alias": $alias})    modules=json
    ${response}    Server Request Should Succeed    POST    /add-outputs    ${body}
    RETURN    ${response}

Get Server Outputs
    [Documentation]    GET /get-outputs as a list of {run_start, name, alias, tags, custom_filters}.
    ${response}    Server Request    GET    /get-outputs
    Should Be Equal As Integers    ${response}[status]    200
    RETURN    ${response}[body]

Server Should Have ${amount} Outputs
    ${outputs}    Get Server Outputs
    Length Should Be    ${outputs}    ${amount}

Remove Outputs Via Server
    [Documentation]    DELETE /remove-outputs; ${selector} is the JSON body, e.g. {"aliases": ["abc"]}.
    [Arguments]    ${selector}
    ${response}    Server Request Should Succeed    DELETE    /remove-outputs    ${selector}
    RETURN    ${response}

Add Log Via Server
    [Documentation]    POST /add-log links log-XYZ.html to the run of output-XYZ.xml in the database.
    [Arguments]    ${log_name}    ${content}
    ${body}    Evaluate    json.dumps({"log_name": $log_name, "log_data": $content})    modules=json
    ${response}    Server Request Should Succeed    POST    /add-log    ${body}
    RETURN    ${response}

Get Server Logs
    [Documentation]    GET /get-logs as a plain list of log file names.
    ${response}    Server Request    GET    /get-logs
    Should Be Equal As Integers    ${response}[status]    200
    ${logs}    Evaluate    [entry["log_name"] for entry in $response["body"]]
    RETURN    ${logs}

Open Served Dashboard
    [Documentation]    Opens the dashboard the server hosts at / in the browser page of this test.
    Go To    url=${SERVER_URL}/
    Wait For Dashboard Ready

Admin Run Table Should Contain
    [Documentation]    The admin page loads its run table from get-outputs once it has opened.
    [Arguments]    ${text}
    Wait For Elements State    css=#runTable >> text=${text}    visible    timeout=20s

Swagger Should Execute Get Outputs Below
    [Documentation]    Opens GET /get-outputs on the Swagger page, runs it with "Try it out" and checks the
    ...    request went to ${url} and answered 200, so the spec and the requests both kept the sub-path.
    [Arguments]    ${url}
    VAR    ${operation}    id=operations-default-get_outputs_get_outputs_get
    Click    ${operation} >> css=.opblock-summary
    Click    ${operation} >> css=button.try-out__btn
    Click    ${operation} >> css=button.execute
    Wait For Elements State    ${operation} >> css=.request-url pre    visible    timeout=20s
    Browser.Get Text    ${operation} >> css=.request-url pre    ==    ${url}
    Browser.Get Text    ${operation} >> css=.live-responses-table tr.response .response-col_status    ==    200

Run Robot With Dashboard Listener
    [Documentation]    Runs the listener fixture suite with the packaged listener pointed at this test's
    ...    server, the way a CI job would; output and log names follow the log linking convention.
    [Arguments]    ${listener_args}=${EMPTY}
    # built as a variable first: a literal "port=" in the argument would be taken as a named argument
    VAR    ${listener}    robotframework_dashboard.robotdashboardlistener:port=${SERVER_PORT}${listener_args}
    VAR    ${command}
    ...    robot --listener ${listener} --outputdir ${SERVER_DIR}/listener --output output-listener.xml --log log-listener.html --report report-listener.html ${CURDIR}/../listener/listener_suite.robot
    ${result}    Run Process    ${command}    shell=True    cwd=${SERVER_DIR}
    Log    ${result.stdout}
    Log    ${result.stderr}
    RETURN    ${result}
