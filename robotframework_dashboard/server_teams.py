from fastapi import FastAPI
from fastapi.responses import HTMLResponse
from uvicorn import run

from html import escape
from os.path import abspath, dirname, join
from typing import List

from .auth import Access
from .server import ApiServer, add_prefix_redirect
from .server_auth import RouteAccess
from .server_paths import normalize_basepath
from .version import __version__


class TeamsServer:
    """One server for several teams. Every team is a complete ApiServer of its own (app, database, dashboard,
    logs) mounted under its name, so a team's endpoints have no way to reach the data of another team."""

    def __init__(self, team_servers: List[ApiServer], basepath: str = ""):
        self.team_servers = team_servers
        self.basepath = normalize_basepath(basepath)
        self.asgi_app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
        self._setup_routes()

    def _setup_routes(self):
        teams_page = self._get_teams_page()
        # the list belongs to no team, so with a server-wide admin only the admin can open it
        admin = self.team_servers[0].team.access.admin
        access = RouteAccess(Access(admin=admin, protect_reads=admin is not None), realm="Teams")

        @self.asgi_app.get(f"{self.basepath}/", response_class=HTMLResponse, dependencies=access.read_dependencies)
        async def teams_overview():
            """The list of teams, the only page that belongs to no team"""
            return teams_page

        if self.basepath:
            add_prefix_redirect(self.asgi_app, self.basepath, from_paths=[self.basepath, "/"])
        for server in self.team_servers:
            prefix = f"{self.basepath}/{server.team.name}"
            add_prefix_redirect(self.asgi_app, prefix, from_paths=[prefix])
            self.asgi_app.mount(prefix, server.app)

    def _get_teams_page(self):
        with open(join(dirname(abspath(__file__)), "templates", "teams.html"), encoding="utf-8") as file:
            html = file.read()
        rows = "\n".join(
            f'            <li><a href="{server.team.name}/">{escape(server.team.title)}</a>'
            f'<a class="admin" href="{server.team.name}/admin">Admin</a></li>'
            for server in self.team_servers
        )
        return html.replace("<!-- placeholder_teams -->", rows).replace('"placeholder_version"', __version__)

    def run(self):  # pragma: no cover
        """Start the server through uvicorn, the host, port and certificates are the same for every team"""
        server = self.team_servers[0]
        run(
            self.asgi_app,
            host=server.server_host,
            port=server.server_port,
            ssl_certfile=server.ssl_certfile,
            ssl_keyfile=server.ssl_keyfile,
        )
