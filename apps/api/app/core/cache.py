from __future__ import annotations

import asyncio
from collections import OrderedDict
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from app.schemas.cache_quota import (
    CachedProviderResponse,
    CacheTier,
    ProviderName,
    ProviderQuotaStatus,
)
from app.schemas.geo import DataProvenance, LngLat
from app.schemas.readiness import ConfidenceTier


def _utc_now() -> datetime:
    return datetime.now(UTC)


def quantize_coord(value: float, decimals: int = 3) -> float:
    """Round a coordinate to a grid cell so nearby requests share cache entries."""
    rounded = round(value, decimals)
    return 0.0 if rounded == 0.0 else rounded


def make_route_cache_key(
    provider: ProviderName,
    origin: LngLat,
    dest: LngLat,
    *,
    decimals: int = 3,
) -> str:
    """Build a quantized geospatial cache key for an origin-destination route.

    Input positions follow RFC 7946 ``(lng, lat)`` order; keys store ``lat:lng``
    rounded to ``decimals`` (~110 m at 3 decimals) to coalesce nearby vehicles.
    """
    orig_lng, orig_lat = origin
    dest_lng, dest_lat = dest
    return (
        f"route:{provider}:"
        f"{quantize_coord(orig_lat, decimals):.{decimals}f}:"
        f"{quantize_coord(orig_lng, decimals):.{decimals}f}:"
        f"{quantize_coord(dest_lat, decimals):.{decimals}f}:"
        f"{quantize_coord(dest_lng, decimals):.{decimals}f}"
    )


def make_weather_cache_key(point: LngLat, *, decimals: int = 2) -> str:
    """Build a quantized geospatial cache key for Open-Meteo weather snapshots."""
    lng, lat = point
    return (
        f"weather:open_meteo:"
        f"{quantize_coord(lat, decimals):.{decimals}f}:"
        f"{quantize_coord(lng, decimals):.{decimals}f}"
    )


@dataclass(slots=True)
class _CacheEntry[T]:
    value: T
    provider: ProviderName
    data_provenance: DataProvenance
    cached_at: datetime
    expires_at: datetime
    ttl_seconds: int
    stale_ttl_seconds: int


@dataclass(slots=True)
class _InflightFlight[T]:
    future: asyncio.Future[CacheResult[T]]
    waiters: int = 0


@dataclass(slots=True, frozen=True)
class CacheResult[T]:
    value: T
    cache_key: str
    provider: ProviderName
    cache_tier: CacheTier
    confidence_tier: ConfidenceTier
    data_provenance: DataProvenance
    cached_at: datetime
    expires_at: datetime
    ttl_seconds: int
    coalesced_waiters: int
    stale: bool

    def to_metadata(self, quota: ProviderQuotaStatus | None = None) -> CachedProviderResponse:
        return CachedProviderResponse(
            cache_key=self.cache_key,
            provider=self.provider,
            cache_tier=self.cache_tier,
            confidence_tier=self.confidence_tier,
            data_provenance=self.data_provenance,
            cached_at=self.cached_at,
            expires_at=self.expires_at,
            ttl_seconds=self.ttl_seconds,
            coalesced_waiters=self.coalesced_waiters,
            stale=self.stale,
            quota=quota,
        )


class SingleflightCache:
    """Bounded LRU TTL cache with async singleflight coalescing and stale fallback."""

    def __init__(
        self,
        *,
        max_size: int = 512,
        clock: Callable[[], datetime] = _utc_now,
    ) -> None:
        if max_size < 1:
            raise ValueError("max_size must be at least 1")
        self._max_size = max_size
        self._clock = clock
        self._entries: OrderedDict[str, _CacheEntry[Any]] = OrderedDict()
        self._inflight: dict[str, _InflightFlight[Any]] = {}

    def _get_entry(self, key: str) -> _CacheEntry[Any] | None:
        entry = self._entries.get(key)
        if entry is not None:
            self._entries.move_to_end(key)
        return entry

    def _is_fresh(self, entry: _CacheEntry[Any], now: datetime) -> bool:
        return now < entry.expires_at

    def _is_usable_stale(self, entry: _CacheEntry[Any], now: datetime) -> bool:
        return now <= entry.expires_at + timedelta(seconds=entry.stale_ttl_seconds)

    def _store(self, key: str, entry: _CacheEntry[Any]) -> None:
        self._entries[key] = entry
        self._entries.move_to_end(key)
        while len(self._entries) > self._max_size:
            self._entries.popitem(last=False)

    def _stale_result(
        self,
        key: str,
        entry: _CacheEntry[Any],
        *,
        coalesced_waiters: int = 0,
    ) -> CacheResult[Any]:
        return CacheResult(
            value=entry.value,
            cache_key=key,
            provider=entry.provider,
            cache_tier="CACHE_STALE",
            confidence_tier="FALLBACK",
            data_provenance=entry.data_provenance,
            cached_at=entry.cached_at,
            expires_at=entry.expires_at,
            ttl_seconds=entry.ttl_seconds,
            coalesced_waiters=coalesced_waiters,
            stale=True,
        )

    async def get_or_fetch[T](
        self,
        key: str,
        provider: ProviderName,
        fetcher: Callable[[], Awaitable[T]],
        *,
        ttl_seconds: int,
        stale_ttl_seconds: int,
        data_provenance: DataProvenance,
    ) -> CacheResult[T]:
        now = self._clock()
        entry = self._get_entry(key)
        if entry is not None and self._is_fresh(entry, now):
            return CacheResult(
                value=entry.value,
                cache_key=key,
                provider=entry.provider,
                cache_tier="CACHE_FRESH",
                confidence_tier="CACHED",
                data_provenance=entry.data_provenance,
                cached_at=entry.cached_at,
                expires_at=entry.expires_at,
                ttl_seconds=entry.ttl_seconds,
                coalesced_waiters=0,
                stale=False,
            )

        existing = self._inflight.get(key)
        if existing is not None:
            existing.waiters += 1
            shared = await asyncio.shield(existing.future)
            if shared.cache_tier == "CACHE_STALE":
                return self._stale_result(
                    key,
                    _CacheEntry(
                        value=shared.value,
                        provider=shared.provider,
                        data_provenance=shared.data_provenance,
                        cached_at=shared.cached_at,
                        expires_at=shared.expires_at,
                        ttl_seconds=shared.ttl_seconds,
                        stale_ttl_seconds=stale_ttl_seconds,
                    ),
                    coalesced_waiters=existing.waiters,
                )
            return CacheResult(
                value=shared.value,
                cache_key=shared.cache_key,
                provider=shared.provider,
                cache_tier="SINGLEFLIGHT",
                confidence_tier="CACHED",
                data_provenance=shared.data_provenance,
                cached_at=shared.cached_at,
                expires_at=shared.expires_at,
                ttl_seconds=shared.ttl_seconds,
                coalesced_waiters=existing.waiters,
                stale=False,
            )

        loop = asyncio.get_running_loop()
        flight: _InflightFlight[T] = _InflightFlight(future=loop.create_future())
        self._inflight[key] = flight
        try:
            value = await fetcher()
        except Exception as exc:
            stale_entry = self._entries.get(key)
            now_err = self._clock()
            if stale_entry is not None and self._is_usable_stale(stale_entry, now_err):
                stale_result = self._stale_result(
                    key,
                    stale_entry,
                    coalesced_waiters=flight.waiters,
                )
                flight.future.set_result(stale_result)
                return stale_result
            if flight.waiters > 0:
                flight.future.set_exception(exc)
            raise
        else:
            fetched_at = self._clock()
            expires_at = fetched_at + timedelta(seconds=ttl_seconds)
            new_entry: _CacheEntry[T] = _CacheEntry(
                value=value,
                provider=provider,
                data_provenance=data_provenance,
                cached_at=fetched_at,
                expires_at=expires_at,
                ttl_seconds=ttl_seconds,
                stale_ttl_seconds=stale_ttl_seconds,
            )
            self._store(key, new_entry)
            live_result = CacheResult(
                value=value,
                cache_key=key,
                provider=provider,
                cache_tier="LIVE",
                confidence_tier="LIVE",
                data_provenance=data_provenance,
                cached_at=fetched_at,
                expires_at=expires_at,
                ttl_seconds=ttl_seconds,
                coalesced_waiters=flight.waiters,
                stale=False,
            )
            flight.future.set_result(live_result)
            return live_result
        finally:
            self._inflight.pop(key, None)

    def clear(self) -> None:
        self._entries.clear()
        self._inflight.clear()

    @property
    def size(self) -> int:
        return len(self._entries)
