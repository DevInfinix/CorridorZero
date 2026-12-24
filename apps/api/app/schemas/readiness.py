from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import Field, model_validator

from app.schemas.geo import DataProvenance, StrictModel

ConfidenceTier = Literal["LIVE", "CACHED", "FALLBACK", "DEGRADED"]


class TtdcBreakdown(StrictModel):
    t_travel_seconds: int = Field(ge=0)
    t_flood_penalty_seconds: int = Field(ge=0)
    t_bay_prep_seconds: int = Field(ge=0)
    t_uncertainty_buffer_seconds: int = Field(ge=0)
    ttdc_total_seconds: int = Field(ge=0)

    @model_validator(mode="after")
    def check_total(self) -> TtdcBreakdown:
        expected = (
            self.t_travel_seconds
            + self.t_flood_penalty_seconds
            + self.t_bay_prep_seconds
            + self.t_uncertainty_buffer_seconds
        )
        if self.ttdc_total_seconds != expected:
            raise ValueError("ttdc_total_seconds must equal the sum of all TTDC components")
        return self


class HospitalReadiness(StrictModel):
    hospital_id: str = Field(min_length=1)
    rank: int = Field(ge=1)
    eligible: bool
    confidence_tier: ConfidenceTier
    data_provenance: DataProvenance
    available_icu_beds: int | None = Field(default=None, ge=0)
    ttdc: TtdcBreakdown
    intersecting_flood_zone_ids: list[str]
    route_provider: str = Field(min_length=1)
    computed_at: datetime
    override_allowed: Literal[True]
