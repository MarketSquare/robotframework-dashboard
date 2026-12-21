"""The teams file of --teams: which teams one server hosts, each with its own database, dashboard and logs"""

from json import loads
from pathlib import Path
from re import fullmatch
from typing import List, NamedTuple, Optional, Tuple

from .auth import ADMIN, READER, WRITER, Access, UploadToken, User, configured_hash

TEAM_PLACEHOLDER = "{team}"
TEAM_KEYS = ("title", "protect_reads", "users", "upload_tokens")
EXAMPLE = '{"teams": {"team-a": {"title": "Team A"}, "team-b": {}}}'


class Team(NamedTuple):
    name: str
    title: str
    access: Access = Access()


def fill_team(value: str, team: Team) -> str:
    """Replace the {team} placeholder of a path by the name of the team"""
    return str(value).replace(TEAM_PLACEHOLDER, team.name)


def _object_without_duplicates(pairs):
    """json keeps the last of two equal keys, which would silently drop a team"""
    keys = [key for key, _ in pairs]
    duplicates = sorted({key for key in keys if keys.count(key) > 1})
    if duplicates:
        raise ValueError(f"has a duplicate key: {', '.join(duplicates)}")
    return dict(pairs)


def load_teams(path: str, server_admin: Optional[User] = None) -> List[Team]:
    """Read and validate the teams file, raise ValueError with what is wrong with it.
    server_admin is the login of --server, which does the same as 'admin' in the file."""
    try:
        content = Path(path).read_text(encoding="utf-8")
    except OSError as error:
        raise ValueError(f"can't be read: {error}")
    try:
        config = loads(content, object_pairs_hook=_object_without_duplicates)
    except ValueError as error:
        raise ValueError(f"is not valid JSON: {error}")
    if not isinstance(config, dict) or not isinstance(config.get("teams"), dict) or not config["teams"]:
        raise ValueError(f"must contain at least one team, e.g. {EXAMPLE}")
    _check_keys(config, ("teams", "admin"), "the file")
    admin = server_admin
    if "admin" in config:
        if server_admin:
            raise ValueError("has an 'admin', but '--server' has a username and password too, use one of them")
        admin = _parse_user(config["admin"], "'admin'", name_key="user", fixed_role=ADMIN)
    teams = [_parse_team(name, options, admin) for name, options in config["teams"].items()]
    # one login means the server is meant to be protected, a team without any would then be open or unreachable
    if any(team.access.has_logins or team.access.protect_reads for team in teams):
        for team in teams:
            if not team.access.users and not admin:
                raise ValueError(f"team '{team.name}': nobody can log in to it, add 'users' or an 'admin' for all teams")
    return teams


def _parse_team(name: str, options: dict, admin: Optional[User]) -> Team:
    # part of the url and of file names: lowercase only, so two teams can't share a file on a case-insensitive disk
    if not fullmatch(r"[a-z0-9][a-z0-9_-]*", name):
        raise ValueError(
            f"team '{name}': a name is used in the url and can only hold a-z, 0-9, '-' and '_', "
            "and starts with a letter or number. Use 'title' for the name to show"
        )
    if not isinstance(options, dict):
        raise ValueError(f"team '{name}' must be an object, e.g. {EXAMPLE}")
    _check_keys(options, TEAM_KEYS, f"team '{name}'")
    title = options.get("title", name)
    if not isinstance(title, str) or not title.strip():
        raise ValueError(f"team '{name}': 'title' must be a non-empty text")
    protect_reads = options.get("protect_reads", False)
    if not isinstance(protect_reads, bool):
        raise ValueError(f"team '{name}': 'protect_reads' must be true or false")
    users = tuple(
        _parse_user(user, f"team '{name}': user {number}")
        for number, user in enumerate(_list_option(options, "users", name), start=1)
    )
    tokens = tuple(
        _parse_token(token, f"team '{name}': upload token {number}")
        for number, token in enumerate(_list_option(options, "upload_tokens", name), start=1)
    )
    _check_unique([user.name for user in (admin, *users) if user], f"team '{name}': user", " (the admin is a user of every team)")
    _check_unique([token.name for token in tokens], f"team '{name}': upload token")
    return Team(name, title.strip(), Access(users, tokens, admin, protect_reads))


def _check_unique(names: List[str], where: str, hint: str = ""):
    double = next((name for name in names if names.count(name) > 1), None)
    if double:
        raise ValueError(f"{where} '{double}' exists more than once{hint}")


def _list_option(options: dict, key: str, team: str) -> list:
    value = options.get(key, [])
    if not isinstance(value, list):
        raise ValueError(f"team '{team}': '{key}' must be a list")
    return value


def _parse_user(options: dict, where: str, name_key: str = "name", fixed_role: Optional[str] = None) -> User:
    _check_object(options, (name_key, "password_hash") if fixed_role else (name_key, "password_hash", "role"), where)
    name = _text_option(options, name_key, where)
    # ':' ends the name in HTTP Basic, and browsers don't agree on the encoding of anything but ASCII
    if ":" in name or not name.isascii():
        raise ValueError(f"{where}: '{name_key}' can only hold ASCII characters and no ':'")
    role = fixed_role or options.get("role")
    if not fixed_role and role not in (READER, WRITER):
        raise ValueError(f"{where}: 'role' must be '{READER}' or '{WRITER}'")
    return User(name, _hash_option(options, "password_hash", where), role)


def _parse_token(options: dict, where: str) -> UploadToken:
    _check_object(options, ("name", "token_hash"), where)
    return UploadToken(_text_option(options, "name", where), _hash_option(options, "token_hash", where))


def _check_object(options: dict, keys: Tuple[str, ...], where: str):
    if not isinstance(options, dict):
        raise ValueError(f"{where} must be an object with {', '.join(keys)}")
    _check_keys(options, keys, where)


def _text_option(options: dict, key: str, where: str) -> str:
    value = options.get(key)
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{where}: '{key}' must be a non-empty text")
    return value


def _hash_option(options: dict, key: str, where: str) -> str:
    try:
        return configured_hash(options.get(key))
    except ValueError as error:
        raise ValueError(f"{where}: '{key}' {error}") from None


def _check_keys(options: dict, allowed: tuple, where: str):
    unknown = [key for key in options if key not in allowed]
    if unknown:
        raise ValueError(f"{where} has unknown key(s) {', '.join(unknown)}, use {', '.join(allowed)}")
