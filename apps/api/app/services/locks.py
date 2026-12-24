from __future__ import annotations

import math
import re
import struct
from datetime import UTC, datetime, timedelta
from typing import cast
from uuid import uuid4

from sqlalchemy import ColumnElement, Select, and_, or_, select, update
from sqlalchemy.engine import CursorResult
from sqlalchemy.orm import Session

from app.models.city_pack import HospitalRecord
from app.models.enums import (
    ActorRoleEnum,
    BedClassEnum,
    BedLockStateEnum,
    TransferStatusEnum,
)
from app.models.operations import (
    AuditLogRecord,
    BedLockEventRecord,
    IcuBedRecord,
    TransferRecord,
)
from app.schemas.lock import (
    BedClass,
    BedLock,
    BedLockConflictFallback,
    BedLockEvent,
    BedLockRequest,
    is_valid_bed_lock_transition,
)
from app.schemas.readiness import TtdcBreakdown

LOCK_TTL = timedelta(minutes=15)
# Order-correction delta for events recorded in the same transaction instant so
# the intra-release FSM chain sorts deterministically (created_at THEN id, ids
# are random uuids).
_EVENT_SEQ_DELTA = timedelta(microseconds=1)
_FALLBACK_SPEED_KMH = 30.0
_FALLBACK_BAY_PREP_SECONDS = 180
_FALLBACK_MIN_TRAVEL_SECONDS = 60
_FALLBACK_MIN_UNCERTAINTY_SECONDS = 120
_FALLBACK_UNCERTAINTY_RATIO = 0.25
_EARTH_RADIUS_KM = 6371.0088
_MAX_CLAIM_RETRIES = 3
_POINT_WKT_RE = re.compile(
    r"POINT\s*\(\s*([-+]?\d+(?:\.\d+)?)\s+([-+]?\d+(?:\.\d+)?)\s*\)",
    re.IGNORECASE,
)


class LockServiceError(Exception):
    """Base error for bed soft-lock FSM operations."""


class LockNotFoundError(LockServiceError):
    """Transfer, hospital, or active bed lock does not exist."""


class InvalidLockTransitionError(LockServiceError):
    """Requested operation violates the bed soft-lock FSM."""


class LockValidationError(LockServiceError):
    """Request input is inconsistent with current transfer context."""


class BedLockConflictError(LockServiceError):
    """Last matching ICU bed was claimed concurrently; carries Rank #2 fallback."""

    def __init__(self, fallback: BedLockConflictFallback, message: str | None = None) -> None:
        self.fallback = fallback
        super().__init__(message or f"No available bed at {fallback.requested_hospital_id}")


def _utcnow(now: datetime | None = None) -> datetime:
    if now is None:
        return datetime.now(UTC)
    return now.replace(tzinfo=UTC) if now.tzinfo is None else now.astimezone(UTC)


def _as_utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def _new_id(prefix: str) -> str:
    return f"{prefix}_{uuid4().hex[:20]}"


def _claimable_predicate(now: datetime) -> ColumnElement[bool]:
    return or_(
        IcuBedRecord.state == BedLockStateEnum.AVAILABLE,
        IcuBedRecord.state == BedLockStateEnum.EXPIRED,
        and_(
            IcuBedRecord.state == BedLockStateEnum.SOFT_LOCKED,
            IcuBedRecord.lock_expires_at.is_not(None),
            IcuBedRecord.lock_expires_at <= now,
        ),
    )


def _is_expired_lock(bed: IcuBedRecord, now: datetime) -> bool:
    expires_at = _as_utc(bed.lock_expires_at)
    return (
        bed.state == BedLockStateEnum.SOFT_LOCKED and expires_at is not None and expires_at <= now
    )


def _extract_lon_lat(geom: object) -> tuple[float, float] | None:
    data: object = getattr(geom, "data", geom)
    if isinstance(data, memoryview):
        data = data.tobytes()
    elif isinstance(data, bytearray):
        data = bytes(data)

    if isinstance(data, str):
        match = _POINT_WKT_RE.search(data)
        if match:
            return float(match.group(1)), float(match.group(2))
        stripped = data.strip()
        if len(stripped) >= 42 and all(ch in "0123456789abcdefABCDEF" for ch in stripped):
            try:
                data = bytes.fromhex(stripped)
            except ValueError:
                return None
        else:
            return None

    if not isinstance(data, bytes) or len(data) < 21:
        return None
    endian = "<" if data[0] == 1 else ">" if data[0] == 0 else None
    if endian is None:
        return None
    geom_type = struct.unpack_from(f"{endian}I", data, 1)[0]
    if (geom_type & 0xFF) != 1:
        return None
    offset = 9 if (geom_type & 0x20000000) else 5
    if len(data) < offset + 16:
        return None
    lon, lat = struct.unpack_from(f"{endian}dd", data, offset)
    return float(lon), float(lat)


def _haversine_km(origin: tuple[float, float], dest: tuple[float, float]) -> float:
    lon1, lat1 = math.radians(origin[0]), math.radians(origin[1])
    lon2, lat2 = math.radians(dest[0]), math.radians(dest[1])
    dlat = lat2 - lat1
    dlon = lon2 - lon1
    a = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 2 * _EARTH_RADIUS_KM * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))


def _estimate_fallback_ttdc(
    origin: tuple[float, float] | None,
    dest: tuple[float, float] | None,
) -> TtdcBreakdown | None:
    if origin is None or dest is None:
        return None
    distance_km = _haversine_km(origin, dest)
    t_travel = max(_FALLBACK_MIN_TRAVEL_SECONDS, round((distance_km / _FALLBACK_SPEED_KMH) * 3600))
    t_flood = 0
    t_bay_prep = _FALLBACK_BAY_PREP_SECONDS
    t_uncertainty = max(
        _FALLBACK_MIN_UNCERTAINTY_SECONDS, round(t_travel * _FALLBACK_UNCERTAINTY_RATIO)
    )
    return TtdcBreakdown(
        t_travel_seconds=t_travel,
        t_flood_penalty_seconds=t_flood,
        t_bay_prep_seconds=t_bay_prep,
        t_uncertainty_buffer_seconds=t_uncertainty,
        ttdc_total_seconds=t_travel + t_flood + t_bay_prep + t_uncertainty,
    )


def _to_bed_lock(bed: IcuBedRecord) -> BedLock:
    return BedLock(
        bed_id=bed.id,
        hospital_id=bed.hospital_id,
        bed_class=bed.bed_class.value,
        state=bed.state.value,
        locked_by_transfer_id=bed.locked_by_transfer_id,
        lock_expires_at=_as_utc(bed.lock_expires_at),
        version=bed.version,
    )


def _to_bed_lock_event(record: BedLockEventRecord) -> BedLockEvent:
    return BedLockEvent(
        event_id=record.id,
        bed_id=record.bed_id,
        transfer_id=record.transfer_id,
        from_state=record.from_state.value,
        to_state=record.to_state.value,
        actor_role=record.actor_role.value,
        reason=record.reason,
        created_at=_utcnow(record.created_at),
    )


def _record_event(
    session: Session,
    *,
    bed_id: str,
    transfer_id: str,
    from_state: BedLockStateEnum,
    to_state: BedLockStateEnum,
    actor_role: ActorRoleEnum,
    reason: str,
    created_at: datetime,
) -> BedLockEventRecord:
    if not is_valid_bed_lock_transition(from_state.value, to_state.value):
        raise InvalidLockTransitionError(
            f"Invalid bed lock transition: {from_state.value} -> {to_state.value}"
        )
    event = BedLockEventRecord(
        id=_new_id("ble"),
        bed_id=bed_id,
        transfer_id=transfer_id,
        from_state=from_state,
        to_state=to_state,
        actor_role=actor_role,
        reason=reason[:240],
        created_at=created_at,
    )
    session.add(event)
    return event


def _record_audit(
    session: Session,
    *,
    actor_role: ActorRoleEnum,
    actor_id: str | None,
    action: str,
    resource_type: str,
    resource_id: str,
    meta: dict[str, object],
    created_at: datetime,
) -> None:
    session.add(
        AuditLogRecord(
            id=_new_id("aud"),
            actor_id=actor_id,
            actor_role=actor_role,
            action=action,
            resource_type=resource_type,
            resource_id=resource_id,
            meta=meta,
            created_at=created_at,
        )
    )


def _expire_previous_transfer(
    session: Session,
    transfer_id: str | None,
    hospital_id: str,
    now: datetime,
) -> None:
    if not transfer_id:
        return
    prev_transfer = session.get(TransferRecord, transfer_id)
    if (
        prev_transfer is not None
        and prev_transfer.status == TransferStatusEnum.SOFT_LOCKED
        and prev_transfer.selected_hospital_id == hospital_id
    ):
        prev_transfer.status = TransferStatusEnum.EXPIRED
        prev_transfer.updated_at = now


def _build_acquire_stmt(
    hospital_id: str,
    bed_class: BedClassEnum,
    now: datetime,
    exclude_bed_id: str | None = None,
) -> Select[IcuBedRecord]:
    stmt = (
        select(IcuBedRecord)
        .where(
            IcuBedRecord.hospital_id == hospital_id,
            IcuBedRecord.bed_class == bed_class,
            _claimable_predicate(now),
        )
        .order_by(IcuBedRecord.id)
        .limit(1)
        .with_for_update(skip_locked=True)
    )
    if exclude_bed_id is not None:
        stmt = stmt.where(IcuBedRecord.id != exclude_bed_id)
    return stmt


def _build_expire_stmt(now: datetime, limit: int) -> Select[IcuBedRecord]:
    return (
        select(IcuBedRecord)
        .where(
            or_(
                IcuBedRecord.state == BedLockStateEnum.EXPIRED,
                and_(
                    IcuBedRecord.state == BedLockStateEnum.SOFT_LOCKED,
                    IcuBedRecord.lock_expires_at.is_not(None),
                    IcuBedRecord.lock_expires_at <= now,
                ),
            )
        )
        .order_by(IcuBedRecord.lock_expires_at, IcuBedRecord.id)
        .limit(limit)
        .with_for_update(skip_locked=True)
    )


def _rank_fallback_candidates(
    session: Session,
    transfer: TransferRecord,
    bed_class: BedClassEnum,
    excluded_hospital_ids: set[str],
    now: datetime,
) -> list[tuple[str, TtdcBreakdown | None]]:
    stmt = (
        select(HospitalRecord.id, HospitalRecord.location)
        .join(IcuBedRecord, IcuBedRecord.hospital_id == HospitalRecord.id)
        .where(
            HospitalRecord.city_pack_id == transfer.city_pack_id,
            IcuBedRecord.bed_class == bed_class,
            _claimable_predicate(now),
        )
        .distinct()
    )
    if excluded_hospital_ids:
        stmt = stmt.where(HospitalRecord.id.notin_(excluded_hospital_ids))

    rows = session.execute(stmt).all()
    origin = _extract_lon_lat(transfer.origin)
    ranked: list[tuple[int, str, TtdcBreakdown | None]] = []
    for hospital_id, location in rows:
        ttdc = _estimate_fallback_ttdc(origin, _extract_lon_lat(location))
        sort_key = ttdc.ttdc_total_seconds if ttdc is not None else 10**9
        ranked.append((sort_key, hospital_id, ttdc))
    ranked.sort(key=lambda item: (item[0], item[1]))
    return [(hospital_id, ttdc) for _, hospital_id, ttdc in ranked]


def _transition_claimed_bed(
    session: Session,
    *,
    bed: IcuBedRecord,
    transfer: TransferRecord,
    actor_role: ActorRoleEnum,
    actor_id: str | None,
    action: str,
    reason: str,
    now: datetime,
    idempotency_key: str | None = None,
    ttdc: TtdcBreakdown | None = None,
) -> BedLock | None:
    """Atomically transition a selected bed to SOFT_LOCKED. Returns None if lost a race."""
    from_state = bed.state
    prev_transfer_id = bed.locked_by_transfer_id
    expected_version = bed.version
    expires_at = now + LOCK_TTL

    result = cast(
        CursorResult[object],
        session.execute(
            update(IcuBedRecord)
            .where(
                IcuBedRecord.id == bed.id,
                IcuBedRecord.version == expected_version,
                _claimable_predicate(now),
            )
            .values(
                state=BedLockStateEnum.SOFT_LOCKED,
                locked_by_transfer_id=transfer.id,
                lock_expires_at=expires_at,
                version=expected_version + 1,
                updated_at=now,
            ),
            execution_options={"synchronize_session": False},
        ),
    )
    if result.rowcount != 1:
        return None

    bed_id = bed.id
    hospital_id = bed.hospital_id
    bed_class_val: BedClass = bed.bed_class.value
    session.expire(bed)

    if from_state == BedLockStateEnum.SOFT_LOCKED:
        if prev_transfer_id is not None:
            _record_event(
                session,
                bed_id=bed_id,
                transfer_id=prev_transfer_id,
                from_state=BedLockStateEnum.SOFT_LOCKED,
                to_state=BedLockStateEnum.EXPIRED,
                actor_role=ActorRoleEnum.SYSTEM,
                reason="TTL elapsed prior to reclaim",
                created_at=now,
            )
            if prev_transfer_id != transfer.id:
                _expire_previous_transfer(session, prev_transfer_id, hospital_id, now)
        _record_event(
            session,
            bed_id=bed_id,
            transfer_id=transfer.id,
            from_state=BedLockStateEnum.EXPIRED,
            to_state=BedLockStateEnum.SOFT_LOCKED,
            actor_role=actor_role,
            reason=reason,
            created_at=now,
        )
    else:
        _record_event(
            session,
            bed_id=bed_id,
            transfer_id=transfer.id,
            from_state=from_state,
            to_state=BedLockStateEnum.SOFT_LOCKED,
            actor_role=actor_role,
            reason=reason,
            created_at=now,
        )

    transfer.selected_hospital_id = hospital_id
    transfer.status = TransferStatusEnum.SOFT_LOCKED
    transfer.updated_at = now
    if idempotency_key is not None and transfer.idempotency_key is None:
        transfer.idempotency_key = idempotency_key
    if ttdc is not None:
        transfer.ttdc_total_seconds = ttdc.ttdc_total_seconds
        transfer.ttdc_breakdown = ttdc.model_dump(mode="json")

    _record_audit(
        session,
        actor_role=actor_role,
        actor_id=actor_id,
        action=action,
        resource_type="icu_bed",
        resource_id=bed_id,
        meta={
            "transfer_id": transfer.id,
            "hospital_id": hospital_id,
            "bed_class": bed_class_val,
            "from_state": from_state.value,
            "to_state": BedLockStateEnum.SOFT_LOCKED.value,
            "lock_expires_at": expires_at.isoformat(),
            "version": expected_version + 1,
        },
        created_at=now,
    )
    return BedLock(
        bed_id=bed_id,
        hospital_id=hospital_id,
        bed_class=bed_class_val,
        state="SOFT_LOCKED",
        locked_by_transfer_id=transfer.id,
        lock_expires_at=expires_at,
        version=expected_version + 1,
    )


def _release_bed_in_tx(
    session: Session,
    *,
    bed: IcuBedRecord,
    transfer_id: str,
    actor_role: ActorRoleEnum,
    actor_id: str | None,
    action: str,
    reason: str,
    now: datetime,
) -> BedLock:
    from_state = bed.state
    next_version = bed.version + 1
    expired = _is_expired_lock(bed, now)
    intermediate_state = BedLockStateEnum.EXPIRED if expired else BedLockStateEnum.RELEASED

    _record_event(
        session,
        bed_id=bed.id,
        transfer_id=transfer_id,
        from_state=from_state,
        to_state=intermediate_state,
        actor_role=ActorRoleEnum.SYSTEM if expired else actor_role,
        reason="TTL elapsed" if expired else reason,
        created_at=now,
    )
    _record_event(
        session,
        bed_id=bed.id,
        transfer_id=transfer_id,
        from_state=intermediate_state,
        to_state=BedLockStateEnum.AVAILABLE,
        actor_role=ActorRoleEnum.SYSTEM if expired else actor_role,
        reason="Returned to available inventory",
        created_at=now + _EVENT_SEQ_DELTA,
    )

    bed.state = BedLockStateEnum.AVAILABLE
    bed.locked_by_transfer_id = None
    bed.lock_expires_at = None
    bed.version = next_version
    bed.updated_at = now

    _record_audit(
        session,
        actor_role=actor_role,
        actor_id=actor_id,
        action=action,
        resource_type="icu_bed",
        resource_id=bed.id,
        meta={
            "transfer_id": transfer_id,
            "hospital_id": bed.hospital_id,
            "from_state": from_state.value,
            "intermediate_state": intermediate_state.value,
            "to_state": BedLockStateEnum.AVAILABLE.value,
            "version": next_version,
        },
        created_at=now,
    )
    return _to_bed_lock(bed)


def _find_active_bed_for_transfer(
    session: Session,
    transfer_id: str,
    bed_id: str | None = None,
) -> IcuBedRecord | None:
    stmt = (
        select(IcuBedRecord)
        .where(
            IcuBedRecord.locked_by_transfer_id == transfer_id,
            IcuBedRecord.state.in_((BedLockStateEnum.SOFT_LOCKED, BedLockStateEnum.CONFIRMED)),
        )
        .order_by(IcuBedRecord.updated_at.desc(), IcuBedRecord.id)
        .limit(1)
        .with_for_update()
    )
    if bed_id is not None:
        stmt = stmt.where(IcuBedRecord.id == bed_id)
    return session.execute(stmt).scalar_one_or_none()


def _try_claim_hospital(
    session: Session,
    *,
    transfer: TransferRecord,
    hospital_id: str,
    bed_class: BedClassEnum,
    actor_role: ActorRoleEnum,
    actor_id: str | None,
    action: str,
    reason: str,
    now: datetime,
    idempotency_key: str | None = None,
    ttdc: TtdcBreakdown | None = None,
    exclude_bed_id: str | None = None,
) -> BedLock | None:
    for _ in range(_MAX_CLAIM_RETRIES):
        bed = session.execute(
            _build_acquire_stmt(hospital_id, bed_class, now, exclude_bed_id=exclude_bed_id)
        ).scalar_one_or_none()
        if bed is None:
            return None
        claimed = _transition_claimed_bed(
            session,
            bed=bed,
            transfer=transfer,
            actor_role=actor_role,
            actor_id=actor_id,
            action=action,
            reason=reason,
            now=now,
            idempotency_key=idempotency_key,
            ttdc=ttdc,
        )
        if claimed is not None:
            return claimed
        session.rollback()
        refreshed_transfer = session.get(TransferRecord, transfer.id)
        if refreshed_transfer is None:
            raise LockNotFoundError(f"Transfer {transfer.id} not found")
        transfer = refreshed_transfer
    return None


def claim_bed_lock(
    session: Session,
    request: BedLockRequest,
    *,
    actor_role: ActorRoleEnum = ActorRoleEnum.PARAMEDIC,
    actor_id: str | None = None,
    now: datetime | None = None,
) -> BedLock:
    ts = _utcnow(now)
    bed_class = BedClassEnum(request.bed_class)

    transfer = session.get(TransferRecord, request.transfer_id)
    if transfer is None:
        raise LockNotFoundError(f"Transfer {request.transfer_id} not found")
    if session.get(HospitalRecord, request.hospital_id) is None:
        raise LockNotFoundError(f"Hospital {request.hospital_id} not found")

    existing = _find_active_bed_for_transfer(session, request.transfer_id)
    if existing is not None:
        if _is_expired_lock(existing, ts):
            _release_bed_in_tx(
                session,
                bed=existing,
                transfer_id=request.transfer_id,
                actor_role=ActorRoleEnum.SYSTEM,
                actor_id=None,
                action="bed_lock.expire",
                reason="TTL elapsed prior to reclaim",
                now=ts,
            )
            session.commit()
        elif (
            existing.hospital_id == request.hospital_id
            and existing.bed_class == bed_class
            and transfer.idempotency_key == request.idempotency_key
        ):
            return _to_bed_lock(existing)
        else:
            session.rollback()
            raise InvalidLockTransitionError(
                f"Transfer {request.transfer_id} already holds active lock {existing.id}"
            )

    if transfer.idempotency_key is None:
        duplicate = session.execute(
            select(TransferRecord.id).where(
                TransferRecord.idempotency_key == request.idempotency_key,
                TransferRecord.id != transfer.id,
            )
        ).scalar_one_or_none()
        if duplicate is not None:
            session.rollback()
            raise InvalidLockTransitionError("idempotency_key already bound to another transfer")

    claimed = _try_claim_hospital(
        session,
        transfer=transfer,
        hospital_id=request.hospital_id,
        bed_class=bed_class,
        actor_role=actor_role,
        actor_id=actor_id,
        action="bed_lock.claim",
        reason="Soft-lock acquired",
        now=ts,
        idempotency_key=request.idempotency_key,
    )
    if claimed is not None:
        session.commit()
        return claimed

    session.rollback()
    transfer = session.get(TransferRecord, request.transfer_id)
    if transfer is None:
        raise LockNotFoundError(f"Transfer {request.transfer_id} not found")

    candidates = _rank_fallback_candidates(session, transfer, bed_class, {request.hospital_id}, ts)
    if request.allow_fallback:
        for fallback_id, fallback_ttdc in candidates:
            fallback_lock = _try_claim_hospital(
                session,
                transfer=transfer,
                hospital_id=fallback_id,
                bed_class=bed_class,
                actor_role=actor_role,
                actor_id=actor_id,
                action="bed_lock.claim_fallback",
                reason=f"Auto-fallback from {request.hospital_id}",
                now=ts,
                idempotency_key=request.idempotency_key,
                ttdc=fallback_ttdc,
            )
            if fallback_lock is not None:
                session.commit()
                return fallback_lock
            session.rollback()
            transfer = session.get(TransferRecord, request.transfer_id)
            if transfer is None:
                raise LockNotFoundError(f"Transfer {request.transfer_id} not found")

    fallback_hospital_id, fallback_ttdc = candidates[0] if candidates else (None, None)
    raise BedLockConflictError(
        BedLockConflictFallback(
            reason="CAPACITY_CLAIMED_CONCURRENTLY",
            requested_hospital_id=request.hospital_id,
            fallback_hospital_id=fallback_hospital_id,
            fallback_ttdc=fallback_ttdc,
        )
    )


def confirm_bed_lock(
    session: Session,
    transfer_id: str,
    *,
    bed_id: str | None = None,
    actor_role: ActorRoleEnum = ActorRoleEnum.ER_DOCTOR,
    actor_id: str | None = None,
    reason: str = "Receiving ER confirmed bed readiness",
    now: datetime | None = None,
) -> BedLock:
    ts = _utcnow(now)
    transfer = session.get(TransferRecord, transfer_id)
    if transfer is None:
        raise LockNotFoundError(f"Transfer {transfer_id} not found")

    bed = _find_active_bed_for_transfer(session, transfer_id, bed_id=bed_id)
    if bed is None:
        raise LockNotFoundError(f"No active bed lock found for transfer {transfer_id}")

    if _is_expired_lock(bed, ts):
        _release_bed_in_tx(
            session,
            bed=bed,
            transfer_id=transfer_id,
            actor_role=ActorRoleEnum.SYSTEM,
            actor_id=None,
            action="bed_lock.expire",
            reason="TTL elapsed before ER confirmation",
            now=ts,
        )
        if transfer.status == TransferStatusEnum.SOFT_LOCKED:
            transfer.status = TransferStatusEnum.EXPIRED
            transfer.updated_at = ts
        session.commit()
        raise InvalidLockTransitionError(
            "Bed lock expired before confirmation and was returned to AVAILABLE"
        )

    if not is_valid_bed_lock_transition(bed.state.value, "CONFIRMED"):
        session.rollback()
        raise InvalidLockTransitionError(f"Cannot confirm bed lock from state {bed.state.value}")

    from_state = bed.state
    next_version = bed.version + 1
    bed.state = BedLockStateEnum.CONFIRMED
    bed.lock_expires_at = None
    bed.version = next_version
    bed.updated_at = ts

    transfer.status = TransferStatusEnum.CONFIRMED
    transfer.updated_at = ts

    _record_event(
        session,
        bed_id=bed.id,
        transfer_id=transfer_id,
        from_state=from_state,
        to_state=BedLockStateEnum.CONFIRMED,
        actor_role=actor_role,
        reason=reason,
        created_at=ts,
    )
    _record_audit(
        session,
        actor_role=actor_role,
        actor_id=actor_id,
        action="bed_lock.confirm",
        resource_type="icu_bed",
        resource_id=bed.id,
        meta={
            "transfer_id": transfer_id,
            "hospital_id": bed.hospital_id,
            "from_state": from_state.value,
            "to_state": BedLockStateEnum.CONFIRMED.value,
            "version": next_version,
        },
        created_at=ts,
    )
    session.commit()
    return _to_bed_lock(bed)


def release_bed_lock(
    session: Session,
    transfer_id: str,
    *,
    bed_id: str | None = None,
    actor_role: ActorRoleEnum = ActorRoleEnum.PARAMEDIC,
    actor_id: str | None = None,
    reason: str = "Crew override or transfer cancelled",
    now: datetime | None = None,
) -> BedLock:
    ts = _utcnow(now)
    transfer = session.get(TransferRecord, transfer_id)
    if transfer is None:
        raise LockNotFoundError(f"Transfer {transfer_id} not found")

    bed = _find_active_bed_for_transfer(session, transfer_id, bed_id=bed_id)
    if bed is None:
        raise LockNotFoundError(f"No active bed lock found for transfer {transfer_id}")

    if not _is_expired_lock(bed, ts) and not is_valid_bed_lock_transition(
        bed.state.value, "RELEASED"
    ):
        session.rollback()
        raise InvalidLockTransitionError(f"Cannot release bed lock from state {bed.state.value}")

    released = _release_bed_in_tx(
        session,
        bed=bed,
        transfer_id=transfer_id,
        actor_role=actor_role,
        actor_id=actor_id,
        action="bed_lock.release",
        reason=reason,
        now=ts,
    )
    if transfer.status in (
        TransferStatusEnum.SOFT_LOCKED,
        TransferStatusEnum.CONFIRMED,
        TransferStatusEnum.EN_ROUTE,
    ):
        transfer.status = TransferStatusEnum.TRIAGED
    if transfer.selected_hospital_id == bed.hospital_id:
        transfer.selected_hospital_id = None
    transfer.updated_at = ts

    session.commit()
    return released


def redirect_bed_lock(
    session: Session,
    transfer_id: str,
    *,
    target_hospital_id: str | None = None,
    bed_class: BedClass | None = None,
    actor_role: ActorRoleEnum = ActorRoleEnum.PARAMEDIC,
    actor_id: str | None = None,
    reason: str = "Redirected to alternate facility",
    now: datetime | None = None,
) -> tuple[BedLock | None, BedLock, str | None, TtdcBreakdown | None]:
    """Atomically release current bed (if held) and claim fallback/target bed in one tx."""
    ts = _utcnow(now)
    transfer = session.get(TransferRecord, transfer_id)
    if transfer is None:
        raise LockNotFoundError(f"Transfer {transfer_id} not found")

    current_bed = _find_active_bed_for_transfer(session, transfer_id)
    old_hospital_id = current_bed.hospital_id if current_bed else transfer.selected_hospital_id
    desired_class = (
        BedClassEnum(bed_class)
        if bed_class is not None
        else (current_bed.bed_class if current_bed is not None else None)
    )
    if desired_class is None:
        raise LockValidationError("bed_class is required when transfer holds no active lock")

    fallback_ttdc: TtdcBreakdown | None = None
    chosen_target = target_hospital_id
    if chosen_target is not None:
        target_hospital = session.get(HospitalRecord, chosen_target)
        if target_hospital is None:
            raise LockNotFoundError(f"Hospital {chosen_target} not found")
        fallback_ttdc = _estimate_fallback_ttdc(
            _extract_lon_lat(transfer.origin),
            _extract_lon_lat(target_hospital.location),
        )
    else:
        excluded = {old_hospital_id} if old_hospital_id else set()
        candidates = _rank_fallback_candidates(session, transfer, desired_class, excluded, ts)
        if not candidates:
            session.rollback()
            raise BedLockConflictError(
                BedLockConflictFallback(
                    reason="CAPACITY_CLAIMED_CONCURRENTLY",
                    requested_hospital_id=old_hospital_id or "",
                    fallback_hospital_id=None,
                    fallback_ttdc=None,
                )
            )
        chosen_target, fallback_ttdc = candidates[0]

    new_bed_stmt = _build_acquire_stmt(
        chosen_target,
        desired_class,
        ts,
        exclude_bed_id=current_bed.id if current_bed is not None else None,
    )
    new_bed = session.execute(new_bed_stmt).scalar_one_or_none()
    if new_bed is None:
        session.rollback()
        refreshed = session.get(TransferRecord, transfer_id)
        excluded_ids = {chosen_target}
        if old_hospital_id:
            excluded_ids.add(old_hospital_id)
        alt_candidates = (
            _rank_fallback_candidates(session, refreshed, desired_class, excluded_ids, ts)
            if refreshed is not None
            else []
        )
        alt_id, alt_ttdc = alt_candidates[0] if alt_candidates else (None, None)
        raise BedLockConflictError(
            BedLockConflictFallback(
                reason="CAPACITY_CLAIMED_CONCURRENTLY",
                requested_hospital_id=chosen_target,
                fallback_hospital_id=alt_id,
                fallback_ttdc=alt_ttdc,
            )
        )

    released_lock: BedLock | None = None
    if current_bed is not None:
        released_lock = _release_bed_in_tx(
            session,
            bed=current_bed,
            transfer_id=transfer_id,
            actor_role=actor_role,
            actor_id=actor_id,
            action="bed_lock.redirect_release",
            reason=f"Released for redirect to {chosen_target}",
            now=ts,
        )

    new_lock = _transition_claimed_bed(
        session,
        bed=new_bed,
        transfer=transfer,
        actor_role=actor_role,
        actor_id=actor_id,
        action="bed_lock.redirect",
        reason=reason,
        now=ts,
        ttdc=fallback_ttdc,
    )
    if new_lock is None:
        session.rollback()
        refreshed = session.get(TransferRecord, transfer_id)
        excluded_ids = {chosen_target}
        if old_hospital_id:
            excluded_ids.add(old_hospital_id)
        alt_candidates = (
            _rank_fallback_candidates(session, refreshed, desired_class, excluded_ids, ts)
            if refreshed is not None
            else []
        )
        alt_id, alt_ttdc = alt_candidates[0] if alt_candidates else (None, None)
        raise BedLockConflictError(
            BedLockConflictFallback(
                reason="CAPACITY_CLAIMED_CONCURRENTLY",
                requested_hospital_id=chosen_target,
                fallback_hospital_id=alt_id,
                fallback_ttdc=alt_ttdc,
            )
        )

    session.commit()
    return released_lock, new_lock, old_hospital_id, fallback_ttdc


def expire_stale_locks(
    session: Session,
    *,
    limit: int = 100,
    now: datetime | None = None,
) -> tuple[list[str], datetime]:
    ts = _utcnow(now)
    stale_beds = session.execute(_build_expire_stmt(ts, limit)).scalars().all()
    released_ids: list[str] = []

    for bed in stale_beds:
        from_state = bed.state
        prev_transfer_id = bed.locked_by_transfer_id
        next_version = bed.version + 1
        if from_state == BedLockStateEnum.SOFT_LOCKED and prev_transfer_id is not None:
            _record_event(
                session,
                bed_id=bed.id,
                transfer_id=prev_transfer_id,
                from_state=BedLockStateEnum.SOFT_LOCKED,
                to_state=BedLockStateEnum.EXPIRED,
                actor_role=ActorRoleEnum.SYSTEM,
                reason="TTL elapsed",
                created_at=ts,
            )
            _expire_previous_transfer(session, prev_transfer_id, bed.hospital_id, ts)
        if prev_transfer_id is not None:
            _record_event(
                session,
                bed_id=bed.id,
                transfer_id=prev_transfer_id,
                from_state=BedLockStateEnum.EXPIRED,
                to_state=BedLockStateEnum.AVAILABLE,
                actor_role=ActorRoleEnum.SYSTEM,
                reason="Expired lock returned to available inventory",
                created_at=ts,
            )

        bed.state = BedLockStateEnum.AVAILABLE
        bed.locked_by_transfer_id = None
        bed.lock_expires_at = None
        bed.version = next_version
        bed.updated_at = ts
        released_ids.append(bed.id)

        _record_audit(
            session,
            actor_role=ActorRoleEnum.SYSTEM,
            actor_id=None,
            action="bed_lock.expire",
            resource_type="icu_bed",
            resource_id=bed.id,
            meta={
                "transfer_id": prev_transfer_id,
                "hospital_id": bed.hospital_id,
                "from_state": from_state.value,
                "to_state": BedLockStateEnum.AVAILABLE.value,
                "version": next_version,
            },
            created_at=ts,
        )

    session.commit()
    return released_ids, ts


def get_transfer_lock_state(
    session: Session,
    transfer_id: str,
    *,
    now: datetime | None = None,
) -> tuple[BedLock | None, list[BedLockEvent], bool]:
    ts = _utcnow(now)
    transfer = session.get(TransferRecord, transfer_id)
    if transfer is None:
        raise LockNotFoundError(f"Transfer {transfer_id} not found")

    bed = _find_active_bed_for_transfer(session, transfer_id)
    expired_on_read = False
    if bed is not None and _is_expired_lock(bed, ts):
        _release_bed_in_tx(
            session,
            bed=bed,
            transfer_id=transfer_id,
            actor_role=ActorRoleEnum.SYSTEM,
            actor_id=None,
            action="bed_lock.expire",
            reason="TTL elapsed (released on read)",
            now=ts,
        )
        if transfer.status == TransferStatusEnum.SOFT_LOCKED:
            transfer.status = TransferStatusEnum.EXPIRED
            transfer.updated_at = ts
        session.commit()
        bed = None
        expired_on_read = True

    events = (
        session.execute(
            select(BedLockEventRecord)
            .where(BedLockEventRecord.transfer_id == transfer_id)
            .order_by(BedLockEventRecord.created_at.asc(), BedLockEventRecord.id.asc())
        )
        .scalars()
        .all()
    )
    return (
        _to_bed_lock(bed) if bed is not None else None,
        [_to_bed_lock_event(event) for event in events],
        expired_on_read,
    )
