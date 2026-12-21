from os import name as os_name
from pathlib import Path
from zlib import MAX_WBITS, decompressobj

# a ':' on Windows makes 'C:name' drive-relative, so it is only a separator there
_FORBIDDEN_CHARACTERS = "/\\\x00" + (":" if os_name == "nt" else "")

# what a Robot Framework log can embed or link to: screenshots, videos and the report
_LOG_RESOURCE_SUFFIXES = {
    ".png", ".jpg", ".jpeg", ".gif", ".bmp", ".webp", ".svg", ".ico",
    ".mp4", ".webm", ".ogg", ".html", ".htm",
}


def safe_file_name(name: str) -> str:
    """Return name if it is a plain file name, raise ValueError for anything that could leave the target folder"""
    if not name:
        raise ValueError("no file name was provided")
    if name in (".", "..") or any(character in name for character in _FORBIDDEN_CHARACTERS):
        raise ValueError(f"'{name}' is not a plain file name, folders are not allowed")
    return name


def is_within(path: Path, folder: Path) -> bool:
    """Check whether the resolved path is inside the resolved folder"""
    try:
        path.resolve().relative_to(folder.resolve())
        return True
    except (ValueError, OSError):
        return False


def is_log_resource(path: Path) -> bool:
    """Only file types a log can embed are served next to it, so a data file or secret in that folder is not"""
    return path.suffix.lower() in _LOG_RESOURCE_SUFFIXES


def log_path_from_run_path(run_path: str) -> Path:
    """Mirror transform_file_path in js/common.js: the log of output-XYZ.xml is log-XYZ.html in the same folder"""
    path = Path(run_path)
    return path.with_name(log_name_from_output_name(path.name))


def log_name_from_output_name(name: str) -> str:
    """output-XYZ.xml -> log-XYZ.html, a name that already is a log stays the same"""
    name = name.replace("output", "log")
    if name.lower().endswith(".xml"):
        name = name[:-4] + ".html"
    return name


# a gzip upload is decompressed in memory; without a cap a small upload can expand to many gigabytes
MAX_DECOMPRESSED_UPLOAD_BYTES = 1024 ** 3


def decompress_upload(data: bytes, limit: int = MAX_DECOMPRESSED_UPLOAD_BYTES) -> bytes:
    """gzip.decompress with a size limit, raises ValueError when the content is larger than limit"""
    output = bytearray()
    # a gzip file can hold several members back to back, gzip.decompress reads them all as well
    while data:
        member = decompressobj(16 + MAX_WBITS)
        output += member.decompress(data, limit - len(output) + 1)
        if len(output) > limit:
            raise ValueError(f"the decompressed upload is larger than {limit} bytes")
        if not member.eof:
            raise ValueError("the gzip upload is incomplete")
        data = member.unused_data
    return bytes(output)


def is_error_message(console: str) -> bool:
    """update_output_path reports a failure as a console line that starts with ERROR"""
    return console.lstrip().startswith("ERROR")


def normalize_basepath(basepath: str) -> str:
    """Return the --basepath as '/a/b' (leading slash, no trailing slash), or '' for the root of the host.
    Raise ValueError for a value that can't be a plain url path prefix."""
    given = (basepath or "").strip()
    segments = given.strip("/").split("/")
    if segments == [""]:
        return ""
    for segment in segments:
        if segment in ("", ".", ".."):
            raise ValueError(f"'{given}' has an empty, '.' or '..' part, use a plain path like '/dashboards'")
        if any(character in segment for character in "?#%\\ \t") or not segment.isprintable():
            raise ValueError(f"'{given}' contains a character a url path prefix can't hold, use a plain path like '/dashboards'")
    return "/" + "/".join(segments)
