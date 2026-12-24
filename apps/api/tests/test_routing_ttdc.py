from __future__ import annotations

import asyncio
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from fastapi.testclient import TestClient

from app.core.cache import SingleflightCache, make_route_cache_key, make_weather_cache_key
from app.core.config import has_api_key
from app.core.quota import DEFAULT_QUOTA_CONFIGS, ProviderQuotaConfig, QuotaGuard
from app.main import app
from app.routers.routing import get_routing_engine
from app.schemas import CachedProviderResponse, GeoJsonPoint, GeoJsonPolygon, HospitalReadiness
from app.services.routing import (
    CLOSED_FLOOD_ZONE_PENALTY_SECONDS,
    FloodZoneInput,
    RoutingEngine,
    evaluate_flood_penalties,
    route_intersects_polygon,
)
from app.services.ttdc import HospitalCandidate, rank_hospitals


class _FakeClock:
    def __init__(self, start: datetime | None = None) -> None:
        self.now = start if start is not None else datetime(2026, 12, 24, 12, 0, 0, tzinfo=UTC)

    def __call__(self) -> datetime:
        return self.now

    def advance(self, seconds: int) -> None:
        self.now += timedelta(seconds=seconds)


def _encode_polyline6(coords: list[tuple[float, float]]) -> str:
    """Encode ``(lng, lat)`` points as Valhalla precision-6 polyline string."""
    out: list[str] = []
    prev_lat = 0
    prev_lng = 0
    for lng, lat in coords:
        ilat = round(lat * 1_000_000)
        ilng = round(lng * 1_000_000)
        for delta in (ilat - prev_lat, ilng - prev_lng):
            val = ~(delta << 1) if delta < 0 else (delta << 1)
            while val >= 0x20:
                out.append(chr((0x20 | (val & 0x1F)) + 63))
                val >>= 5
            out.append(chr(val + 63))
        prev_lat = ilat
        prev_lng = ilng
    return "".join(out)


def _ccw_box(min_lng: float, min_lat: float, max_lng: float, max_lat: float) -> GeoJsonPolygon:
    return GeoJsonPolygon(
        type="Polygon",
        coordinates=[
            [
                (min_lng, min_lat),
                (max_lng, min_lat),
                (max_lng, max_lat),
                (min_lng, max_lat),
                (min_lng, min_lat),
            ]
        ],
    )


def _tomtom_payload(duration_s: int = 420, distance_m: int = 5100) -> dict[str, Any]:
    return {
        "routes": [
            {
                "summary": {
                    "travelTimeInSeconds": duration_s,
                    "lengthInMeters": distance_m,
                    "trafficDelayInSeconds": 90,
                },
                "legs": [
                    {
                        "points": [
                            {"latitude": 19.01, "longitude": 72.84},
                            {"latitude": 19.03, "longitude": 72.86},
                        ]
                    }
                ],
            }
        ]
    }


def _ors_payload(duration_s: float = 480.0, distance_m: float = 5400.0) -> dict[str, Any]:
    return {
        "features": [
            {
                "properties": {"summary": {"duration": duration_s, "distance": distance_m}},
                "geometry": {"coordinates": [[72.84, 19.01], [72.86, 19.03]]},
            }
        ]
    }


def _valhalla_payload(duration_s: float = 510.0, distance_km: float = 5.6) -> dict[str, Any]:
    shape = _encode_polyline6([(72.84, 19.01), (72.85, 19.02), (72.86, 19.03)])
    return {
        "trip": {
            "summary": {"time": duration_s, "length": distance_km},
            "legs": [{"shape": shape}],
        }
    }


def _open_meteo_payload(precipitation: float = 14.2, rain: float = 12.8) -> dict[str, Any]:
    return {
        "current": {
            "time": "2026-12-24T12:00",
            "precipitation": precipitation,
            "rain": rain,
            "weather_code": 65,
        }
    }


def test_has_api_key_rejects_placeholders() -> None:
    assert has_api_key("") is False
    assert has_api_key("replace-me") is False
    assert has_api_key("replace-with-random-secret") is False
    assert has_api_key("live_key_123") is True


def test_quantized_cache_keys_coalesce_nearby_coordinates() -> None:
    key_a = make_route_cache_key("tomtom", (72.8411, 19.0121), (72.8612, 19.0412))
    key_b = make_route_cache_key("tomtom", (72.8414, 19.0124), (72.8614, 19.0411))
    assert key_a == key_b

    w_a = make_weather_cache_key((72.841, 19.012))
    w_b = make_weather_cache_key((72.844, 19.014))
    assert w_a == w_b


def test_singleflight_coalesces_10_concurrent_requests() -> None:
    async def _run() -> None:
        clock = _FakeClock()
        cache = SingleflightCache(clock=clock)
        calls = 0

        async def _fetcher() -> dict[str, int]:
            nonlocal calls
            calls += 1
            await asyncio.sleep(0.03)
            return {"duration": 420}

        results = await asyncio.gather(
            *[
                cache.get_or_fetch(
                    "route:tomtom:19.012:72.841:19.041:72.861",
                    "tomtom",
                    _fetcher,
                    ttl_seconds=120,
                    stale_ttl_seconds=600,
                    data_provenance="PARTNER_LIVE",
                )
                for _ in range(10)
            ]
        )

        assert calls == 1
        tiers = [r.cache_tier for r in results]
        assert tiers.count("LIVE") == 1
        assert tiers.count("SINGLEFLIGHT") == 9
        assert all(r.coalesced_waiters == 9 for r in results)

        # Next sequential call hits fresh cache without firing upstream again.
        cached = await cache.get_or_fetch(
            "route:tomtom:19.012:72.841:19.041:72.861",
            "tomtom",
            _fetcher,
            ttl_seconds=120,
            stale_ttl_seconds=600,
            data_provenance="PARTNER_LIVE",
        )
        assert calls == 1
        assert cached.cache_tier == "CACHE_FRESH"
        assert cached.confidence_tier == "CACHED"
        CachedProviderResponse.model_validate(cached.to_metadata())

    asyncio.run(_run())


def test_singleflight_shares_error_when_cache_is_cold() -> None:
    async def _run() -> None:
        cache = SingleflightCache()
        calls = 0

        async def _failing_fetcher() -> str:
            nonlocal calls
            calls += 1
            await asyncio.sleep(0.02)
            raise RuntimeError("upstream_down")

        outcomes = await asyncio.gather(
            *[
                cache.get_or_fetch(
                    "route:ors:19.000:72.800:19.010:72.810",
                    "ors",
                    _failing_fetcher,
                    ttl_seconds=60,
                    stale_ttl_seconds=300,
                    data_provenance="VERIFIED_PUBLIC",
                )
                for _ in range(5)
            ],
            return_exceptions=True,
        )
        assert calls == 1
        assert all(isinstance(o, RuntimeError) and str(o) == "upstream_down" for o in outcomes)

    asyncio.run(_run())


def test_cache_lru_eviction_and_stale_while_error() -> None:
    async def _run() -> None:
        clock = _FakeClock()
        cache = SingleflightCache(max_size=2, clock=clock)

        async def _val(x: int) -> int:
            return x

        await cache.get_or_fetch(
            "k1",
            "tomtom",
            lambda: _val(1),
            ttl_seconds=60,
            stale_ttl_seconds=300,
            data_provenance="PARTNER_LIVE",
        )
        await cache.get_or_fetch(
            "k2",
            "tomtom",
            lambda: _val(2),
            ttl_seconds=60,
            stale_ttl_seconds=300,
            data_provenance="PARTNER_LIVE",
        )
        # Touch k1 so k2 becomes least-recently-used.
        await cache.get_or_fetch(
            "k1",
            "tomtom",
            lambda: _val(99),
            ttl_seconds=60,
            stale_ttl_seconds=300,
            data_provenance="PARTNER_LIVE",
        )
        await cache.get_or_fetch(
            "k3",
            "tomtom",
            lambda: _val(3),
            ttl_seconds=60,
            stale_ttl_seconds=300,
            data_provenance="PARTNER_LIVE",
        )
        assert cache.size == 2

        # Expire k1 past fresh TTL but inside stale TTL window.
        clock.advance(120)

        async def _boom() -> int:
            raise RuntimeError("503")

        stale = await cache.get_or_fetch(
            "k1",
            "tomtom",
            _boom,
            ttl_seconds=60,
            stale_ttl_seconds=300,
            data_provenance="PARTNER_LIVE",
        )
        assert stale.value == 1
        assert stale.cache_tier == "CACHE_STALE"
        assert stale.confidence_tier == "FALLBACK"
        assert stale.stale is True
        meta = CachedProviderResponse.model_validate(stale.to_metadata())
        assert meta.stale is True

    asyncio.run(_run())


def test_quota_defaults_match_2026_free_tier_limits() -> None:
    assert DEFAULT_QUOTA_CONFIGS["tomtom"].day_limit == 650
    assert DEFAULT_QUOTA_CONFIGS["ors"].day_limit == 2000
    assert DEFAULT_QUOTA_CONFIGS["open_meteo"].day_limit == 10000
    assert DEFAULT_QUOTA_CONFIGS["open_meteo"].minute_limit == 600


def test_quota_exhaustion_and_circuit_breaker_recovery() -> None:
    clock = _FakeClock()
    guard = QuotaGuard(
        {
            "tomtom": ProviderQuotaConfig(
                minute_limit=2,
                day_limit=3,
                error_threshold=2,
                cooldown_seconds=60,
            )
        },
        clock=clock,
    )

    assert guard.acquire("tomtom") is True
    assert guard.acquire("tomtom") is True
    assert guard.acquire("tomtom") is False  # minute bucket exhausted
    min_status = guard.get_status("tomtom", "MINUTE")
    assert min_status.used == 2
    assert min_status.remaining == 0

    clock.advance(60)
    assert guard.acquire("tomtom") is True
    assert guard.acquire("tomtom") is False  # day bucket (3) exhausted
    day_status = guard.get_status("tomtom", "DAY")
    assert day_status.used == 3
    assert day_status.remaining == 0

    # Non-retryable 400 does not trip circuit breaker.
    guard.record_failure("tomtom", status_code=400)
    assert guard.get_status("tomtom", "DAY").circuit_state == "CLOSED"

    # Two consecutive 429/5xx errors trip breaker to OPEN.
    clock.advance(86_400)
    guard.record_failure("tomtom", status_code=429)
    assert guard.get_status("tomtom", "DAY").circuit_state == "CLOSED"
    guard.record_failure("tomtom", status_code=503)
    opened = guard.get_status("tomtom", "DAY")
    assert opened.circuit_state == "OPEN"
    assert opened.cooldown_until is not None
    assert guard.acquire("tomtom") is False

    # After cooldown expires, transitions to HALF_OPEN allowing exactly 1 probe.
    clock.advance(60)
    assert guard.get_status("tomtom", "DAY").circuit_state == "HALF_OPEN"
    assert guard.acquire("tomtom") is True
    assert guard.acquire("tomtom") is False  # probe already in flight

    # Probe failure re-opens circuit.
    guard.record_failure("tomtom", status_code=502)
    assert guard.get_status("tomtom", "DAY").circuit_state == "OPEN"

    # After second cooldown, probe success closes circuit.
    clock.advance(60)
    assert guard.acquire("tomtom") is True
    guard.record_success("tomtom")
    closed = guard.get_status("tomtom", "DAY")
    assert closed.circuit_state == "CLOSED"
    assert closed.consecutive_errors == 0
    assert closed.cooldown_until is None


def test_routing_full_fallback_chain_tomtom_ors_valhalla_offline() -> None:
    async def _run() -> None:
        origin = (72.84, 19.01)
        dest = (72.86, 19.03)
        calls: list[str] = []

        # 1. TomTom healthy -> Tier 1
        def _t1_handler(request: httpx.Request) -> httpx.Response:
            calls.append(request.url.host)
            assert "/maps/orbis/routing/calculateRoute/" in request.url.path
            return httpx.Response(200, json=_tomtom_payload(420, 5100))

        e1 = RoutingEngine(
            transport=httpx.MockTransport(_t1_handler),
            tomtom_api_key="tt-key",
            ors_api_key="ors-key",
        )
        r1 = await e1.get_route(origin, dest)
        assert (r1.provider, r1.tier, r1.duration_seconds, r1.confidence_tier) == (
            "tomtom",
            1,
            420,
            "LIVE",
        )
        assert r1.cache_meta is not None
        CachedProviderResponse.model_validate(r1.cache_meta)

        # 2. TomTom 429 -> ORS Tier 2
        def _t2_handler(request: httpx.Request) -> httpx.Response:
            calls.append(request.url.host)
            if "tomtom" in request.url.host:
                return httpx.Response(429, json={"error": "rate limited"})
            assert request.headers["Authorization"] == "ors-key"
            return httpx.Response(200, json=_ors_payload(480.0, 5400.0))

        e2 = RoutingEngine(
            transport=httpx.MockTransport(_t2_handler),
            tomtom_api_key="tt-key",
            ors_api_key="ors-key",
        )
        r2 = await e2.get_route(origin, dest)
        assert (r2.provider, r2.tier, r2.duration_seconds) == ("ors", 2, 480)
        assert "tomtom_http_429" in r2.fallback_reasons

        # 3. TomTom 503 + ORS 500 -> Valhalla Tier 3 (with polyline6 decoding)
        def _t3_handler(request: httpx.Request) -> httpx.Response:
            if "tomtom" in request.url.host:
                return httpx.Response(503)
            if "openrouteservice" in request.url.host:
                return httpx.Response(500)
            return httpx.Response(200, json=_valhalla_payload(510.0, 5.6))

        e3 = RoutingEngine(
            transport=httpx.MockTransport(_t3_handler),
            tomtom_api_key="tt-key",
            ors_api_key="ors-key",
            valhalla_url="https://valhalla.test",
        )
        r3 = await e3.get_route(origin, dest)
        assert (r3.provider, r3.tier, r3.duration_seconds, r3.distance_meters) == (
            "valhalla",
            3,
            510,
            5600,
        )
        assert len(r3.geometry) == 3
        assert abs(r3.geometry[0][0] - 72.84) < 1e-5
        assert abs(r3.geometry[0][1] - 19.01) < 1e-5

        # 4. All upstream failing -> Tier 4 deterministic haversine fallback
        def _t4_handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(503)

        e4 = RoutingEngine(
            transport=httpx.MockTransport(_t4_handler),
            tomtom_api_key="tt-key",
            ors_api_key="ors-key",
            valhalla_url="https://valhalla.test",
        )
        r4 = await e4.get_route(origin, dest)
        assert (r4.provider, r4.tier, r4.confidence_tier, r4.data_provenance) == (
            "haversine_fallback",
            4,
            "DEGRADED",
            "SIMULATION",
        )
        assert r4.duration_seconds >= 60
        assert r4.distance_meters > 0

    asyncio.run(_run())


def test_open_meteo_weather_caching_and_degraded_fallback() -> None:
    async def _run() -> None:
        calls = 0

        def _ok_handler(request: httpx.Request) -> httpx.Response:
            nonlocal calls
            calls += 1
            assert request.url.path == "/v1/forecast"
            return httpx.Response(200, json=_open_meteo_payload(14.2, 12.8))

        engine = RoutingEngine(
            transport=httpx.MockTransport(_ok_handler),
            open_meteo_base_url="https://open-meteo.test",
        )
        w1 = await engine.get_weather((72.84, 19.01))
        w2 = await engine.get_weather((72.841, 19.011))
        assert calls == 1
        assert w1.precipitation_mm_hr == 14.2
        assert w1.cache_tier == "LIVE"
        assert w2.cache_tier == "CACHE_FRESH"

        down_engine = RoutingEngine(
            transport=httpx.MockTransport(lambda _: httpx.Response(502)),
            open_meteo_base_url="https://open-meteo.test",
        )
        w_down = await down_engine.get_weather((72.84, 19.01))
        assert w_down.cache_tier == "DEGRADED"
        assert w_down.confidence_tier == "DEGRADED"
        assert w_down.stale is True

    asyncio.run(_run())


def test_flood_polygon_geometry_holes_and_rainfall_penalties() -> None:
    zone_with_hole = GeoJsonPolygon(
        type="Polygon",
        coordinates=[
            [(0.0, 0.0), (10.0, 0.0), (10.0, 10.0), (0.0, 10.0), (0.0, 0.0)],
            [(3.0, 3.0), (3.0, 7.0), (7.0, 7.0), (7.0, 3.0), (3.0, 3.0)],
        ],
    )
    assert route_intersects_polygon([(5.0, 5.0)], zone_with_hole) is False
    assert route_intersects_polygon([(1.0, 1.0)], zone_with_hole) is True
    assert route_intersects_polygon([(-1.0, 5.0), (11.0, 5.0)], zone_with_hole) is True

    zones = [
        FloodZoneInput(
            id="hindmata",
            name="Hindmata Waterlogging",
            severity_tier="critical",
            default_penalty_seconds=900,
            geometry=_ccw_box(72.84, 19.015, 72.85, 19.025),
        ),
        FloodZoneInput(
            id="milan-closed",
            name="Milan Subway Closed",
            severity_tier="closed",
            default_penalty_seconds=600,
            geometry=_ccw_box(72.83, 19.08, 72.845, 19.095),
        ),
        FloodZoneInput(
            id="inactive-zone",
            name="Seasonal Inactive",
            severity_tier="high",
            default_penalty_seconds=600,
            geometry=_ccw_box(72.84, 19.015, 72.85, 19.025),
            seasonal_active=False,
        ),
    ]

    dry = evaluate_flood_penalties([(72.835, 19.02), (72.855, 19.02)], zones, rainfall_mm_hr=0.0)
    assert dry.intersecting_flood_zone_ids == ["hindmata"]
    assert dry.total_penalty_seconds == 900
    assert dry.rainfall_multiplier == 1.0
    assert dry.has_severe_zone is True
    assert dry.has_closed_zone is False

    heavy = evaluate_flood_penalties([(72.835, 19.02), (72.855, 19.02)], zones, rainfall_mm_hr=15.0)
    assert heavy.rainfall_multiplier == 1.35
    assert heavy.total_penalty_seconds == round(900 * 1.35)

    closed = evaluate_flood_penalties(
        [(72.825, 19.085), (72.85, 19.085)], zones, rainfall_mm_hr=0.0
    )
    assert closed.has_closed_zone is True
    assert closed.total_penalty_seconds >= CLOSED_FLOOD_ZONE_PENALTY_SECONDS


def test_ttdc_ranking_invariants_and_eligibility() -> None:
    async def _run() -> None:
        origin = GeoJsonPoint(type="Point", coordinates=(72.84, 19.01))
        flood_zone = FloodZoneInput(
            id="blocked-underpass",
            name="Blocked Underpass",
            severity_tier="closed",
            default_penalty_seconds=900,
            geometry=_ccw_box(72.842, 19.012, 72.848, 19.018),
        )

        # Closer hospital goes through closed flood zone; farther clear hospital wins Rank #1.
        candidates = [
            HospitalCandidate(
                hospital_id="closer-flooded",
                location=GeoJsonPoint(type="Point", coordinates=(72.85, 19.02)),
                specialties=["emergency", "icu", "cardiac"],
                data_provenance="PARTNER_LIVE",
                available_icu_beds=2,
            ),
            HospitalCandidate(
                hospital_id="farther-clear",
                location=GeoJsonPoint(type="Point", coordinates=(72.87, 19.00)),
                specialties=["emergency", "icu", "cardiac"],
                data_provenance="PARTNER_LIVE",
                available_icu_beds=3,
            ),
            HospitalCandidate(
                hospital_id="no-beds",
                location=GeoJsonPoint(type="Point", coordinates=(72.86, 19.00)),
                specialties=["emergency", "icu", "cardiac"],
                data_provenance="PARTNER_LIVE",
                available_icu_beds=0,
            ),
            HospitalCandidate(
                hospital_id="missing-cap",
                location=GeoJsonPoint(type="Point", coordinates=(72.865, 19.00)),
                specialties=["emergency", "icu"],
                data_provenance="PARTNER_LIVE",
                available_icu_beds=5,
            ),
        ]

        engine = RoutingEngine(
            transport=httpx.MockTransport(lambda _: httpx.Response(503)),
            tomtom_api_key="",
            ors_api_key="",
            valhalla_url="",
        )
        ranking = await rank_hospitals(
            origin=origin,
            candidates=candidates,
            required_capabilities=["emergency", "cardiac"],
            acuity="ESI_1",
            flood_zones=[flood_zone],
            routing_engine=engine,
        )

        assert [e.readiness.hospital_id for e in ranking.entries][:2] == [
            "farther-clear",
            "closer-flooded",
        ]
        assert ranking.entries[0].readiness.rank == 1
        assert ranking.entries[0].readiness.eligible is True
        assert ranking.entries[1].readiness.eligible is True
        assert ranking.entries[1].readiness.intersecting_flood_zone_ids == ["blocked-underpass"]

        by_id = {e.readiness.hospital_id: e.readiness for e in ranking.entries}
        assert by_id["no-beds"].eligible is False
        assert by_id["missing-cap"].eligible is False
        for item in ranking.entries:
            HospitalReadiness.model_validate(item.readiness)
            assert item.readiness.override_allowed is True
            b = item.readiness.ttdc
            assert b.ttdc_total_seconds == (
                b.t_travel_seconds
                + b.t_flood_penalty_seconds
                + b.t_bay_prep_seconds
                + b.t_uncertainty_buffer_seconds
            )

    asyncio.run(_run())


def test_routing_api_endpoints() -> None:
    def _mock_handler(request: httpx.Request) -> httpx.Response:
        if "open-meteo" in request.url.host:
            return httpx.Response(200, json=_open_meteo_payload(6.0, 5.5))
        return httpx.Response(200, json=_tomtom_payload(360, 4200))

    engine = RoutingEngine(
        transport=httpx.MockTransport(_mock_handler),
        tomtom_api_key="tt-key",
        open_meteo_base_url="https://open-meteo.test",
    )
    app.dependency_overrides[get_routing_engine] = lambda: engine
    try:
        client = TestClient(app)

        rank_resp = client.post(
            "/v1/routing/rank",
            json={
                "city_id": "mumbai",
                "origin": {"type": "Point", "coordinates": [72.841, 19.018]},
                "required_capabilities": ["emergency", "cardiac"],
                "acuity": "ESI_1",
                "limit": 3,
            },
        )
        assert rank_resp.status_code == 200
        body = rank_resp.json()
        assert body["active_route_provider"] == "tomtom"
        assert body["active_route_tier"] == 1
        assert body["override_allowed"] is True
        assert body["weather"]["precipitation_mm_hr"] == 6.0
        assert len(body["ranked_hospitals"]) == 3
        for item in body["ranked_hospitals"]:
            HospitalReadiness.model_validate(item["readiness"])

        # Extra PII fields rejected by StrictModel.
        pii_resp = client.post(
            "/v1/routing/rank",
            json={
                "city_id": "mumbai",
                "origin": {"type": "Point", "coordinates": [72.841, 19.018]},
                "required_capabilities": ["emergency"],
                "patient_name": "Should Be Rejected",
            },
        )
        assert pii_resp.status_code == 422

        # Unknown city pack without inline candidates returns 404.
        missing_resp = client.post(
            "/v1/routing/rank",
            json={
                "city_id": "unknown-city",
                "origin": {"type": "Point", "coordinates": [72.841, 19.018]},
                "required_capabilities": ["emergency"],
            },
        )
        assert missing_resp.status_code == 404

        # Penalty endpoint using Mumbai City Pack polygons.
        pen_resp = client.post(
            "/v1/routing/penalties",
            json={
                "city_id": "mumbai",
                "route_coordinates": [[72.835, 19.015], [72.86, 19.035]],
                "rainfall_mm_hr": 12.0,
            },
        )
        assert pen_resp.status_code == 200
        assert pen_resp.json()["evaluated_zones_count"] >= 1

        # Health endpoint returns quota telemetry matching ProviderQuotaStatus.
        health_resp = client.get("/v1/routing/health")
        assert health_resp.status_code == 200
        h_body = health_resp.json()
        assert h_body["status"] == "ok"
        assert h_body["cache_entries"] >= 1
        assert len(h_body["providers"]) == len(DEFAULT_QUOTA_CONFIGS) * 2

        # Tripping a routing provider circuit breaker flips health to degraded.
        for _ in range(3):
            engine.quota.record_failure("tomtom", status_code=503)
        degraded_resp = client.get("/v1/routing/health")
        assert degraded_resp.status_code == 200
        assert degraded_resp.json()["status"] == "degraded"
    finally:
        app.dependency_overrides.pop(get_routing_engine, None)
