from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
from collections.abc import Callable
from datetime import UTC, datetime, timedelta

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import get_db
from app.models.auth import SessionRecord, UserRecord, UserRoleEnum

SESSION_COOKIE_NAME = "cz_session"

_SCRYPT_N = 16384
_SCRYPT_R = 8
_SCRYPT_P = 1
_SCRYPT_DKLEN = 32
_SALT_BYTES = 16


def utcnow() -> datetime:
    return datetime.now(UTC)


def ensure_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def constant_time_equals(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode("utf-8"), b.encode("utf-8"))


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(_SALT_BYTES)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=_SCRYPT_N,
        r=_SCRYPT_R,
        p=_SCRYPT_P,
        dklen=_SCRYPT_DKLEN,
    )
    salt_b64 = base64.b64encode(salt).decode("ascii")
    hash_b64 = base64.b64encode(derived).decode("ascii")
    return f"scrypt${_SCRYPT_N}${_SCRYPT_R}${_SCRYPT_P}${salt_b64}${hash_b64}"


def verify_password(password: str, stored_hash: str) -> bool:
    parts = stored_hash.split("$")
    if len(parts) != 6 or parts[0] != "scrypt":
        return False
    try:
        n_val, r_val, p_val = int(parts[1]), int(parts[2]), int(parts[3])
        salt = base64.b64decode(parts[4].encode("ascii"), validate=True)
        expected = base64.b64decode(parts[5].encode("ascii"), validate=True)
    except (ValueError, UnicodeEncodeError):
        return False
    if n_val <= 1 or r_val <= 0 or p_val <= 0 or not salt or not expected:
        return False
    try:
        actual = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt,
            n=n_val,
            r=r_val,
            p=p_val,
            dklen=len(expected),
        )
    except ValueError:
        return False
    return hmac.compare_digest(actual, expected)


# Precomputed once per process so unknown-user login attempts pay comparable scrypt cost.
_DUMMY_PASSWORD_HASH = hash_password(secrets.token_urlsafe(24))


def verify_dummy_password(password: str) -> None:
    verify_password(password, _DUMMY_PASSWORD_HASH)


def generate_session_token() -> str:
    return secrets.token_urlsafe(32)


def hash_session_token(raw_token: str, secret: str | None = None) -> str:
    key = (settings.session_secret or settings.auth_secret) if secret is None else secret
    token_bytes = raw_token.encode("utf-8")
    if key:
        return hmac.new(key.encode("utf-8"), token_bytes, hashlib.sha256).hexdigest()
    return hashlib.sha256(token_bytes).hexdigest()


def hash_email(email: str) -> str:
    return hash_session_token(email.strip().lower(), secret=settings.auth_secret)


def effective_session_expiry(session: SessionRecord) -> datetime:
    expires_at = ensure_utc(session.expires_at)
    if session.handover_completed_at is None:
        return expires_at
    handover_cap = ensure_utc(session.handover_completed_at) + timedelta(
        seconds=settings.post_handover_ttl_seconds
    )
    return min(expires_at, handover_cap)


def is_session_active(session: SessionRecord, now: datetime | None = None) -> bool:
    if session.revoked_at is not None:
        return False
    current = utcnow() if now is None else ensure_utc(now)
    return current < effective_session_expiry(session)


def extract_session_token(request: Request) -> str | None:
    auth_header = request.headers.get("authorization")
    if auth_header:
        scheme, _, value = auth_header.partition(" ")
        if scheme.lower() == "bearer" and value.strip():
            return value.strip()
    cookie_token = request.cookies.get(SESSION_COOKIE_NAME)
    if cookie_token and cookie_token.strip():
        return cookie_token.strip()
    return None


def get_current_session(
    request: Request,
    db: Session = Depends(get_db),  # noqa: B008
) -> SessionRecord:
    raw_token = extract_session_token(request)
    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )
    token_hash = hash_session_token(raw_token)
    session = db.scalar(select(SessionRecord).where(SessionRecord.token_hash == token_hash))
    if session is None or not constant_time_equals(session.token_hash, token_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session",
        )
    if not is_session_active(session):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session",
        )
    user = db.get(UserRecord, session.user_id)
    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session",
        )
    return session


def require_roles(*allowed_roles: UserRoleEnum) -> Callable[[SessionRecord], SessionRecord]:
    allowed = frozenset(allowed_roles)

    def _dependency(
        session: SessionRecord = Depends(get_current_session),  # noqa: B008
    ) -> SessionRecord:
        if session.role not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient role permissions",
            )
        return session

    return _dependency
