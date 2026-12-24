from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal

from pydantic import Field

from app.schemas.city_pack import HospitalSpecialty
from app.schemas.geo import StrictModel
from app.schemas.lock import BedLockState
from app.schemas.readiness import ConfidenceTier
from app.schemas.triage import AcuityLevel, ScrubbedText

BayPrepStatus = Literal["PENDING", "PREPARING", "READY"]


class PreAlertPayload(StrictModel):
    transfer_id: str = Field(min_length=1)
    acuity: AcuityLevel
    required_capability: HospitalSpecialty
    eta_seconds: int = Field(ge=0)
    lock_expires_at: datetime
    scrubbed_summary: ScrubbedText


class RouteEtaUpdatedPayload(StrictModel):
    transfer_id: str = Field(min_length=1)
    eta_seconds: int = Field(ge=0)
    flood_delay_seconds: int = Field(ge=0)
    confidence_tier: ConfidenceTier


class BayPrepChangedPayload(StrictModel):
    transfer_id: str = Field(min_length=1)
    bay_status: BayPrepStatus
    updated_at: datetime


class LockStateChangedPayload(StrictModel):
    transfer_id: str = Field(min_length=1)
    bed_id: str = Field(min_length=1)
    state: BedLockState
    reason: str = Field(min_length=1, max_length=240)


class HeartbeatPayload(StrictModel):
    server_time: datetime


class _SseEnvelopeBase(StrictModel):
    id: str = Field(min_length=1)
    hospital_id: str = Field(min_length=1)
    emitted_at: datetime


class PreAlertCreatedEvent(_SseEnvelopeBase):
    event: Literal["pre_alert.created"]
    data: PreAlertPayload


class RouteEtaUpdatedEvent(_SseEnvelopeBase):
    event: Literal["route.eta_updated"]
    data: RouteEtaUpdatedPayload


class BayPrepChangedEvent(_SseEnvelopeBase):
    event: Literal["bay.prep_changed"]
    data: BayPrepChangedPayload


class LockStateChangedEvent(_SseEnvelopeBase):
    event: Literal["lock.state_changed"]
    data: LockStateChangedPayload


class HeartbeatEvent(_SseEnvelopeBase):
    event: Literal["heartbeat"]
    data: HeartbeatPayload


SseEventEnvelope = Annotated[
    PreAlertCreatedEvent
    | RouteEtaUpdatedEvent
    | BayPrepChangedEvent
    | LockStateChangedEvent
    | HeartbeatEvent,
    Field(discriminator="event"),
]
