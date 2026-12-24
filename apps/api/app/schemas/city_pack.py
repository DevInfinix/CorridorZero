from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import Field, HttpUrl, model_validator

from app.schemas.geo import (
    BoundingBox,
    DataProvenance,
    GeoJsonPoint,
    GeoJsonPolygon,
    OperationalState,
    Provenance,
    StrictModel,
    is_within_bbox,
)

SLUG_PATTERN = r"^[a-z0-9]+(?:-[a-z0-9]+)*$"
INDIAN_PHONE_PATTERN = r"^\+91-\d{2}-\d{7,8}$"
EMERGENCY_SHORT_NUMBER_PATTERN = r"^\d{3,4}$"
POSTAL_CODE_PATTERN = r"^\d{6}$"

HospitalOwnership = Literal["public", "private", "trust"]
HospitalTier = Literal["secondary", "tertiary", "quaternary"]
CorridorRegion = Literal[
    "south",
    "central",
    "western_suburbs",
    "eastern_suburbs",
    "thane",
    "navi_mumbai",
]
HospitalSpecialty = Literal[
    "emergency",
    "icu",
    "trauma",
    "cardiac",
    "cath_lab",
    "neuro",
    "stroke",
    "burns",
    "pediatric",
    "obstetrics",
    "orthopedics",
    "oncology",
    "nephrology",
    "transplant",
    "gastroenterology",
    "pulmonology",
]
FloodSeverityTier = Literal["moderate", "high", "critical"]


class EmergencyNumber(StrictModel):
    number: str = Field(pattern=EMERGENCY_SHORT_NUMBER_PATTERN)
    label: str = Field(min_length=1)
    scope: str = Field(min_length=1)
    sources: list[Provenance] = Field(min_length=1)


class Hospital(StrictModel):
    id: str = Field(pattern=SLUG_PATTERN)
    name: str = Field(min_length=1)
    short_name: str = Field(min_length=1)
    ownership: HospitalOwnership
    tier: HospitalTier
    ward_or_zone: str = Field(min_length=1)
    corridor_region: CorridorRegion
    address: str = Field(min_length=1)
    postal_code: str | None = Field(default=None, pattern=POSTAL_CODE_PATTERN)
    location: GeoJsonPoint
    phone_boardline: str | None = Field(default=None, pattern=INDIAN_PHONE_PATTERN)
    phone_emergency: str | None = Field(default=None, pattern=INDIAN_PHONE_PATTERN)
    phone_note: str | None = Field(default=None, min_length=1)
    website: HttpUrl | None = None
    has_emergency_dept: bool | None = None
    specialties: list[HospitalSpecialty]
    excluded_services: list[str] | None = None
    published_bed_capacity: int | None = Field(default=None, gt=0)
    published_bed_capacity_note: str = Field(min_length=1)
    operational_state: OperationalState
    data_provenance: DataProvenance
    sources: list[Provenance] = Field(min_length=1)


class FloodZone(StrictModel):
    id: str = Field(pattern=SLUG_PATTERN)
    name: str = Field(min_length=1)
    hazard_type: Literal["waterlogging", "coastal_surge", "underpass_closure"]
    severity_tier: FloodSeverityTier
    default_penalty_seconds: int = Field(ge=60, le=7200)
    centroid: GeoJsonPoint
    geometry: GeoJsonPolygon
    historical_note: str = Field(min_length=1)
    operational_state: OperationalState
    data_provenance: DataProvenance
    sources: list[Provenance] = Field(min_length=1)


class Corridor(StrictModel):
    id: str = Field(pattern=SLUG_PATTERN)
    name: str = Field(min_length=1)
    road_class: Literal["arterial_highway", "bridge_expressway", "coastal_expressway"]
    connects: str = Field(min_length=1)
    reference_point: GeoJsonPoint
    sources: list[Provenance] = Field(min_length=1)


class CityPack(StrictModel):
    schema_version: str = Field(pattern=r"^\d+\.\d+\.\d+$")
    city_id: str = Field(pattern=SLUG_PATTERN)
    city_name: str = Field(min_length=1)
    country: str = Field(pattern=r"^[A-Z]{2}$")
    timezone: str = Field(min_length=1)
    bbox: BoundingBox
    coordinate_order: Literal["lng_lat"]
    data_provenance: DataProvenance
    operational_status: OperationalState
    verified_at: date
    disclaimer: str = Field(min_length=1)
    emergency_numbers: list[EmergencyNumber] = Field(min_length=1)
    hospitals: list[Hospital] = Field(min_length=1)
    flood_zones: list[FloodZone] = Field(min_length=1)
    corridors: list[Corridor] = Field(min_length=1)

    @model_validator(mode="after")
    def validate_invariants(self) -> CityPack:
        min_lng, min_lat, max_lng, max_lat = self.bbox
        if not (-180 <= min_lng < max_lng <= 180 and -90 <= min_lat < max_lat <= 90):
            raise ValueError("bbox must be valid WGS84 [min_lng, min_lat, max_lng, max_lat]")

        def ensure_unique(values: list[str], field_name: str) -> None:
            seen: set[str] = set()
            for v in values:
                if v in seen:
                    raise ValueError(f"Duplicate identifier '{v}' in {field_name}")
                seen.add(v)

        ensure_unique([e.number for e in self.emergency_numbers], "emergency_numbers")
        ensure_unique([h.id for h in self.hospitals], "hospitals")
        ensure_unique([f.id for f in self.flood_zones], "flood_zones")
        ensure_unique([c.id for c in self.corridors], "corridors")

        for h in self.hospitals:
            if not is_within_bbox(h.location.coordinates, self.bbox):
                raise ValueError(f"Hospital '{h.id}' lies outside city pack bbox")

        for f in self.flood_zones:
            if not is_within_bbox(f.centroid.coordinates, self.bbox):
                raise ValueError(f"Flood zone '{f.id}' centroid lies outside city pack bbox")

        return self
