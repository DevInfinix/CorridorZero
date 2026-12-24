from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from fastapi.responses import JSONResponse
from pydantic import Field
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.enums import ActorRoleEnum
from app.schemas.geo import StrictModel
from app.schemas.lock import (
    ActorRole,
    BedClass,
    BedLock,
    BedLockConflictFallback,
    BedLockEvent,
    BedLockRequest,
)
from app.schemas.readiness import TtdcBreakdown
from app.services.locks import (
    BedLockConflictError,
    InvalidLockTransitionError,
    LockNotFoundError,
    LockValidationError,
    claim_bed_lock,
    confirm_bed_lock,
    expire_stale_locks,
    get_transfer_lock_state,
    redirect_bed_lock,
    release_bed_lock,
)

router = APIRouter(prefix="/v1", tags=["locks"])


class ConfirmBedLockRequest(StrictModel):
    bed_id: str | None = Field(default=None, min_length=1)
    actor_role: ActorRole = "ER_DOCTOR"
    actor_id: str | None = Field(default=None, min_length=1, max_length=128)
    reason: str = Field(
        default="Receiving ER confirmed bed readiness", min_length=1, max_length=240
    )


class ReleaseBedLockRequest(StrictModel):
    bed_id: str | None = Field(default=None, min_length=1)
    actor_role: ActorRole = "PARAMEDIC"
    actor_id: str | None = Field(default=None, min_length=1, max_length=128)
    reason: str = Field(default="Crew override or transfer cancelled", min_length=1, max_length=240)


class RedirectBedLockRequest(StrictModel):
    target_hospital_id: str | None = Field(default=None, min_length=1)
    bed_class: BedClass | None = None
    actor_role: ActorRole = "PARAMEDIC"
    actor_id: str | None = Field(default=None, min_length=1, max_length=128)
    reason: str = Field(default="Redirected to alternate facility", min_length=1, max_length=240)


class RedirectBedLockResponse(StrictModel):
    released_bed: BedLock | None = None
    locked_bed: BedLock
    previous_hospital_id: str | None = None
    fallback_ttdc: TtdcBreakdown | None = None


class ExpireLocksResponse(StrictModel):
    expired_count: int = Field(ge=0)
    released_bed_ids: list[str]
    checked_at: datetime


class TransferLockStateResponse(StrictModel):
    transfer_id: str = Field(min_length=1)
    lock: BedLock | None = None
    expired_on_read: bool = False
    events: list[BedLockEvent]


def _parse_actor_role(raw_role: str | None, default: ActorRoleEnum) -> ActorRoleEnum:
    if raw_role is None:
        return default
    try:
        return ActorRoleEnum(raw_role)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Invalid X-Actor-Role header: {raw_role}",
        ) from exc


def _conflict_response(exc: BedLockConflictError) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_409_CONFLICT,
        content=exc.fallback.model_dump(mode="json"),
    )


@router.post(
    "/transfers/{transfer_id}/lock",
    response_model=BedLock,
    responses={409: {"model": BedLockConflictFallback}},
)
def post_claim_lock(
    transfer_id: str,
    payload: BedLockRequest,
    x_actor_role: str | None = Header(default=None),
    x_actor_id: str | None = Header(default=None),
    db: Session = Depends(get_db),  # noqa: B008
) -> BedLock | JSONResponse:
    if payload.transfer_id != transfer_id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="payload.transfer_id must match path transfer_id",
        )
    actor_role = _parse_actor_role(x_actor_role, ActorRoleEnum.PARAMEDIC)
    try:
        return claim_bed_lock(db, payload, actor_role=actor_role, actor_id=x_actor_id)
    except BedLockConflictError as exc:
        return _conflict_response(exc)
    except LockNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except InvalidLockTransitionError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post("/transfers/{transfer_id}/lock/confirm", response_model=BedLock)
def post_confirm_lock(
    transfer_id: str,
    payload: ConfirmBedLockRequest | None = None,
    db: Session = Depends(get_db),  # noqa: B008
) -> BedLock:
    body = payload or ConfirmBedLockRequest()
    try:
        return confirm_bed_lock(
            db,
            transfer_id,
            bed_id=body.bed_id,
            actor_role=ActorRoleEnum(body.actor_role),
            actor_id=body.actor_id,
            reason=body.reason,
        )
    except LockNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except InvalidLockTransitionError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post("/transfers/{transfer_id}/lock/release", response_model=BedLock)
def post_release_lock(
    transfer_id: str,
    payload: ReleaseBedLockRequest | None = None,
    db: Session = Depends(get_db),  # noqa: B008
) -> BedLock:
    body = payload or ReleaseBedLockRequest()
    try:
        return release_bed_lock(
            db,
            transfer_id,
            bed_id=body.bed_id,
            actor_role=ActorRoleEnum(body.actor_role),
            actor_id=body.actor_id,
            reason=body.reason,
        )
    except LockNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except InvalidLockTransitionError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post(
    "/transfers/{transfer_id}/redirect",
    response_model=RedirectBedLockResponse,
    responses={409: {"model": BedLockConflictFallback}},
)
def post_redirect_lock(
    transfer_id: str,
    payload: RedirectBedLockRequest | None = None,
    db: Session = Depends(get_db),  # noqa: B008
) -> RedirectBedLockResponse | JSONResponse:
    body = payload or RedirectBedLockRequest()
    try:
        released_bed, locked_bed, previous_hospital_id, fallback_ttdc = redirect_bed_lock(
            db,
            transfer_id,
            target_hospital_id=body.target_hospital_id,
            bed_class=body.bed_class,
            actor_role=ActorRoleEnum(body.actor_role),
            actor_id=body.actor_id,
            reason=body.reason,
        )
        return RedirectBedLockResponse(
            released_bed=released_bed,
            locked_bed=locked_bed,
            previous_hospital_id=previous_hospital_id,
            fallback_ttdc=fallback_ttdc,
        )
    except BedLockConflictError as exc:
        return _conflict_response(exc)
    except LockNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except LockValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc
    except InvalidLockTransitionError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post("/locks/expire", response_model=ExpireLocksResponse)
def post_expire_locks(
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),  # noqa: B008
) -> ExpireLocksResponse:
    released_bed_ids, checked_at = expire_stale_locks(db, limit=limit)
    return ExpireLocksResponse(
        expired_count=len(released_bed_ids),
        released_bed_ids=released_bed_ids,
        checked_at=checked_at,
    )


@router.get("/transfers/{transfer_id}/lock", response_model=TransferLockStateResponse)
def get_transfer_lock(
    transfer_id: str,
    db: Session = Depends(get_db),  # noqa: B008
) -> TransferLockStateResponse:
    try:
        lock, events, expired_on_read = get_transfer_lock_state(db, transfer_id)
    except LockNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return TransferLockStateResponse(
        transfer_id=transfer_id,
        lock=lock,
        expired_on_read=expired_on_read,
        events=events,
    )
