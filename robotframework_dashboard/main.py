from .arguments import ArgumentParser
from .robotdashboard import RobotDashboard
from .teams import fill_team
from sys import argv, exit


def main():
    """Main function that runs robotdashboard. Everything is orchestrated from here!"""
    # only the hash is printed then, so a script can store the output
    if "--hashpassword" not in argv:
        _print_banner()
    arguments = ArgumentParser().get_arguments()
    if not arguments.start_server:
        _run_steps(_create_robotdashboard(arguments), arguments)
        return

    _check_server_dependencies()
    # the server starts after the first normal run, so there is a dashboard to serve
    if arguments.teams:
        from robotframework_dashboard.server_teams import TeamsServer

        team_servers = []
        for team in arguments.teams:
            print(f" Team '{team.name}'")
            team_servers.append(_prepare_server(arguments, team))
        TeamsServer(team_servers, arguments.basepath).run()
    else:
        _prepare_server(arguments).run()


def _print_banner():
    print(
        "======================================================================================"
    )
    print(
        """ ____   ___  ____   ___ _____ ____    _    ____  _   _ ____   ___    _    ____  ____  
|  _ \\ / _ \\| __ ) / _ |_   _|  _ \\  / \\  / ___|| | | | __ ) / _ \\  / \\  |  _ \\|  _ \\ 
| |_) | | | |  _ \\| | | || | | | | |/ _ \\ \\___ \\| |_| |  _ \\| | | |/ _ \\ | |_) | | | |
|  _ <| |_| | |_) | |_| || | | |_| / ___ \\ ___) |  _  | |_) | |_| / ___ \\|  _ <| |_| |
|_| \\_\\\\___/|____/ \\___/ |_| |____/_/   \\_|____/|_| |_|____/ \\___/_/   \\_|_| \\_|____/ 
"""
    )
    print(
        "======================================================================================"
    )


def _create_robotdashboard(arguments, team=None):
    """The RobotDashboard of the command line, or of one team: then with the {team} placeholders filled in"""
    database_path = arguments.database_path
    log_removed = arguments.log_removed
    if team:
        database_path = fill_team(database_path, team)
        if log_removed:
            log_removed = log_removed._replace(path=fill_team(log_removed.path, team))
    return RobotDashboard(
        database_path,
        arguments.generate_dashboard,
        arguments.dashboard_name,
        arguments.generation_datetime,
        arguments.list_runs,
        arguments.dashboard_title,
        arguments.database_class,
        arguments.json_config,
        arguments.message_config,
        arguments.quantity,
        arguments.use_logs,
        arguments.offline_dependencies,
        arguments.force_json_config,
        arguments.project_version,
        arguments.no_vacuum,
        arguments.no_autoupdate,
        arguments.timezone,
        arguments.log_url,
        arguments.custom_filters,
        log_removed,
        arguments.message_length,
    )


def _run_steps(robotdashboard, arguments):
    # 1. Database preparation
    robotdashboard.initialize_database(suppress=False)
    # 2. Processing output XML(s)
    robotdashboard.process_outputs(
        output_file_info_list=arguments.outputs,
        output_folder_configs=arguments.output_folder_paths,
    )
    # 3. Listing all available runs in the database
    robotdashboard.print_runs()
    # 4. Removing runs from the database
    robotdashboard.remove_outputs(remove_runs=arguments.remove_runs)
    # 5. Creating dashboard HTML
    robotdashboard.create_dashboard()


def _check_server_dependencies():
    try:
        import robotframework_dashboard.server
        import python_multipart
    except ModuleNotFoundError:
        print(
            "  ERROR: The packages 'fastapi-offline', 'uvicorn' and 'python_multipart' are required to run the server!"
        )
        print(
            "         Please install them using  'pip install robotframework-dashboard[server]'"
        )
        print(
            "         Or                         'pip install robotframework-dashboard[all]'"
        )
        exit(1)


def _prepare_server(arguments, team=None):
    """Create the database and the dashboard, and the server that hosts them; with a team only that team's"""
    from robotframework_dashboard.server import ApiServer

    server = ApiServer(
        arguments.server_host,
        arguments.server_port,
        # with teams the login of --server is the admin in the logins of every team
        "" if team else arguments.server_user,
        "" if team else arguments.server_pass,
        arguments.offline_dependencies,
        arguments.no_autoupdate,
        arguments.ssl_certfile,
        arguments.ssl_keyfile,
        # the teams server serves the base path, a team only knows its own routes
        "" if team else arguments.basepath,
        team,
        arguments.protect_dashboard,
        arguments.upload_tokens or (),
    )
    robotdashboard = _create_robotdashboard(arguments, team)
    # options of a normal run that are fixed in server mode
    robotdashboard.dashboard_name = server.dashboard_file
    title = arguments.dashboard_title or "Robot Framework Dashboard"
    robotdashboard.dashboard_title = f"{title} - {team.title}" if team else title
    robotdashboard.generate_dashboard = True
    robotdashboard.server = True
    _run_steps(robotdashboard, arguments)
    server.set_robotdashboard(robotdashboard)
    return server


if __name__ == "__main__":  # pragma: no cover
    main()
