from __future__ import annotations

import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import (
    SESSION_COOKIE_NAME,
    effective_session_expiry,
    ensure_utc,
    generate_session_token,
    get_current_session,
    hash_session_token,
    utcnow,
    verify_dummy_password,
    verify_password,
)
from app.db.session import get_db
from app.models.auth import SessionRecord, UserRecord, UserRoleEnum
from app.schemas.auth import (
    HandoverResponse,
    LoginRequest,
    LoginResponse,
    RolesResponse,
    SessionInfo,
)

router = APIRouter(prefix="/v1/auth", tags=["auth"])


def _to_session_info(session: SessionRecord, handle: str) -> SessionInfo:
    return SessionInfo(
        id=session.id,
        user_id=session.user_id,
        handle=handle,
        role=session.role,
        hospital_id=session.hospital_id,
        transfer_id=session.transfer_id,
        expires_at=effective_session_expiry(session),
        handover_completed_at=(
            ensure_utc(session.handover_completed_at)
            if session.handover_completed_at is not None
            else None
        ),
        created_at=ensure_utc(session.created_at),
    )


@router.post("/login", response_model=LoginResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),  # noqa: B008
) -> LoginResponse:
    handle = payload.handle.strip().lower()
    user = db.scalar(select(UserRecord).where(UserRecord.handle == handle))
    if user is None:
        verify_dummy_password(payload.password)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid credentials",
        )
    if not verify_password(payload.password, user.password_hash) or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid credentials",
        )

    now = utcnow()
    raw_token = generate_session_token()
    session_record = SessionRecord(
        id=f"ses_{secrets.token_hex(12)}",
        user_id=user.id,
        token_hash=hash_session_token(raw_token),
        role=user.role,
        hospital_id=user.hospital_id,
        transfer_id=payload.transfer_id,
        expires_at=now + timedelta(seconds=settings.session_ttl_seconds),
        created_at=now,
    )
    db.add(session_record)
    db.commit()
    db.refresh(session_record)

    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=raw_token,
        httponly=True,
        samesite="lax",
        secure=request.url.scheme == "https",
        max_age=settings.session_ttl_seconds,
    )
    return LoginResponse(
        access_token=raw_token,
        session=_to_session_info(session_record, user.handle),
    )


@router.post("/logout")
def logout(
    response: Response,
    session: SessionRecord = Depends(get_current_session),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> dict[str, str]:
    session.revoked_at = utcnow()
    db.commit()
    response.delete_cookie(key=SESSION_COOKIE_NAME)
    return {"status": "logged_out"}


@router.get("/me", response_model=SessionInfo)
def me(
    session: SessionRecord = Depends(get_current_session),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> SessionInfo:
    user = db.get(UserRecord, session.user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session",
        )
    return _to_session_info(session, user.handle)


@router.post("/sessions/{session_id}/handover", response_model=HandoverResponse)
def complete_handover(
    session_id: str,
    actor: SessionRecord = Depends(get_current_session),  # noqa: B008
    db: Session = Depends(get_db),  # noqa: B008
) -> HandoverResponse:
    target = db.get(SessionRecord, session_id)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found")

    is_owner = actor.id == target.id
    is_admin = actor.role == UserRoleEnum.COMMAND_ADMIN
    is_scoped_er = (
        actor.role == UserRoleEnum.HOSPITAL_ER_STAFF
        and actor.hospital_id is not None
        and actor.hospital_id == target.hospital_id
    )
    if not (is_owner or is_admin or is_scoped_er):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Insufficient role permissions",
        )

    now = utcnow()
    handover_at = (
        ensure_utc(target.handover_completed_at)
        if target.handover_completed_at is not None
        else now
    )
    handover_cap = handover_at + timedelta(seconds=settings.post_handover_ttl_seconds)
    target.handover_completed_at = handover_at
    target.expires_at = min(ensure_utc(target.expires_at), handover_cap)
    db.commit()
    db.refresh(target)

    return HandoverResponse(
        session_id=target.id,
        handover_completed_at=ensure_utc(target.handover_completed_at or handover_at),
        expires_at=effective_session_expiry(target),
    )


@router.get("/roles", response_model=RolesResponse)
def list_roles(
    session: SessionRecord = Depends(get_current_session),  # noqa: B008
) -> RolesResponse:
    return RolesResponse(roles=list(UserRoleEnum), current_role=session.role)
