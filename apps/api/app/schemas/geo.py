from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, HttpUrl, field_validator, model_validator

DataProvenance = Literal["VERIFIED_PUBLIC", "PARTNER_LIVE", "SIMULATION"]
OperationalState = Literal[
    "unknown_requires_live_feed",
    "static_baseline_requires_live_feed",
    "live_feed",
    "simulation",
]

type LngLat = tuple[float, float]
type BoundingBox = tuple[float, float, float, float]


def _validate_lng_lat(pos: LngLat) -> LngLat:
    lng, lat = pos
    if not (-180.0 <= lng <= 180.0):
        raise ValueError(f"longitude out of range [-180, 180]: {lng}")
    if not (-90.0 <= lat <= 90.0):
        raise ValueError(f"latitude out of range [-90, 90]: {lat}")
    return pos


def signed_ring_area(ring: list[LngLat]) -> float:
    total = 0.0
    for i in range(len(ring) - 1):
        x1, y1 = ring[i]
        x2, y2 = ring[i + 1]
        total += x1 * y2 - x2 * y1
    return 0.5 * total


def is_within_bbox(point: LngLat, bbox: BoundingBox) -> bool:
    lng, lat = point
    min_lng, min_lat, max_lng, max_lat = bbox
    return min_lng <= lng <= max_lng and min_lat <= lat <= max_lat


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class GeoJsonPoint(StrictModel):
    type: Literal["Point"]
    coordinates: LngLat

    @field_validator("coordinates")
    @classmethod
    def check_coords(cls, value: LngLat) -> LngLat:
        return _validate_lng_lat(value)


class GeoJsonPolygon(StrictModel):
    type: Literal["Polygon"]
    coordinates: list[list[LngLat]] = Field(min_length=1)

    @model_validator(mode="after")
    def check_rings(self) -> GeoJsonPolygon:
        for idx, ring in enumerate(self.coordinates):
            if len(ring) < 4:
                raise ValueError(f"ring[{idx}] must contain at least 4 positions")
            for pos in ring:
                _validate_lng_lat(pos)
            if ring[0] != ring[-1]:
                raise ValueError(f"ring[{idx}] must be closed (first position == last position)")
            area = signed_ring_area(ring)
            if idx == 0 and area <= 0:
                raise ValueError(
                    "exterior ring must follow RFC 7946 right-hand rule (counter-clockwise)"
                )
            if idx > 0 and area >= 0:
                raise ValueError(f"interior hole ring[{idx}] must be clockwise")
        return self


class Provenance(StrictModel):
    source_name: str = Field(min_length=1)
    source_url: HttpUrl
    verified_at: date
    osm_ref: str | None = Field(default=None, pattern=r"^(node|way|relation)/\d+$")
