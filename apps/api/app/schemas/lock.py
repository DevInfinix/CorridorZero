from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import Field, model_validator

from app.schemas.geo import StrictModel
from app.schemas.readiness import TtdcBreakdown

BedLockState = Literal["AVAILABLE", "SOFT_LOCKED", "CONFIRMED", "RELEASED", "EXPIRED"]
BedClass = Literal[
    "ICU_GENERAL",
    "ICU_CARDIAC",
    "ICU_NEURO",
    "ICU_PEDIATRIC",
    "ICU_TRAUMA",
    "BURNS_UNIT",
]
ActorRole = Literal["PARAMEDIC", "DISPATCHER", "REFERRING_DOCTOR", "ER_DOCTOR", "SYSTEM"]

BED_LOCK_TRANSITIONS: dict[BedLockState, frozenset[BedLockState]] = {
    "AVAILABLE": frozenset({"SOFT_LOCKED"}),
    "SOFT_LOCKED": frozenset({"CONFIRMED", "RELEASED", "EXPIRED"}),
    "CONFIRMED": frozenset({"RELEASED"}),
    "RELEASED": frozenset({"AVAILABLE"}),
    "EXPIRED": frozenset({"AVAILABLE", "SOFT_LOCKED"}),
}


def is_valid_bed_lock_transition(from_state: BedLockState, to_state: BedLockState) -> bool:
    return to_state in BED_LOCK_TRANSITIONS[from_state]


class BedLock(StrictModel):
    bed_id: str = Field(min_length=1)
    hospital_id: str = Field(min_length=1)
    bed_class: BedClass
    state: BedLockState
    locked_by_transfer_id: str | None = Field(default=None, min_length=1)
    lock_expires_at: datetime | None = None
    version: int = Field(ge=1)


class BedLockRequest(StrictModel):
    transfer_id: str = Field(min_length=1)
    hospital_id: str = Field(min_length=1)
    bed_class: BedClass
    allow_fallback: bool = False
    idempotency_key: str = Field(min_length=8, max_length=128)


class BedLockConflictFallback(StrictModel):
    reason: Literal["CAPACITY_CLAIMED_CONCURRENTLY"]
    requested_hospital_id: str = Field(min_length=1)
    fallback_hospital_id: str | None = Field(default=None, min_length=1)
    fallback_ttdc: TtdcBreakdown | None = None


class BedLockEvent(StrictModel):
    event_id: str = Field(min_length=1)
    bed_id: str = Field(min_length=1)
    transfer_id: str = Field(min_length=1)
    from_state: BedLockState
    to_state: BedLockState
    actor_role: ActorRole
    reason: str = Field(min_length=1, max_length=240)
    created_at: datetime

    @model_validator(mode="after")
    def check_transition(self) -> BedLockEvent:
        if not is_valid_bed_lock_transition(self.from_state, self.to_state):
            raise ValueError(f"Invalid bed lock transition: {self.from_state} -> {self.to_state}")
        return self
