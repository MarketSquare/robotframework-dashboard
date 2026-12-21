"""The teams file of --teams: which teams one server hosts, each with its own database, dashboard and logs"""

from json import loads
from pathlib import Path
from re import fullmatch
from typing import List, NamedTuple

TEAM_PLACEHOLDER = "{team}"
TEAM_KEYS = ("title",)
EXAMPLE = '{"teams": {"team-a": {"title": "Team A"}, "team-b": {}}}'


class Team(NamedTuple):
    name: str
    title: str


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


def load_teams(path: str) -> List[Team]:
    """Read and validate the teams file, raise ValueError with what is wrong with it"""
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
    _check_keys(config, ("teams",), "the file")
    return [_parse_team(name, options) for name, options in config["teams"].items()]


def _parse_team(name: str, options: dict) -> Team:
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
    return Team(name=name, title=title.strip())


def _check_keys(options: dict, allowed: tuple, where: str):
    unknown = [key for key in options if key not in allowed]
    if unknown:
        raise ValueError(f"{where} has unknown key(s) {', '.join(unknown)}, use {', '.join(allowed)}")
