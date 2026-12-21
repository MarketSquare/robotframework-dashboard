from fastapi_offline import FastAPIOffline
from fastapi import Depends, FastAPI, HTTPException, Request, status
from fastapi.openapi.docs import get_redoc_html, get_swagger_ui_html
from fastapi.responses import HTMLResponse, FileResponse, RedirectResponse
from fastapi.security import HTTPBasic, HTTPBasicCredentials
from uvicorn import run

from html import escape
from os.path import join, abspath, dirname
from pathlib import Path
from typing import List, Optional
from secrets import compare_digest

from .robotdashboard import RobotDashboard
from .dependencies import DependencyProcessor

# re-exported so 'from robotframework_dashboard.server import ResponseMessage' keeps working
from .server_models import (
    AddLog,
    AddOutput,
    GetLog,
    GetOutput,
    RemoveLog,
    RemoveOutputs,
    ResponseMessage,
)
from .server_paths import is_log_resource, is_within, log_path_from_run_path, normalize_basepath
from .server_routes_logs import register_log_routes
from .server_routes_outputs import register_output_routes
from .teams import Team
from .version import __version__

DASHBOARD_FILE = "robot_dashboard.html"
LOG_FOLDER = "robot_logs"
# in teams mode: <TEAM_DASHBOARD_FOLDER>/<team>.html and <LOG_FOLDER>/<team>/
TEAM_DASHBOARD_FOLDER = "robot_dashboards"


def team_dashboard_file(team: Team) -> str:
    return join(TEAM_DASHBOARD_FOLDER, f"{team.name}.html")


def add_prefix_redirect(app: FastAPI, prefix: str, from_paths: List[str]):
    """Redirect to the prefix with a trailing slash: without it relative links resolve against the parent path.
    The location only holds a path, so it doesn't depend on the host or scheme a proxy forwards."""

    def redirect_to_prefix(request: Request):
        query = f"?{request.url.query}" if request.url.query else ""
        return RedirectResponse(f"{prefix}/{query}", status_code=307)

    for path in from_paths:
        app.add_api_route(path, redirect_to_prefix, methods=["GET", "HEAD"], include_in_schema=False)


class ApiServer:
    """Robot Dashboard server implementation, this class handles the admin page and all functions related to the server"""

    def __init__(
        self,
        server_host: str,
        server_port: int,
        server_user: str,
        server_pass: str,
        offline_dependencies: bool,
        no_autoupdate: bool = False,
        ssl_certfile: str = None,
        ssl_keyfile: str = None,
        basepath: str = "",
        team: Optional[Team] = None,
    ):
        """Init function that starts up the fastapi app and initializes all the vars and endpoints"""
        # the docs pages are registered in _setup_docs_routes with relative urls, so they work under any prefix
        # "Try it out" resolves the relative server url against openapi.json, so requests keep the sub-path
        self.app = FastAPIOffline(
            title=f"Robot Framework Dashboard Server{f' - {team.title}' if team else ''}",
            version=__version__,
            docs_url=None,
            redoc_url=None,
            servers=[{"url": ".", "description": "This server"}],
        )
        self.security = HTTPBasic(auto_error=False)
        self.robotdashboard: RobotDashboard
        self.server_host = server_host
        self.server_port = server_port
        self.server_user = server_user
        self.server_pass = server_pass
        self.offline = offline_dependencies
        self.no_autoupdate = no_autoupdate
        self.ssl_certfile = ssl_certfile
        self.ssl_keyfile = ssl_keyfile
        self.team = team
        self.dashboard_file = team_dashboard_file(team) if team else DASHBOARD_FILE
        self.log_dir = join(LOG_FOLDER, team.name) if team else LOG_FOLDER
        self.latest_log_dir = None
        self.basepath = normalize_basepath(basepath)

        self._setup_docs_routes()
        self._setup_routes()
        self._setup_catch_all_route()
        self.asgi_app = self._mount_under_basepath() if self.basepath else self.app

    def _setup_docs_routes(self):
        """Swagger and Redoc pages with urls relative to the page, so they keep working when a proxy
        serves the server under a sub-path (with or without --basepath)"""
        title = self.app.title
        openapi_url = self.app.openapi_url.lstrip("/")
        static_url = "static-offline-docs"

        @self.app.get("/docs", include_in_schema=False)
        async def swagger_page() -> HTMLResponse:
            return get_swagger_ui_html(
                openapi_url=openapi_url,
                title=f"{title} - Swagger UI",
                swagger_js_url=f"{static_url}/swagger-ui-bundle.js",
                swagger_css_url=f"{static_url}/swagger-ui.css",
                swagger_favicon_url=f"{static_url}/favicon.png",
            )

        @self.app.get("/redoc", include_in_schema=False)
        async def redoc_page() -> HTMLResponse:
            return get_redoc_html(
                openapi_url=openapi_url,
                title=f"{title} - ReDoc",
                redoc_js_url=f"{static_url}/redoc.standalone.js",
                redoc_favicon_url=f"{static_url}/favicon.png",
                with_google_fonts=False,
            )

    def _mount_under_basepath(self):
        """Serve every route under --basepath, for proxies that keep the prefix when forwarding"""
        root_app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
        add_prefix_redirect(root_app, self.basepath, from_paths=[self.basepath, "/"])
        root_app.mount(self.basepath, self.app)
        return root_app

    def _get_admin_page(self):
        admin_file = join(dirname(abspath(__file__)), "./templates", "admin.html")
        with open(admin_file, "r", encoding="utf-8") as _f:
            admin_html = _f.read()
        admin_html = admin_html.replace(
            "<!-- placeholder_refresh_card_visibility -->",
            "" if self.no_autoupdate else "hidden",
        )
        admin_html = admin_html.replace(
            "<!-- placeholder_noautoupdate -->",
            "true" if self.no_autoupdate else "false",
        )
        team_title = escape(self.team.title) if self.team else ""
        admin_html = admin_html.replace(
            "<!-- placeholder_team -->",
            f'<span class="navbar-text fw-bold ms-2 me-3" id="teamTitle">{team_title}</span>' if self.team else "",
        )
        if self.team:
            admin_html = admin_html.replace("<title>Admin Page</title>", f"<title>Admin Page - {team_title}</title>")
        dependency_processor = DependencyProcessor(admin_page=True)
        admin_html = admin_html.replace(
            "<!-- placeholder_javascript -->", dependency_processor.get_js_block()
        )
        admin_html = admin_html.replace(
            "<!-- placeholder_css -->", dependency_processor.get_css_block()
        )
        admin_html = admin_html.replace(
            "<!-- placeholder_dependencies -->",
            dependency_processor.get_dependencies_block(self.offline),
        )
        admin_html = admin_html.replace('"placeholder_version"', __version__)
        return admin_html

    def _authenticate(self, credentials: Optional[HTTPBasicCredentials]):
        if not self.server_user or not self.server_pass:
            return "anonymous"
        if credentials is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Not authenticated",
                headers={"WWW-Authenticate": "Basic"},
            )
        correct_username = compare_digest(credentials.username.encode("utf-8"), self.server_user.encode("utf-8"))
        correct_password = compare_digest(credentials.password.encode("utf-8"), self.server_pass.encode("utf-8"))
        if not (correct_username and correct_password):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid authentication credentials",
                headers={"WWW-Authenticate": "Basic"},
            )
        return credentials.username

    def _setup_routes(self):
        """Register the HTML serving routes, then hand the output and log routes to their own modules"""

        def authenticate(
            credentials: Optional[HTTPBasicCredentials] = Depends(self.security),
        ):
            return self._authenticate(credentials)

        if not self.server_user or not self.server_pass:

            @self.app.get("/admin", response_class=HTMLResponse, include_in_schema=False)
            async def admin_page():
                """Admin page endpoint function"""
                return self._get_admin_page()

        else:

            @self.app.get("/admin", response_class=HTMLResponse, include_in_schema=False)
            async def admin_page(username: str = Depends(authenticate)):
                """Admin page endpoint function"""
                return self._get_admin_page()

        @self.app.get(
            "/", response_class=HTMLResponse, include_in_schema=False
        )
        async def dashboard_page():
            """Serve robotdashboard HTML endpoint function"""
            with open(self.dashboard_file, "r", encoding="utf-8") as _f:
                robot_dashboard_html = _f.read()
            return robot_dashboard_html

        @self.app.post("/refresh-dashboard")
        async def refresh_dashboard(username: str = Depends(authenticate)) -> ResponseMessage:
            """Manually trigger regeneration of the dashboard HTML"""
            console = "no console output"
            try:
                console = self.robotdashboard.create_dashboard()
                response = {
                    "success": "1",
                    "message": "SUCCESS: Dashboard refreshed successfully!",
                    "console": console,
                }
            except Exception as error:
                message = f"Something went wrong while refreshing the dashboard, ERROR: {error}"
                response = {"success": "0", "message": message, "console": console}
            return response

        # stays next to the catch-all route below: it is the only place latest_log_dir is set
        @self.app.get("/log", response_class=HTMLResponse, include_in_schema=False)
        async def log_page(path: str):
            """Serve log HTML and store the log directory for resources.
            Only logs the server knows about are served: files in the log folder or the log next to a stored output."""
            try:
                log_path = Path(path).resolve()
                if self._is_known_log(log_path) and log_path.is_file():
                    log_html = log_path.read_text(encoding="utf-8")
                    self.latest_log_dir = log_path.parent
                    return HTMLResponse(content=log_html)
            except (OSError, ValueError):
                pass  # a malformed path (e.g. a null byte) or an unreadable file gets the 404 page as well
            log_html = f"""<!DOCTYPE html>
                <html lang="en">
                    <head><meta charset="UTF-8"><title>404 - File Not Found</title></head>
                    <body>
                        <h1>404 - File Not Found</h1>
                        <p>The file you are looking for ({escape(path)}) could not be found on the server!</p>
                    </body>
                </html>
            """
            return HTMLResponse(content=log_html, status_code=404)

        register_output_routes(self, authenticate)
        register_log_routes(self, authenticate)

    def _setup_catch_all_route(self):
        """Catch-all route for any resource after all other routes
        This will try to resolve based on screenshots that are relative to the log files
        If it doesn't find any matching file nothing will happen"""

        @self.app.get("/{full_path:path}", include_in_schema=False)
        async def catch_all(full_path: str):
            if self.latest_log_dir is None:
                raise HTTPException(404, "No log file opened yet")

            resource_path = (self.latest_log_dir / full_path).resolve()
            if (
                not is_within(resource_path, self.latest_log_dir)
                or not is_log_resource(resource_path)
                or self._belongs_to_another_team(resource_path)
            ):
                raise HTTPException(403, "Access denied")

            if not resource_path.exists():
                raise HTTPException(404, f"Resource {full_path} not found")

            return FileResponse(resource_path)

    def _is_known_log(self, log_path: Path) -> bool:
        """A log may be served when it is in the log folder or is the log of an output stored in the database"""
        if self._belongs_to_another_team(log_path):
            return False
        if is_within(log_path, Path(self.log_dir)):
            return True
        try:
            run_paths = self.robotdashboard.get_run_paths().values()
        except Exception:
            return False
        for run_path in run_paths:
            if not run_path or run_path.startswith(("http://", "https://")):
                continue
            expected_log = log_path_from_run_path(run_path)
            # compare the names first so only a likely match costs a filesystem lookup
            if expected_log.name == log_path.name and expected_log.resolve() == log_path:
                return True
        return False

    def _belongs_to_another_team(self, path: Path) -> bool:
        """The paths stored in a team's database are chosen by whoever uploads to it, so they can point at
        the logs or the dashboard of another team"""
        if not self.team:
            return False
        if is_within(path, Path(LOG_FOLDER)):
            return not is_within(path, Path(self.log_dir))
        return is_within(path, Path(TEAM_DASHBOARD_FOLDER)) and path.resolve() != Path(self.dashboard_file).resolve()

    def set_robotdashboard(self, robotdashboard: RobotDashboard):
        """Function to initialize the RobotDashboard class"""
        self.robotdashboard = robotdashboard

    def run(self):  # pragma: no cover
        """Function to start up the FastAPI server through uvicorn"""
        run(
            self.asgi_app,
            host=self.server_host,
            port=self.server_port,
            ssl_certfile=self.ssl_certfile,
            ssl_keyfile=self.ssl_keyfile,
        )
