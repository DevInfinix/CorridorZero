from __future__ import annotations

from datetime import date, datetime
from enum import Enum as PyEnum
from typing import TYPE_CHECKING, Any

from geoalchemy2 import Geometry, WKBElement
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, JSONType
from app.models.enums import (
    CorridorRoadClassEnum,
    DataProvenanceEnum,
    FloodSeverityEnum,
    HazardTypeEnum,
    HospitalOwnershipEnum,
    HospitalTierEnum,
    OperationalStateEnum,
)

if TYPE_CHECKING:
    from app.models.operations import IcuBedRecord, PreAlertRecord, TransferRecord


def pg_enum(enum_cls: type[PyEnum], name: str) -> Enum:
    return Enum(
        enum_cls,
        name=name,
        native_enum=True,
        values_callable=lambda obj: [member.value for member in obj],
        validate_strings=True,
    )


class CityPackRecord(Base):
    __tablename__ = "city_packs"
    __table_args__ = (CheckConstraint("char_length(country) = 2", name="country_iso2"),)

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    slug: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    country: Mapped[str] = mapped_column(String(2), nullable=False)
    timezone: Mapped[str] = mapped_column(String(64), nullable=False)
    schema_version: Mapped[str] = mapped_column(String(16), nullable=False)
    bbox: Mapped[WKBElement] = mapped_column(
        Geometry(geometry_type="POLYGON", srid=4326, spatial_index=True),
        nullable=False,
    )
    bbox_coords: Mapped[list[float]] = mapped_column(JSONType, nullable=False)
    data_provenance: Mapped[DataProvenanceEnum] = mapped_column(
        pg_enum(DataProvenanceEnum, "data_provenance_enum"),
        nullable=False,
    )
    operational_status: Mapped[OperationalStateEnum] = mapped_column(
        pg_enum(OperationalStateEnum, "operational_state_enum"),
        nullable=False,
    )
    verified_at: Mapped[date] = mapped_column(Date, nullable=False)
    disclaimer: Mapped[str] = mapped_column(Text, nullable=False)
    emergency_numbers: Mapped[list[dict[str, Any]]] = mapped_column(JSONType, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    hospitals: Mapped[list[HospitalRecord]] = relationship(
        back_populates="city_pack", cascade="all, delete-orphan"
    )
    flood_zones: Mapped[list[FloodZoneRecord]] = relationship(
        back_populates="city_pack", cascade="all, delete-orphan"
    )
    corridors: Mapped[list[CorridorRecord]] = relationship(
        back_populates="city_pack", cascade="all, delete-orphan"
    )
    transfers: Mapped[list[TransferRecord]] = relationship(back_populates="city_pack")


class HospitalRecord(Base):
    __tablename__ = "hospitals"
    __table_args__ = (
        CheckConstraint(
            "published_bed_capacity IS NULL OR published_bed_capacity > 0",
            name="published_bed_capacity_positive",
        ),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    city_pack_id: Mapped[str] = mapped_column(
        ForeignKey("city_packs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    short_name: Mapped[str] = mapped_column(String(120), nullable=False)
    ownership: Mapped[HospitalOwnershipEnum] = mapped_column(
        pg_enum(HospitalOwnershipEnum, "hospital_ownership_enum"),
        nullable=False,
    )
    tier: Mapped[HospitalTierEnum] = mapped_column(
        pg_enum(HospitalTierEnum, "hospital_tier_enum"),
        nullable=False,
    )
    ward_or_zone: Mapped[str] = mapped_column(String(120), nullable=False)
    corridor_region: Mapped[str] = mapped_column(String(64), nullable=False)
    address: Mapped[str] = mapped_column(Text, nullable=False)
    postal_code: Mapped[str | None] = mapped_column(String(6), nullable=True)
    location: Mapped[WKBElement] = mapped_column(
        Geometry(geometry_type="POINT", srid=4326, spatial_index=True),
        nullable=False,
    )
    phone_boardline: Mapped[str | None] = mapped_column(String(32), nullable=True)
    phone_emergency: Mapped[str | None] = mapped_column(String(32), nullable=True)
    phone_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    website: Mapped[str | None] = mapped_column(String(255), nullable=True)
    image_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    has_emergency_dept: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    specialties: Mapped[list[str]] = mapped_column(JSONType, nullable=False, default=list)
    excluded_services: Mapped[list[str] | None] = mapped_column(JSONType, nullable=True)
    published_bed_capacity: Mapped[int | None] = mapped_column(Integer, nullable=True)
    published_bed_capacity_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    operational_state: Mapped[OperationalStateEnum] = mapped_column(
        pg_enum(OperationalStateEnum, "operational_state_enum"),
        nullable=False,
    )
    data_provenance: Mapped[DataProvenanceEnum] = mapped_column(
        pg_enum(DataProvenanceEnum, "data_provenance_enum"),
        nullable=False,
    )
    sources: Mapped[list[dict[str, Any]]] = mapped_column(JSONType, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    city_pack: Mapped[CityPackRecord] = relationship(back_populates="hospitals")
    icu_beds: Mapped[list[IcuBedRecord]] = relationship(
        back_populates="hospital", cascade="all, delete-orphan"
    )
    transfers: Mapped[list[TransferRecord]] = relationship(back_populates="selected_hospital")
    pre_alerts: Mapped[list[PreAlertRecord]] = relationship(back_populates="hospital")


class FloodZoneRecord(Base):
    __tablename__ = "flood_zones"
    __table_args__ = (
        CheckConstraint(
            "default_penalty_seconds >= 60 AND default_penalty_seconds <= 10000",
            name="penalty_seconds_range",
        ),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    city_pack_id: Mapped[str] = mapped_column(
        ForeignKey("city_packs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    hazard_type: Mapped[HazardTypeEnum] = mapped_column(
        pg_enum(HazardTypeEnum, "hazard_type_enum"),
        nullable=False,
    )
    severity_tier: Mapped[FloodSeverityEnum] = mapped_column(
        pg_enum(FloodSeverityEnum, "flood_severity_enum"),
        nullable=False,
    )
    default_penalty_seconds: Mapped[int] = mapped_column(Integer, nullable=False)
    centroid: Mapped[WKBElement] = mapped_column(
        Geometry(geometry_type="POINT", srid=4326, spatial_index=True),
        nullable=False,
    )
    geometry: Mapped[WKBElement] = mapped_column(
        Geometry(geometry_type="POLYGON", srid=4326, spatial_index=True),
        nullable=False,
    )
    historical_note: Mapped[str] = mapped_column(Text, nullable=False)
    elevation_m: Mapped[float | None] = mapped_column(Float, nullable=True)
    seasonal_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    valid_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    operational_state: Mapped[OperationalStateEnum] = mapped_column(
        pg_enum(OperationalStateEnum, "operational_state_enum"),
        nullable=False,
    )
    data_provenance: Mapped[DataProvenanceEnum] = mapped_column(
        pg_enum(DataProvenanceEnum, "data_provenance_enum"),
        nullable=False,
    )
    sources: Mapped[list[dict[str, Any]]] = mapped_column(JSONType, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    city_pack: Mapped[CityPackRecord] = relationship(back_populates="flood_zones")


class CorridorRecord(Base):
    __tablename__ = "corridors"
    __table_args__ = (
        CheckConstraint(
            "base_travel_seconds IS NULL OR base_travel_seconds >= 0",
            name="base_travel_seconds_nonneg",
        ),
        CheckConstraint(
            "length_meters IS NULL OR length_meters >= 0",
            name="length_meters_nonneg",
        ),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    city_pack_id: Mapped[str] = mapped_column(
        ForeignKey("city_packs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    road_class: Mapped[CorridorRoadClassEnum] = mapped_column(
        pg_enum(CorridorRoadClassEnum, "corridor_road_class_enum"),
        nullable=False,
    )
    connects: Mapped[str] = mapped_column(String(255), nullable=False)
    reference_point: Mapped[WKBElement] = mapped_column(
        Geometry(geometry_type="POINT", srid=4326, spatial_index=True),
        nullable=False,
    )
    geometry: Mapped[WKBElement | None] = mapped_column(
        Geometry(geometry_type="LINESTRING", srid=4326, spatial_index=True),
        nullable=True,
    )
    base_travel_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    length_meters: Mapped[int | None] = mapped_column(Integer, nullable=True)
    sources: Mapped[list[dict[str, Any]]] = mapped_column(JSONType, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    city_pack: Mapped[CityPackRecord] = relationship(back_populates="corridors")
