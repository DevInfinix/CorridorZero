from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import Field, model_validator

from app.schemas.geo import DataProvenance, StrictModel
from app.schemas.readiness import ConfidenceTier

CacheTier = Literal["LIVE", "CACHE_FRESH", "CACHE_STALE", "SINGLEFLIGHT", "DEGRADED"]
QuotaWindow = Literal["MINUTE", "DAY"]
ProviderName = Literal["tomtom", "ors", "valhalla", "open_meteo", "gemini"]
CircuitBreakerState = Literal["CLOSED", "OPEN", "HALF_OPEN"]


class ProviderQuotaStatus(StrictModel):
    provider: ProviderName
    window: QuotaWindow
    limit: int = Field(ge=1)
    used: int = Field(ge=0)
    remaining: int = Field(ge=0)
    reset_at: datetime
    circuit_state: CircuitBreakerState
    cooldown_until: datetime | None = None
    consecutive_errors: int = Field(ge=0)

    @model_validator(mode="after")
    def validate_quota(self) -> ProviderQuotaStatus:
        if self.used + self.remaining != self.limit:
            raise ValueError("used + remaining must equal limit")
        if self.circuit_state == "OPEN" and self.cooldown_until is None:
            raise ValueError("cooldown_until is required when circuit_state is OPEN")
        return self


class CachedProviderResponse(StrictModel):
    cache_key: str = Field(min_length=1, max_length=256)
    provider: ProviderName
    cache_tier: CacheTier
    confidence_tier: ConfidenceTier
    data_provenance: DataProvenance
    cached_at: datetime
    expires_at: datetime
    ttl_seconds: int = Field(ge=0)
    coalesced_waiters: int = Field(default=0, ge=0)
    stale: bool
    quota: ProviderQuotaStatus | None = None

    @model_validator(mode="after")
    def validate_cache_metadata(self) -> CachedProviderResponse:
        if self.expires_at < self.cached_at:
            raise ValueError("expires_at must be greater than or equal to cached_at")
        if self.cache_tier == "CACHE_STALE" and not self.stale:
            raise ValueError("stale must be true when cache_tier is CACHE_STALE")
        return self
