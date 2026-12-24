from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from app.schemas.cache_quota import (
    CircuitBreakerState,
    ProviderName,
    ProviderQuotaStatus,
    QuotaWindow,
)


def _utc_now() -> datetime:
    return datetime.now(UTC)


def _floor_minute(dt: datetime) -> datetime:
    return dt.replace(second=0, microsecond=0)


def _floor_day(dt: datetime) -> datetime:
    return dt.replace(hour=0, minute=0, second=0, microsecond=0)


@dataclass(frozen=True, slots=True)
class ProviderQuotaConfig:
    minute_limit: int
    day_limit: int
    error_threshold: int = 3
    cooldown_seconds: int = 60


# Conservative free-tier caps aligned with verified 2026 provider limits:
# - TomTom Orbis Routing: 20,000 req/month (~650/day safe slice)
# - OpenRouteService Directions: 2,000 req/day, 40/min
# - Public Valhalla: polite rate limit
# - Open-Meteo: 10,000 req/day, 600/min
# - Gemini: optional non-critical clinical note structuring
DEFAULT_QUOTA_CONFIGS: dict[ProviderName, ProviderQuotaConfig] = {
    "tomtom": ProviderQuotaConfig(
        minute_limit=60, day_limit=650, error_threshold=3, cooldown_seconds=60
    ),
    "ors": ProviderQuotaConfig(
        minute_limit=40, day_limit=2000, error_threshold=3, cooldown_seconds=60
    ),
    "valhalla": ProviderQuotaConfig(
        minute_limit=30, day_limit=5000, error_threshold=3, cooldown_seconds=60
    ),
    "open_meteo": ProviderQuotaConfig(
        minute_limit=600, day_limit=10000, error_threshold=3, cooldown_seconds=60
    ),
    "gemini": ProviderQuotaConfig(
        minute_limit=15, day_limit=1000, error_threshold=3, cooldown_seconds=120
    ),
}


@dataclass(slots=True)
class _WindowBucket:
    window_start: datetime
    used: int = 0


@dataclass(slots=True)
class _ProviderState:
    minute: _WindowBucket
    day: _WindowBucket
    circuit_state: CircuitBreakerState = "CLOSED"
    cooldown_until: datetime | None = None
    consecutive_errors: int = 0
    probe_in_flight: bool = False


class QuotaGuard:
    """In-memory per-provider token buckets and circuit breaker guard."""

    def __init__(
        self,
        configs: dict[ProviderName, ProviderQuotaConfig] | None = None,
        *,
        clock: Callable[[], datetime] = _utc_now,
    ) -> None:
        self._configs = dict(DEFAULT_QUOTA_CONFIGS if configs is None else configs)
        self._clock = clock
        self._states: dict[ProviderName, _ProviderState] = {}

    def _get_config(self, provider: ProviderName) -> ProviderQuotaConfig:
        config = self._configs.get(provider)
        if config is None:
            raise KeyError(f"No quota config registered for provider '{provider}'")
        return config

    def _get_state(self, provider: ProviderName, now: datetime) -> _ProviderState:
        state = self._states.get(provider)
        minute_start = _floor_minute(now)
        day_start = _floor_day(now)
        if state is None:
            state = _ProviderState(
                minute=_WindowBucket(window_start=minute_start),
                day=_WindowBucket(window_start=day_start),
            )
            self._states[provider] = state
            return state

        if state.minute.window_start != minute_start:
            state.minute = _WindowBucket(window_start=minute_start)
        if state.day.window_start != day_start:
            state.day = _WindowBucket(window_start=day_start)

        if (
            state.circuit_state == "OPEN"
            and state.cooldown_until is not None
            and now >= state.cooldown_until
        ):
            state.circuit_state = "HALF_OPEN"
            state.cooldown_until = None
            state.probe_in_flight = False
        return state

    def acquire(self, provider: ProviderName) -> bool:
        """Reserve one call against minute/day buckets if circuit permits.

        Returns ``False`` when quota is exhausted, circuit is ``OPEN``, or a
        ``HALF_OPEN`` probe is already active.
        """
        config = self._get_config(provider)
        now = self._clock()
        state = self._get_state(provider, now)

        if state.circuit_state == "OPEN":
            return False
        if state.circuit_state == "HALF_OPEN" and state.probe_in_flight:
            return False
        if state.minute.used >= config.minute_limit or state.day.used >= config.day_limit:
            return False

        state.minute.used += 1
        state.day.used += 1
        if state.circuit_state == "HALF_OPEN":
            state.probe_in_flight = True
        return True

    def record_success(self, provider: ProviderName) -> None:
        now = self._clock()
        state = self._get_state(provider, now)
        state.consecutive_errors = 0
        state.circuit_state = "CLOSED"
        state.cooldown_until = None
        state.probe_in_flight = False

    def record_failure(
        self,
        provider: ProviderName,
        *,
        status_code: int | None = None,
    ) -> None:
        """Record a retryable upstream error (429, 5xx, or network failure)."""
        config = self._get_config(provider)
        now = self._clock()
        state = self._get_state(provider, now)

        # Ignore non-retryable client errors such as 400/404 for circuit health.
        if status_code is not None and 400 <= status_code < 500 and status_code != 429:
            state.probe_in_flight = False
            return

        state.consecutive_errors += 1
        state.probe_in_flight = False
        if state.circuit_state == "HALF_OPEN" or state.consecutive_errors >= config.error_threshold:
            state.circuit_state = "OPEN"
            state.cooldown_until = now + timedelta(seconds=config.cooldown_seconds)

    def get_status(
        self,
        provider: ProviderName,
        window: QuotaWindow = "DAY",
    ) -> ProviderQuotaStatus:
        config = self._get_config(provider)
        now = self._clock()
        state = self._get_state(provider, now)

        if window == "MINUTE":
            limit = config.minute_limit
            used = min(state.minute.used, limit)
            reset_at = state.minute.window_start + timedelta(minutes=1)
        else:
            limit = config.day_limit
            used = min(state.day.used, limit)
            reset_at = state.day.window_start + timedelta(days=1)

        return ProviderQuotaStatus(
            provider=provider,
            window=window,
            limit=limit,
            used=used,
            remaining=limit - used,
            reset_at=reset_at,
            circuit_state=state.circuit_state,
            cooldown_until=state.cooldown_until,
            consecutive_errors=state.consecutive_errors,
        )

    def all_statuses(self) -> list[ProviderQuotaStatus]:
        statuses: list[ProviderQuotaStatus] = []
        for provider in self._configs:
            statuses.append(self.get_status(provider, "DAY"))
            statuses.append(self.get_status(provider, "MINUTE"))
        return statuses

    def reset(self) -> None:
        self._states.clear()
