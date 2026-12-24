from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import Field

from app.schemas.geo import DataProvenance, StrictModel

GpsFixQuality = Literal["NO_FIX", "2D_GNSS", "3D_GNSS", "DGPS"]
CorridorTrafficStatus = Literal["CLEAR", "SLOW", "CONGESTED", "FLOODED", "CLOSED", "UNKNOWN"]


class AmbulanceTelemetry(StrictModel):
    """ESP32-S3 ambulance edge telemetry packet (docs/architecture.md Sec 8)."""

    device_id: str = Field(min_length=1, max_length=64)
    transfer_id: str = Field(min_length=1, max_length=64)
    seq: int = Field(ge=0)
    ts_utc: datetime
    lat: float = Field(ge=-90.0, le=90.0)
    lon: float = Field(ge=-180.0, le=180.0)
    speed_kmh: float = Field(ge=0.0, le=250.0)
    heading_deg: float = Field(ge=0.0, le=360.0)
    siren_active: bool
    battery_pct: float = Field(ge=0.0, le=100.0)
    gps_fix_quality: GpsFixQuality


class CorridorStatus(StrictModel):
    corridor_id: str = Field(min_length=1)
    status: CorridorTrafficStatus
    delay_seconds: int | None = Field(default=None, ge=0)
    data_provenance: DataProvenance
    observed_at: datetime
