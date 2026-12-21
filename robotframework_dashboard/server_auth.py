from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBasic, HTTPBasicCredentials, HTTPBearer

from typing import Optional

from .auth import ADMIN, ANONYMOUS, ANONYMOUS_LOGIN, READER, WRITER, Access, AccessPolicy, Login


class RouteAccess:
    """The FastAPI dependencies that guard the routes of one dashboard. Every route uses one of them:

    - read_dependencies (a list for 'dependencies='): the dashboard, the logs and the get endpoints, only
      checked with protect_reads
    - write: the admin page and refreshing the dashboard
    - upload: adding and removing outputs and logs, the only routes that accept an upload token

    They are not async, so FastAPI runs them in a thread and the slow password hash doesn't block the server."""

    def __init__(self, access: Access, realm: str):
        self.access = access
        self.policy = AccessPolicy(access)
        # a realm per dashboard makes browsers ask for, and remember, credentials per dashboard
        self.challenge = {"WWW-Authenticate": f'Basic realm="{realm}"'}
        basic = HTTPBasic(realm=realm, auto_error=False)
        bearer = HTTPBearer(description="An upload token", auto_error=False)

        def read(user: Optional[HTTPBasicCredentials] = Depends(basic)) -> Login:
            return self._authorize(user, (READER, WRITER))

        def write(user: Optional[HTTPBasicCredentials] = Depends(basic)) -> Login:
            return self._authorize(user, (WRITER,))

        def upload(
            user: Optional[HTTPBasicCredentials] = Depends(basic),
            token: Optional[HTTPAuthorizationCredentials] = Depends(bearer),
        ) -> Login:
            if token and self.access.has_logins:
                login = self.policy.token(token.credentials)
                if login is None:
                    raise self._unauthorized("Invalid upload token")
                return login
            return self._authorize(user, (WRITER,))

        self.read_dependencies = [Depends(read)] if access.protect_reads else []
        self.write = write
        self.upload = upload

    def _authorize(self, user: Optional[HTTPBasicCredentials], roles) -> Login:
        if not self.access.has_logins:
            return ANONYMOUS_LOGIN
        if user is None:
            raise self._unauthorized("Not authenticated")
        login = self.policy.user(user.username, user.password, roles)
        if login is None:
            # also for a valid login without the role: a 401 lets the browser ask for another one
            raise self._unauthorized("Invalid authentication credentials")
        return login

    def _unauthorized(self, detail: str) -> HTTPException:
        return HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=detail, headers=self.challenge)


def check_team_upload(login: Login, team, server_path: Optional[str] = None, log_url: Optional[str] = None):
    """In teams mode a login of one team must not reach files on the disk of the server: those can be the
    results or logs of another team. Raise PermissionError for a path only the server-wide admin may use."""
    if not team or login.role in (ADMIN, ANONYMOUS):
        return
    if server_path is not None:
        raise PermissionError(
            "only the admin of the server can add outputs by their path on the server, upload the file instead"
        )
    if log_url and not log_url.startswith(("http://", "https://")):
        raise PermissionError("the log url must start with http:// or https://")
