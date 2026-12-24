from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.schemas import CachedProviderResponse, ProviderQuotaStatus

VALID_QUOTA: dict[str, object] = {
    "provider": "tomtom",
    "window": "DAY",
    "limit": 2500,
    "used": 120,
    "remaining": 2380,
    "reset_at": "2026-12-25T00:00:00Z",
    "circuit_state": "CLOSED",
    "cooldown_until": None,
    "consecutive_errors": 0,
}


def test_valid_cache_and_quota_models() -> None:
    quota = ProviderQuotaStatus.model_validate(VALID_QUOTA)
    assert quota.provider == "tomtom"

    cached = CachedProviderResponse.model_validate(
        {
            "cache_key": "route:tomtom:19.00:72.84:19.04:72.86",
            "provider": "tomtom",
            "cache_tier": "CACHE_FRESH",
            "confidence_tier": "CACHED",
            "data_provenance": "PARTNER_LIVE",
            "cached_at": "2026-12-24T06:30:00Z",
            "expires_at": "2026-12-24T06:32:00Z",
            "ttl_seconds": 120,
            "coalesced_waiters": 2,
            "stale": False,
            "quota": VALID_QUOTA,
        }
    )
    assert cached.cache_tier == "CACHE_FRESH"


def test_invalid_quota_status_cases() -> None:
    with pytest.raises(ValidationError, match="used \\+ remaining must equal limit"):
        ProviderQuotaStatus.model_validate({**VALID_QUOTA, "remaining": 2000})

    with pytest.raises(ValidationError, match="cooldown_until is required"):
        ProviderQuotaStatus.model_validate(
            {**VALID_QUOTA, "circuit_state": "OPEN", "cooldown_until": None}
        )

    with pytest.raises(ValidationError):
        ProviderQuotaStatus.model_validate({**VALID_QUOTA, "provider": "google_maps"})

    with pytest.raises(ValidationError):
        ProviderQuotaStatus.model_validate({**VALID_QUOTA, "extra_field": True})


def test_invalid_cached_provider_response_cases() -> None:
    base: dict[str, object] = {
        "cache_key": "weather:open_meteo:19.04:72.86",
        "provider": "open_meteo",
        "cache_tier": "CACHE_STALE",
        "confidence_tier": "DEGRADED",
        "data_provenance": "PARTNER_LIVE",
        "cached_at": "2026-12-24T06:30:00Z",
        "expires_at": "2026-12-24T06:35:00Z",
        "ttl_seconds": 300,
        "stale": True,
        "quota": None,
    }
    assert CachedProviderResponse.model_validate(base).stale is True

    with pytest.raises(ValidationError, match="expires_at must be greater than or equal"):
        CachedProviderResponse.model_validate({**base, "expires_at": "2026-12-24T06:29:00Z"})

    with pytest.raises(ValidationError, match="stale must be true"):
        CachedProviderResponse.model_validate({**base, "stale": False})
