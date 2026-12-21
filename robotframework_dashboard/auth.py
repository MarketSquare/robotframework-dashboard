"""Who may do what on the server: users, upload tokens and the server-wide admin, and checking their secrets.
Only standard library, so the command line can use it without the server packages."""

from base64 import urlsafe_b64decode, urlsafe_b64encode
from hmac import compare_digest
from hmac import digest as hmac_digest
from os import environ
from re import ASCII, fullmatch
from secrets import token_bytes
from threading import Semaphore
from typing import NamedTuple, Optional, Tuple, Union

READER, WRITER, ADMIN, TOKEN, ANONYMOUS = "reader", "writer", "admin", "token", "anonymous"

# about 50 ms and 16 MB per check, stored in the hash so they can change later
SCRYPT_N, SCRYPT_R, SCRYPT_P = 2**14, 8, 1
# the largest cost accepted from a configured hash, a typo there must not take the memory of the server
MAX_SCRYPT_MEMORY = 128 * 2**20
# every login attempt costs memory, so only a few are checked at the same time
_scrypt_slots = Semaphore(4)


class PlainSecret(NamedTuple):
    """The password of '--server host:port:user:password', which is given as plain text"""

    value: str


class User(NamedTuple):
    name: str
    secret: Union[str, PlainSecret]
    role: str = WRITER


class UploadToken(NamedTuple):
    name: str
    secret: str


class Access(NamedTuple):
    """The logins of one dashboard. Without any login everything is open."""

    users: Tuple[User, ...] = ()
    upload_tokens: Tuple[UploadToken, ...] = ()
    admin: Optional[User] = None
    protect_reads: bool = False

    @property
    def has_logins(self) -> bool:
        return bool(self.users or self.upload_tokens or self.admin)


class Login(NamedTuple):
    """Who a request comes from"""

    name: str
    role: str


ANONYMOUS_LOGIN = Login(ANONYMOUS, ANONYMOUS)


def hash_secret(secret: str) -> str:
    """Hash a password or upload token for a configuration file"""
    salt = token_bytes(16)
    key = _scrypt(secret, salt, SCRYPT_N, SCRYPT_R, SCRYPT_P)
    encoded = "$".join(urlsafe_b64encode(value).decode("ascii") for value in (salt, key))
    return f"scrypt${SCRYPT_N}${SCRYPT_R}${SCRYPT_P}${encoded}"


def configured_hash(value) -> str:
    """The hash of a configuration, which can be 'env:NAME' for one in an environment variable.
    Raise ValueError when it is not a hash of hash_secret; the message never holds the value itself."""
    if isinstance(value, str) and value.startswith("env:"):
        name = value[len("env:"):]
        if not environ.get(name):
            raise ValueError(f"refers to the environment variable '{name}', which is not set")
        value = environ[name].strip()
    try:
        _parse_hash(value)
    except (TypeError, ValueError):
        raise ValueError("must be a hash made with 'robotdashboard --hashpassword', or 'env:NAME'") from None
    return value


def _parse_hash(value: str):
    match = fullmatch(r"scrypt\$(\d{1,7})\$(\d{1,2})\$(\d{1,2})\$([\w-]+=*)\$([\w-]+=*)", value, ASCII)
    if not match:
        raise ValueError
    n, r, p = (int(number) for number in match.groups()[:3])
    if n < SCRYPT_N or n & (n - 1) or not r or not p or 128 * n * r > MAX_SCRYPT_MEMORY:
        raise ValueError
    salt, key = (urlsafe_b64decode(encoded) for encoded in match.groups()[3:])
    if len(salt) < 16 or len(key) != 32:
        raise ValueError
    return n, r, p, salt, key


def _scrypt(secret: str, salt: bytes, n: int, r: int, p: int) -> bytes:
    # imported here: some Python builds have no scrypt, and only a server with hashed logins needs it
    from hashlib import scrypt

    with _scrypt_slots:
        return scrypt(secret.encode("utf-8"), salt=salt, n=n, r=r, p=p, dklen=32, maxmem=256 * (n + p) * r)


class AccessPolicy:
    """Checks the credentials of requests to one dashboard"""

    def __init__(self, access: Access):
        self.access = access
        # Browsers and listeners send the credentials with every request, so a secret that was right once is
        # recognized by a keyed digest instead of the slow hash. Holds one entry per login at most.
        self._cache_key = token_bytes(32)
        self._verified = set()

    def user(self, name: str, password: str, roles: Tuple[str, ...]) -> Optional[Login]:
        """The login of a user with one of the roles; the admin can do everything"""
        known = next((user for user in (self.access.admin, *self.access.users) if user and user.name == name), None)
        if known is None:
            # as slow as a wrong password, so the time doesn't tell which names exist
            if any(user and isinstance(user.secret, str) for user in (self.access.admin, *self.access.users)):
                _scrypt(password, bytes(16), SCRYPT_N, SCRYPT_R, SCRYPT_P)
            return None
        if not self._matches(password, known.secret):
            return None
        return Login(name, known.role) if known.role in (ADMIN, *roles) else None

    def token(self, secret: str) -> Optional[Login]:
        for token in self.access.upload_tokens:
            if self._matches(secret, token.secret):
                return Login(token.name, TOKEN)
        return None

    def _matches(self, secret: str, stored: Union[str, PlainSecret]) -> bool:
        if isinstance(stored, PlainSecret):
            return compare_digest(secret.encode("utf-8"), stored.value.encode("utf-8"))
        cached = hmac_digest(self._cache_key, f"{stored}\0{secret}".encode("utf-8"), "sha256")
        if cached in self._verified:
            return True
        n, r, p, salt, key = _parse_hash(stored)
        if not compare_digest(_scrypt(secret, salt, n, r, p), key):
            return False
        self._verified.add(cached)
        return True
