from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Literal

import httpx

from app.core.cache import SingleflightCache, make_route_cache_key, make_weather_cache_key
from app.core.config import has_api_key, settings
from app.core.quota import QuotaGuard
from app.schemas.cache_quota import CachedProviderResponse, CacheTier, ProviderName
from app.schemas.geo import DataProvenance, GeoJsonPolygon, LngLat, StrictModel
from app.schemas.readiness import ConfidenceTier

EARTH_RADIUS_METERS = 6_371_000.0
URBAN_CIRCUITY_FACTOR = 1.32
FALLBACK_SPEED_MPS = 28.0 / 3.6  # 28 km/h conservative urban ambulance average
CLOSED_FLOOD_ZONE_PENALTY_SECONDS = 10_000

ROUTE_TTL_TOMTOM_SECONDS = 120
ROUTE_STALE_TOMTOM_SECONDS = 900
ROUTE_TTL_ORS_SECONDS = 300
ROUTE_STALE_ORS_SECONDS = 1_800
ROUTE_TTL_VALHALLA_SECONDS = 300
ROUTE_STALE_VALHALLA_SECONDS = 1_800
WEATHER_TTL_SECONDS = 600
WEATHER_STALE_SECONDS = 3_600

FloodSeverity = Literal["moderate", "high", "critical", "closed"]

_DEFAULT_SEVERITY_PENALTIES: dict[FloodSeverity, int] = {
    "moderate": 300,
    "high": 600,
    "critical": 900,
    "closed": CLOSED_FLOOD_ZONE_PENALTY_SECONDS,
}


class FloodZoneInput(StrictModel):
    id: str
    name: str
    severity_tier: FloodSeverity
    default_penalty_seconds: int | None = None
    geometry: GeoJsonPolygon
    seasonal_active: bool = True


class FloodPenaltyHit(StrictModel):
    zone_id: str
    name: str
    severity_tier: FloodSeverity
    base_penalty_seconds: int
    effective_penalty_seconds: int


class FloodPenaltyResult(StrictModel):
    intersecting_flood_zone_ids: list[str]
    hits: list[FloodPenaltyHit]
    total_penalty_seconds: int
    has_closed_zone: bool
    has_severe_zone: bool
    rainfall_mm_hr: float
    rainfall_multiplier: float


class WeatherSnapshot(StrictModel):
    precipitation_mm_hr: float
    rain_mm_hr: float
    weather_code: int | None = None
    observed_at: datetime | None = None
    provider: Literal["open_meteo"] = "open_meteo"
    cache_tier: CacheTier
    confidence_tier: ConfidenceTier
    data_provenance: DataProvenance
    stale: bool
    cache_meta: CachedProviderResponse | None = None


@dataclass(slots=True, frozen=True)
class _RawRoute:
    duration_seconds: int
    distance_meters: int
    geometry: list[LngLat]
    traffic_delay_seconds: int = 0


@dataclass(slots=True, frozen=True)
class RouteEstimate:
    provider: str
    tier: Literal[1, 2, 3, 4]
    duration_seconds: int
    distance_meters: int
    geometry: list[LngLat]
    traffic_delay_seconds: int
    confidence_tier: ConfidenceTier
    data_provenance: DataProvenance
    cache_meta: CachedProviderResponse | None
    fallback_reasons: list[str]


class _ProviderUnavailableError(Exception):
    """Raised when an upstream provider is skipped, exhausted, or fails."""


def haversine_meters(a: LngLat, b: LngLat) -> float:
    """Great-circle distance between two RFC 7946 ``(lng, lat)`` points."""
    lng1, lat1 = map(math.radians, a)
    lng2, lat2 = map(math.radians, b)
    dlat = lat2 - lat1
    dlng = lng2 - lng1
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlng / 2) ** 2
    return 2.0 * EARTH_RADIUS_METERS * math.asin(math.sqrt(min(1.0, h)))


def _point_in_ring(point: LngLat, ring: Sequence[LngLat]) -> bool:
    x, y = point
    inside = False
    n = len(ring)
    for i in range(n - 1):
        x1, y1 = ring[i]
        x2, y2 = ring[i + 1]
        if (y1 > y) != (y2 > y):
            x_cross = (x2 - x1) * (y - y1) / (y2 - y1) + x1
            if x < x_cross:
                inside = not inside
    return inside


def _point_in_polygon(point: LngLat, polygon: GeoJsonPolygon) -> bool:
    rings = polygon.coordinates
    if not _point_in_ring(point, rings[0]):
        return False
    return not any(_point_in_ring(point, hole) for hole in rings[1:])


def _orientation(p: LngLat, q: LngLat, r: LngLat) -> int:
    val = (q[1] - p[1]) * (r[0] - q[0]) - (q[0] - p[0]) * (r[1] - q[1])
    if abs(val) < 1e-12:
        return 0
    return 1 if val > 0 else 2


def _on_segment(p: LngLat, q: LngLat, r: LngLat) -> bool:
    eps = 1e-12
    return (
        min(p[0], r[0]) - eps <= q[0] <= max(p[0], r[0]) + eps
        and min(p[1], r[1]) - eps <= q[1] <= max(p[1], r[1]) + eps
    )


def _segments_intersect(a1: LngLat, a2: LngLat, b1: LngLat, b2: LngLat) -> bool:
    o1 = _orientation(a1, a2, b1)
    o2 = _orientation(a1, a2, b2)
    o3 = _orientation(b1, b2, a1)
    o4 = _orientation(b1, b2, a2)
    if o1 != o2 and o3 != o4:
        return True
    if o1 == 0 and _on_segment(a1, b1, a2):
        return True
    if o2 == 0 and _on_segment(a1, b2, a2):
        return True
    if o3 == 0 and _on_segment(b1, a1, b2):
        return True
    return o4 == 0 and _on_segment(b1, a2, b2)


def route_intersects_polygon(route_coords: Sequence[LngLat], polygon: GeoJsonPolygon) -> bool:
    """Return True if any vertex or segment of ``route_coords`` intersects ``polygon``."""
    if not route_coords:
        return False
    if any(_point_in_polygon(pt, polygon) for pt in route_coords):
        return True
    for i in range(len(route_coords) - 1):
        a1, a2 = route_coords[i], route_coords[i + 1]
        for ring in polygon.coordinates:
            for j in range(len(ring) - 1):
                if _segments_intersect(a1, a2, ring[j], ring[j + 1]):
                    return True
    return False


def rainfall_penalty_multiplier(rainfall_mm_hr: float) -> float:
    """Scale monsoon flood delays conservatively using hourly precipitation."""
    if rainfall_mm_hr >= 30.0:
        return 1.6
    if rainfall_mm_hr >= 10.0:
        return 1.35
    if rainfall_mm_hr >= 2.5:
        return 1.15
    return 1.0


def evaluate_flood_penalties(
    route_coords: Sequence[LngLat],
    flood_zones: Sequence[FloodZoneInput],
    *,
    rainfall_mm_hr: float = 0.0,
) -> FloodPenaltyResult:
    """Compute cumulative monsoon flood penalties for a route polyline."""
    rain = max(0.0, rainfall_mm_hr)
    multiplier = rainfall_penalty_multiplier(rain)
    hits: list[FloodPenaltyHit] = []
    zone_ids: list[str] = []
    total_penalty = 0
    has_closed = False
    has_severe = False

    for zone in flood_zones:
        if not zone.seasonal_active:
            continue
        if not route_intersects_polygon(route_coords, zone.geometry):
            continue
        base = (
            zone.default_penalty_seconds
            if zone.default_penalty_seconds is not None
            else _DEFAULT_SEVERITY_PENALTIES[zone.severity_tier]
        )
        if zone.severity_tier == "closed":
            effective = max(CLOSED_FLOOD_ZONE_PENALTY_SECONDS, round(base * multiplier))
            has_closed = True
            has_severe = True
        else:
            effective = round(base * multiplier)
            if zone.severity_tier in ("high", "critical"):
                has_severe = True
        zone_ids.append(zone.id)
        total_penalty += effective
        hits.append(
            FloodPenaltyHit(
                zone_id=zone.id,
                name=zone.name,
                severity_tier=zone.severity_tier,
                base_penalty_seconds=base,
                effective_penalty_seconds=effective,
            )
        )

    return FloodPenaltyResult(
        intersecting_flood_zone_ids=zone_ids,
        hits=hits,
        total_penalty_seconds=total_penalty,
        has_closed_zone=has_closed,
        has_severe_zone=has_severe,
        rainfall_mm_hr=rain,
        rainfall_multiplier=multiplier,
    )


def _decode_polyline(encoded: str, precision: int = 6) -> list[LngLat]:
    """Decode an encoded polyline (Valhalla uses precision 6) into ``(lng, lat)`` pairs."""
    coords: list[LngLat] = []
    index = 0
    lat = 0
    lng = 0
    factor = float(10**precision)
    length = len(encoded)

    while index < length:
        for is_lng in (False, True):
            shift = 0
            result = 0
            while index < length:
                byte = ord(encoded[index]) - 63
                index += 1
                result |= (byte & 0x1F) << shift
                shift += 5
                if byte < 0x20:
                    break
            delta = ~(result >> 1) if (result & 1) else (result >> 1)
            if is_lng:
                lng += delta
            else:
                lat += delta
        coords.append((lng / factor, lat / factor))
    return coords


def _parse_tomtom_route(payload: dict[str, Any], origin: LngLat, dest: LngLat) -> _RawRoute:
    routes = payload.get("routes")
    if not isinstance(routes, list) or not routes:
        raise _ProviderUnavailableError("tomtom_empty_routes")
    first = routes[0]
    summary = first.get("summary", {})
    duration = int(round(float(summary["travelTimeInSeconds"])))
    distance = int(round(float(summary["lengthInMeters"])))
    traffic_delay = int(round(float(summary.get("trafficDelayInSeconds", 0))))
    geometry: list[LngLat] = []
    for leg in first.get("legs", []):
        for pt in leg.get("points", []):
            geometry.append((float(pt["longitude"]), float(pt["latitude"])))
    if not geometry:
        geometry = [origin, dest]
    return _RawRoute(
        duration_seconds=max(0, duration),
        distance_meters=max(0, distance),
        geometry=geometry,
        traffic_delay_seconds=max(0, traffic_delay),
    )


def _parse_ors_route(payload: dict[str, Any], origin: LngLat, dest: LngLat) -> _RawRoute:
    features = payload.get("features")
    if not isinstance(features, list) or not features:
        raise _ProviderUnavailableError("ors_empty_features")
    feature = features[0]
    summary = feature.get("properties", {}).get("summary", {})
    duration = int(round(float(summary["duration"])))
    distance = int(round(float(summary["distance"])))
    raw_coords = feature.get("geometry", {}).get("coordinates", [])
    geometry: list[LngLat] = [(float(c[0]), float(c[1])) for c in raw_coords] or [origin, dest]
    return _RawRoute(
        duration_seconds=max(0, duration),
        distance_meters=max(0, distance),
        geometry=geometry,
    )


def _parse_valhalla_route(payload: dict[str, Any], origin: LngLat, dest: LngLat) -> _RawRoute:
    trip = payload.get("trip")
    if not isinstance(trip, dict):
        raise _ProviderUnavailableError("valhalla_missing_trip")
    summary = trip.get("summary", {})
    duration = int(round(float(summary["time"])))
    distance = int(round(float(summary["length"]) * 1000.0))
    geometry: list[LngLat] = []
    for leg in trip.get("legs", []):
        shape = leg.get("shape")
        if isinstance(shape, str) and shape:
            geometry.extend(_decode_polyline(shape, precision=6))
    if not geometry:
        geometry = [origin, dest]
    return _RawRoute(
        duration_seconds=max(0, duration),
        distance_meters=max(0, distance),
        geometry=geometry,
    )


class RoutingEngine:
    """Cached multi-tier emergency routing and Open-Meteo weather client."""

    def __init__(
        self,
        *,
        cache: SingleflightCache | None = None,
        quota: QuotaGuard | None = None,
        http_client: httpx.AsyncClient | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
        tomtom_api_key: str | None = None,
        ors_api_key: str | None = None,
        valhalla_url: str | None = None,
        open_meteo_base_url: str | None = None,
        timeout_seconds: float | None = None,
    ) -> None:
        self.cache = cache if cache is not None else SingleflightCache()
        self.quota = quota if quota is not None else QuotaGuard()
        self._http_client = http_client
        self._transport = transport
        self._tomtom_api_key = settings.tomtom_api_key if tomtom_api_key is None else tomtom_api_key
        self._ors_api_key = settings.ors_api_key if ors_api_key is None else ors_api_key
        self._valhalla_url = (
            settings.valhalla_url if valhalla_url is None else valhalla_url
        ).rstrip("/")
        self._open_meteo_base_url = (
            settings.open_meteo_base_url if open_meteo_base_url is None else open_meteo_base_url
        ).rstrip("/")
        self._timeout = (
            settings.routing_http_timeout_seconds if timeout_seconds is None else timeout_seconds
        )

    async def _request_json(
        self,
        provider: ProviderName,
        method: str,
        url: str,
        *,
        headers: dict[str, str] | None = None,
        params: dict[str, str | int | float] | None = None,
        json_body: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        if not self.quota.acquire(provider):
            raise _ProviderUnavailableError(f"{provider}_quota_or_circuit_open")

        owns_client = self._http_client is None
        client = (
            httpx.AsyncClient(transport=self._transport, timeout=self._timeout)
            if owns_client
            else self._http_client
        )
        assert client is not None
        try:
            response = await client.request(
                method,
                url,
                headers=headers,
                params=params,
                json=json_body,
            )
            if response.status_code >= 400:
                self.quota.record_failure(provider, status_code=response.status_code)
                raise _ProviderUnavailableError(f"{provider}_http_{response.status_code}")
            data = response.json()
            if not isinstance(data, dict):
                self.quota.record_failure(provider)
                raise _ProviderUnavailableError(f"{provider}_invalid_json")
        except _ProviderUnavailableError:
            raise
        except (httpx.HTTPError, ValueError) as exc:
            self.quota.record_failure(provider)
            raise _ProviderUnavailableError(f"{provider}_request_error") from exc
        finally:
            if owns_client:
                await client.aclose()

        self.quota.record_success(provider)
        return data

    async def _fetch_tomtom(self, origin: LngLat, dest: LngLat) -> _RawRoute:
        orig_lng, orig_lat = origin
        dest_lng, dest_lat = dest
        url = (
            "https://api.tomtom.com/maps/orbis/routing/calculateRoute/"
            f"{orig_lat},{orig_lng}:{dest_lat},{dest_lng}/json"
        )
        data = await self._request_json(
            "tomtom",
            "GET",
            url,
            params={"apiVersion": 2, "traffic": "live", "key": self._tomtom_api_key},
        )
        return _parse_tomtom_route(data, origin, dest)

    async def _fetch_ors(self, origin: LngLat, dest: LngLat) -> _RawRoute:
        url = "https://api.openrouteservice.org/v2/directions/driving-car/geojson"
        data = await self._request_json(
            "ors",
            "POST",
            url,
            headers={"Authorization": self._ors_api_key},
            json_body={"coordinates": [[origin[0], origin[1]], [dest[0], dest[1]]]},
        )
        return _parse_ors_route(data, origin, dest)

    async def _fetch_valhalla(self, origin: LngLat, dest: LngLat) -> _RawRoute:
        url = f"{self._valhalla_url}/route"
        data = await self._request_json(
            "valhalla",
            "POST",
            url,
            json_body={
                "locations": [
                    {"lat": origin[1], "lon": origin[0]},
                    {"lat": dest[1], "lon": dest[0]},
                ],
                "costing": "auto",
                "units": "kilometers",
            },
        )
        return _parse_valhalla_route(data, origin, dest)

    async def get_route(self, origin: LngLat, dest: LngLat) -> RouteEstimate:
        """Fetch a route across Tier 1 TomTom -> Tier 2 ORS -> Tier 3 Valhalla -> Tier 4."""
        fallback_reasons: list[str] = []

        # Tier 1: TomTom Orbis Routing (live traffic)
        if has_api_key(self._tomtom_api_key):
            try:
                res = await self.cache.get_or_fetch(
                    make_route_cache_key("tomtom", origin, dest),
                    "tomtom",
                    lambda: self._fetch_tomtom(origin, dest),
                    ttl_seconds=ROUTE_TTL_TOMTOM_SECONDS,
                    stale_ttl_seconds=ROUTE_STALE_TOMTOM_SECONDS,
                    data_provenance="PARTNER_LIVE",
                )
                return RouteEstimate(
                    provider="tomtom",
                    tier=1,
                    duration_seconds=res.value.duration_seconds,
                    distance_meters=res.value.distance_meters,
                    geometry=res.value.geometry,
                    traffic_delay_seconds=res.value.traffic_delay_seconds,
                    confidence_tier=res.confidence_tier,
                    data_provenance=res.data_provenance,
                    cache_meta=res.to_metadata(self.quota.get_status("tomtom", "DAY")),
                    fallback_reasons=fallback_reasons,
                )
            except _ProviderUnavailableError as exc:
                fallback_reasons.append(str(exc))
        else:
            fallback_reasons.append("tomtom_unconfigured")

        # Tier 2: OpenRouteService
        if has_api_key(self._ors_api_key):
            try:
                res = await self.cache.get_or_fetch(
                    make_route_cache_key("ors", origin, dest),
                    "ors",
                    lambda: self._fetch_ors(origin, dest),
                    ttl_seconds=ROUTE_TTL_ORS_SECONDS,
                    stale_ttl_seconds=ROUTE_STALE_ORS_SECONDS,
                    data_provenance="VERIFIED_PUBLIC",
                )
                return RouteEstimate(
                    provider="ors",
                    tier=2,
                    duration_seconds=res.value.duration_seconds,
                    distance_meters=res.value.distance_meters,
                    geometry=res.value.geometry,
                    traffic_delay_seconds=res.value.traffic_delay_seconds,
                    confidence_tier=res.confidence_tier,
                    data_provenance=res.data_provenance,
                    cache_meta=res.to_metadata(self.quota.get_status("ors", "DAY")),
                    fallback_reasons=fallback_reasons,
                )
            except _ProviderUnavailableError as exc:
                fallback_reasons.append(str(exc))
        else:
            fallback_reasons.append("ors_unconfigured")

        # Tier 3: Public Valhalla (keyless)
        if self._valhalla_url:
            try:
                res = await self.cache.get_or_fetch(
                    make_route_cache_key("valhalla", origin, dest),
                    "valhalla",
                    lambda: self._fetch_valhalla(origin, dest),
                    ttl_seconds=ROUTE_TTL_VALHALLA_SECONDS,
                    stale_ttl_seconds=ROUTE_STALE_VALHALLA_SECONDS,
                    data_provenance="VERIFIED_PUBLIC",
                )
                return RouteEstimate(
                    provider="valhalla",
                    tier=3,
                    duration_seconds=res.value.duration_seconds,
                    distance_meters=res.value.distance_meters,
                    geometry=res.value.geometry,
                    traffic_delay_seconds=res.value.traffic_delay_seconds,
                    confidence_tier=res.confidence_tier,
                    data_provenance=res.data_provenance,
                    cache_meta=res.to_metadata(self.quota.get_status("valhalla", "DAY")),
                    fallback_reasons=fallback_reasons,
                )
            except _ProviderUnavailableError as exc:
                fallback_reasons.append(str(exc))
        else:
            fallback_reasons.append("valhalla_unconfigured")

        # Tier 4: Deterministic haversine/corridor offline baseline
        road_distance = round(haversine_meters(origin, dest) * URBAN_CIRCUITY_FACTOR)
        duration = max(60, round(road_distance / FALLBACK_SPEED_MPS))
        return RouteEstimate(
            provider="haversine_fallback",
            tier=4,
            duration_seconds=duration,
            distance_meters=road_distance,
            geometry=[origin, dest],
            traffic_delay_seconds=0,
            confidence_tier="DEGRADED",
            data_provenance="SIMULATION",
            cache_meta=None,
            fallback_reasons=fallback_reasons,
        )

    async def get_weather(self, point: LngLat) -> WeatherSnapshot:
        """Fetch current rainfall/precipitation from Open-Meteo with cache and singleflight."""
        cache_key = make_weather_cache_key(point)

        async def _fetch() -> dict[str, Any]:
            lng, lat = point
            return await self._request_json(
                "open_meteo",
                "GET",
                f"{self._open_meteo_base_url}/v1/forecast",
                params={
                    "latitude": round(lat, 3),
                    "longitude": round(lng, 3),
                    "current": "precipitation,rain,weather_code",
                    "timezone": "UTC",
                },
            )

        try:
            res = await self.cache.get_or_fetch(
                cache_key,
                "open_meteo",
                _fetch,
                ttl_seconds=WEATHER_TTL_SECONDS,
                stale_ttl_seconds=WEATHER_STALE_SECONDS,
                data_provenance="VERIFIED_PUBLIC",
            )
            current = res.value.get("current", {})
            observed_raw = current.get("time")
            observed_at: datetime | None = None
            if isinstance(observed_raw, str):
                try:
                    parsed = datetime.fromisoformat(observed_raw.replace("Z", "+00:00"))
                    observed_at = (
                        parsed if parsed.tzinfo is not None else parsed.replace(tzinfo=UTC)
                    )
                except ValueError:
                    observed_at = None
            return WeatherSnapshot(
                precipitation_mm_hr=max(0.0, float(current.get("precipitation", 0.0) or 0.0)),
                rain_mm_hr=max(0.0, float(current.get("rain", 0.0) or 0.0)),
                weather_code=(
                    int(current["weather_code"])
                    if current.get("weather_code") is not None
                    else None
                ),
                observed_at=observed_at,
                cache_tier=res.cache_tier,
                confidence_tier=res.confidence_tier,
                data_provenance=res.data_provenance,
                stale=res.stale,
                cache_meta=res.to_metadata(self.quota.get_status("open_meteo", "DAY")),
            )
        except _ProviderUnavailableError:
            return WeatherSnapshot(
                precipitation_mm_hr=0.0,
                rain_mm_hr=0.0,
                weather_code=None,
                observed_at=None,
                cache_tier="DEGRADED",
                confidence_tier="DEGRADED",
                data_provenance="SIMULATION",
                stale=True,
                cache_meta=None,
            )
