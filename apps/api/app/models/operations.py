from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING, Any

from geoalchemy2 import Geometry, WKBElement
from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    Integer,
    String,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, JSONType
from app.models.city_pack import pg_enum
from app.models.enums import (
    ActorRoleEnum,
    AcuityLevelEnum,
    AgeBandEnum,
    BayPrepStatusEnum,
    BedClassEnum,
    BedLockStateEnum,
    ConfidenceTierEnum,
    DataProvenanceEnum,
    TransferStatusEnum,
)

if TYPE_CHECKING:
    from app.models.city_pack import CityPackRecord, HospitalRecord


class TransferRecord(Base):
    """DPDPA 2023 Sec 7(f)-compliant transfer record. Stores zero raw patient PII."""

    __tablename__ = "transfers"
    __table_args__ = (
        CheckConstraint(
            "ttdc_total_seconds IS NULL OR ttdc_total_seconds >= 0",
            name="ttdc_total_nonneg",
        ),
        Index("ix_transfers_status_purge_after", "status", "purge_after"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    city_pack_id: Mapped[str] = mapped_column(
        ForeignKey("city_packs.id", ondelete="RESTRICT"), index=True, nullable=False
    )
    acuity: Mapped[AcuityLevelEnum] = mapped_column(
        pg_enum(AcuityLevelEnum, "acuity_level_enum"),
        nullable=False,
    )
    age_band: Mapped[AgeBandEnum] = mapped_column(
        pg_enum(AgeBandEnum, "age_band_enum"),
        default=AgeBandEnum.UNKNOWN,
        nullable=False,
    )
    required_capability: Mapped[str] = mapped_column(String(64), nullable=False)
    required_capabilities: Mapped[list[str]] = mapped_column(JSONType, nullable=False, default=list)
    chief_complaint_scrubbed: Mapped[str] = mapped_column(String(500), nullable=False)
    ambulance_unit_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    origin: Mapped[WKBElement] = mapped_column(
        Geometry(geometry_type="POINT", srid=4326, spatial_index=True),
        nullable=False,
    )
    selected_hospital_id: Mapped[str | None] = mapped_column(
        ForeignKey("hospitals.id", ondelete="SET NULL"), index=True, nullable=True
    )
    status: Mapped[TransferStatusEnum] = mapped_column(
        pg_enum(TransferStatusEnum, "transfer_status_enum"),
        default=TransferStatusEnum.TRIAGED,
        nullable=False,
    )
    ttdc_total_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    ttdc_breakdown: Mapped[dict[str, Any] | None] = mapped_column(JSONType, nullable=True)
    confidence_tier: Mapped[ConfidenceTierEnum | None] = mapped_column(
        pg_enum(ConfidenceTierEnum, "confidence_tier_enum"),
        nullable=True,
    )
    route_provider: Mapped[str | None] = mapped_column(String(64), nullable=True)
    idempotency_key: Mapped[str | None] = mapped_column(String(128), unique=True, nullable=True)
    handover_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    purge_after: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    city_pack: Mapped[CityPackRecord] = relationship(back_populates="transfers")
    selected_hospital: Mapped[HospitalRecord | None] = relationship(back_populates="transfers")
    locked_beds: Mapped[list[IcuBedRecord]] = relationship(back_populates="locked_by_transfer")
    lock_events: Mapped[list[BedLockEventRecord]] = relationship(back_populates="transfer")
    pre_alerts: Mapped[list[PreAlertRecord]] = relationship(
        back_populates="transfer", cascade="all, delete-orphan"
    )


class IcuBedRecord(Base):
    __tablename__ = "icu_beds"
    __table_args__ = (
        CheckConstraint("version >= 1", name="version_positive"),
        Index(
            "ix_icu_beds_available_lookup",
            "hospital_id",
            "bed_class",
            postgresql_where=text("state = 'AVAILABLE'"),
        ),
        Index("ix_icu_beds_state_lock_expires", "state", "lock_expires_at"),
    )

    id: Mapped[str] = mapped_column(String(96), primary_key=True)
    hospital_id: Mapped[str] = mapped_column(
        ForeignKey("hospitals.id", ondelete="CASCADE"), index=True, nullable=False
    )
    bed_class: Mapped[BedClassEnum] = mapped_column(
        pg_enum(BedClassEnum, "bed_class_enum"),
        nullable=False,
    )
    state: Mapped[BedLockStateEnum] = mapped_column(
        pg_enum(BedLockStateEnum, "bed_lock_state_enum"),
        default=BedLockStateEnum.AVAILABLE,
        nullable=False,
    )
    locked_by_transfer_id: Mapped[str | None] = mapped_column(
        ForeignKey("transfers.id", ondelete="SET NULL"), index=True, nullable=True
    )
    lock_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    data_provenance: Mapped[DataProvenanceEnum] = mapped_column(
        pg_enum(DataProvenanceEnum, "data_provenance_enum"),
        default=DataProvenanceEnum.SIMULATION,
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    hospital: Mapped[HospitalRecord] = relationship(back_populates="icu_beds")
    locked_by_transfer: Mapped[TransferRecord | None] = relationship(back_populates="locked_beds")
    lock_events: Mapped[list[BedLockEventRecord]] = relationship(back_populates="bed")


class BedLockEventRecord(Base):
    """Append-only bed lock FSM transition audit log."""

    __tablename__ = "bed_lock_events"
    __table_args__ = (Index("ix_bed_lock_events_transfer_created", "transfer_id", "created_at"),)

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    bed_id: Mapped[str] = mapped_column(
        ForeignKey("icu_beds.id", ondelete="RESTRICT"), index=True, nullable=False
    )
    transfer_id: Mapped[str] = mapped_column(
        ForeignKey("transfers.id", ondelete="RESTRICT"), index=True, nullable=False
    )
    from_state: Mapped[BedLockStateEnum] = mapped_column(
        pg_enum(BedLockStateEnum, "bed_lock_state_enum"),
        nullable=False,
    )
    to_state: Mapped[BedLockStateEnum] = mapped_column(
        pg_enum(BedLockStateEnum, "bed_lock_state_enum"),
        nullable=False,
    )
    actor_role: Mapped[ActorRoleEnum] = mapped_column(
        pg_enum(ActorRoleEnum, "actor_role_enum"),
        nullable=False,
    )
    reason: Mapped[str] = mapped_column(String(240), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    bed: Mapped[IcuBedRecord] = relationship(back_populates="lock_events")
    transfer: Mapped[TransferRecord] = relationship(back_populates="lock_events")


class PreAlertRecord(Base):
    """ER bay preparation pre-alert with monotonic SSE sequence support."""

    __tablename__ = "pre_alerts"
    __table_args__ = (
        CheckConstraint("eta_seconds >= 0", name="eta_seconds_nonneg"),
        Index("ix_pre_alerts_hospital_sse_seq", "hospital_id", "sse_seq"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    transfer_id: Mapped[str] = mapped_column(
        ForeignKey("transfers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    hospital_id: Mapped[str] = mapped_column(
        ForeignKey("hospitals.id", ondelete="RESTRICT"), index=True, nullable=False
    )
    sse_seq: Mapped[int] = mapped_column(
        BigInteger,
        Identity(start=1),
        unique=True,
        nullable=False,
    )
    bay_status: Mapped[BayPrepStatusEnum] = mapped_column(
        pg_enum(BayPrepStatusEnum, "bay_prep_status_enum"),
        default=BayPrepStatusEnum.PENDING,
        nullable=False,
    )
    acuity: Mapped[AcuityLevelEnum] = mapped_column(
        pg_enum(AcuityLevelEnum, "acuity_level_enum"),
        nullable=False,
    )
    required_capability: Mapped[str] = mapped_column(String(64), nullable=False)
    ambulance_unit_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    eta_seconds: Mapped[int] = mapped_column(Integer, nullable=False)
    lock_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    scrubbed_summary: Mapped[str] = mapped_column(String(500), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    transfer: Mapped[TransferRecord] = relationship(back_populates="pre_alerts")
    hospital: Mapped[HospitalRecord] = relationship(back_populates="pre_alerts")


class AuditLogRecord(Base):
    """Append-only system and operator audit log with PII-scrubbed metadata."""

    __tablename__ = "audit_logs"
    __table_args__ = (
        Index("ix_audit_logs_resource_created", "resource_type", "resource_id", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    actor_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
    actor_role: Mapped[ActorRoleEnum] = mapped_column(
        pg_enum(ActorRoleEnum, "actor_role_enum"),
        nullable=False,
    )
    action: Mapped[str] = mapped_column(String(120), index=True, nullable=False)
    resource_type: Mapped[str] = mapped_column(String(64), nullable=False)
    resource_id: Mapped[str] = mapped_column(String(64), nullable=False)
    meta: Mapped[dict[str, Any]] = mapped_column(JSONType, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True, nullable=False
    )
