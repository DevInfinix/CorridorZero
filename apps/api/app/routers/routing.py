from __future__ import annotations

from datetime import datetime
from functools import lru_cache
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field, field_validator

from app.schemas.cache_quota import CachedProviderResponse, ProviderQuotaStatus
from app.schemas.city_pack import CityPack, HospitalSpecialty
from app.schemas.geo import DataProvenance, GeoJsonPoint, LngLat, StrictModel
from app.schemas.readiness import ConfidenceTier, HospitalReadiness
from app.schemas.triage import AcuityLevel
from app.seed import DEFAULT_CITY_PACK_PATH
from app.services.routing import (
    FloodPenaltyResult,
    FloodZoneInput,
    RoutingEngine,
    WeatherSnapshot,
    evaluate_flood_penalties,
)
from app.services.ttdc import HospitalCandidate, rank_hospitals

router = APIRouter(prefix="/v1/routing", tags=["routing"])

_default_engine = RoutingEngine()


def get_routing_engine() -> RoutingEngine:
    return _default_engine


@lru_cache(maxsize=2)
def _load_city_pack(city_id: str) -> CityPack | None:
    if city_id != "mumbai":
        return None
    if not DEFAULT_CITY_PACK_PATH.exists():
        return None
    return CityPack.model_validate_json(DEFAULT_CITY_PACK_PATH.read_text(encoding="utf-8"))


class HospitalCandidateInput(StrictModel):
    hospital_id: str = Field(min_length=1, max_length=128)
    location: GeoJsonPoint
    specialties: list[HospitalSpecialty] = Field(min_length=1)
    data_provenance: DataProvenance = "VERIFIED_PUBLIC"
    available_icu_beds: int | None = Field(default=None, ge=0)
    bay_prep_seconds: int | None = Field(default=None, ge=0)
    has_emergency_dept: bool | None = None


class RoutingRankRequest(StrictModel):
    city_id: str = Field(default="mumbai", min_length=1, max_length=64)
    origin: GeoJsonPoint
    required_capabilities: list[HospitalSpecialty] = Field(min_length=1)
    acuity: AcuityLevel = "ESI_1"
    candidates: list[HospitalCandidateInput] | None = None
    flood_zones: list[FloodZoneInput] | None = None
    rainfall_mm_hr: float | None = Field(default=None, ge=0.0)
    include_weather: bool = True
    limit: int = Field(default=10, ge=1, le=50)


class RankedHospitalItem(StrictModel):
    readiness: HospitalReadiness
    route_provider_tier: Literal[1, 2, 3, 4]
    distance_meters: int = Field(ge=0)
    traffic_delay_seconds: int = Field(ge=0)
    flood_penalties: FloodPenaltyResult
    cache_meta: CachedProviderResponse | None = None
    fallback_reasons: list[str]


class RoutingRankResponse(StrictModel):
    city_id: str
    active_route_provider: str
    active_route_tier: Literal[1, 2, 3, 4]
    confidence_tier: ConfidenceTier
    data_provenance: DataProvenance
    ranked_hospitals: list[RankedHospitalItem]
    weather: WeatherSnapshot | None = None
    computed_at: datetime
    data_notice: str
    override_allowed: Literal[True] = True


class FloodPenaltyRequest(StrictModel):
    city_id: str = Field(default="mumbai", min_length=1, max_length=64)
    route_coordinates: list[LngLat] = Field(min_length=1)
    flood_zones: list[FloodZoneInput] | None = None
    rainfall_mm_hr: float = Field(default=0.0, ge=0.0)

    @field_validator("route_coordinates")
    @classmethod
    def check_coords(cls, coords: list[LngLat]) -> list[LngLat]:
        for lng, lat in coords:
            if not (-180.0 <= lng <= 180.0) or not (-90.0 <= lat <= 90.0):
                raise ValueError(f"coordinate out of WGS84 range: ({lng}, {lat})")
        return coords


class FloodPenaltyResponse(StrictModel):
    city_id: str
    result: FloodPenaltyResult
    evaluated_zones_count: int = Field(ge=0)
    data_provenance: DataProvenance


class RoutingHealthResponse(StrictModel):
    status: Literal["ok", "degraded"]
    cache_entries: int = Field(ge=0)
    providers: list[ProviderQuotaStatus]


def _flood_zones_from_pack(pack: CityPack) -> list[FloodZoneInput]:
    return [
        FloodZoneInput(
            id=zone.id,
            name=zone.name,
            severity_tier=zone.severity_tier,
            default_penalty_seconds=zone.default_penalty_seconds,
            geometry=zone.geometry,
            seasonal_active=True,
        )
        for zone in pack.flood_zones
    ]


@router.post("/rank", response_model=RoutingRankResponse)
async def rank_corridor_hospitals(
    payload: RoutingRankRequest,
    engine: Annotated[RoutingEngine, Depends(get_routing_engine)],
) -> RoutingRankResponse:
    pack: CityPack | None = None
    if payload.candidates is None or payload.flood_zones is None:
        pack = _load_city_pack(payload.city_id)
        if pack is None and payload.candidates is None:
            raise HTTPException(
                status_code=404,
                detail=f"City pack '{payload.city_id}' not found; supply candidates inline",
            )

    if payload.candidates is not None:
        candidates = [
            HospitalCandidate(
                hospital_id=c.hospital_id,
                location=c.location,
                specialties=c.specialties,
                data_provenance=c.data_provenance,
                available_icu_beds=c.available_icu_beds,
                bay_prep_seconds=c.bay_prep_seconds,
                has_emergency_dept=c.has_emergency_dept,
            )
            for c in payload.candidates
        ]
        used_static_pack_beds = any(c.available_icu_beds is None for c in candidates)
    else:
        assert pack is not None
        candidates = [
            HospitalCandidate(
                hospital_id=h.id,
                location=h.location,
                specialties=h.specialties,
                data_provenance=h.data_provenance,
                available_icu_beds=None,
                has_emergency_dept=h.has_emergency_dept,
            )
            for h in pack.hospitals
        ]
        used_static_pack_beds = True

    if payload.flood_zones is not None:
        flood_zones = payload.flood_zones
    elif pack is not None:
        flood_zones = _flood_zones_from_pack(pack)
    else:
        flood_zones = []

    weather: WeatherSnapshot | None = None
    if payload.include_weather:
        weather = await engine.get_weather(payload.origin.coordinates)

    rainfall = (
        payload.rainfall_mm_hr
        if payload.rainfall_mm_hr is not None
        else (max(weather.precipitation_mm_hr, weather.rain_mm_hr) if weather is not None else 0.0)
    )

    ranking = await rank_hospitals(
        origin=payload.origin,
        candidates=candidates,
        required_capabilities=payload.required_capabilities,
        acuity=payload.acuity,
        flood_zones=flood_zones,
        routing_engine=engine,
        rainfall_mm_hr=rainfall,
    )

    limited = ranking.entries[: payload.limit]
    if limited:
        primary = limited[0]
        active_provider = primary.route.provider
        active_tier = primary.route.tier
        confidence_tier = primary.readiness.confidence_tier
        data_provenance = primary.readiness.data_provenance
    else:
        active_provider = "haversine_fallback"
        active_tier = 4
        confidence_tier = "DEGRADED"
        data_provenance = "SIMULATION"

    notice = (
        "Static City Pack hospital records do not include live ICU bed counts; "
        "uncertainty buffer increased until paired with a live bed feed."
        if used_static_pack_beds
        else "Hospital capacity counts reflect caller-supplied operational feed."
    )

    return RoutingRankResponse(
        city_id=payload.city_id,
        active_route_provider=active_provider,
        active_route_tier=active_tier,
        confidence_tier=confidence_tier,
        data_provenance=data_provenance,
        ranked_hospitals=[
            RankedHospitalItem(
                readiness=entry.readiness,
                route_provider_tier=entry.route.tier,
                distance_meters=entry.route.distance_meters,
                traffic_delay_seconds=entry.route.traffic_delay_seconds,
                flood_penalties=entry.flood_penalties,
                cache_meta=entry.route.cache_meta,
                fallback_reasons=entry.route.fallback_reasons,
            )
            for entry in limited
        ],
        weather=weather,
        computed_at=ranking.computed_at,
        data_notice=notice,
    )


@router.post("/penalties", response_model=FloodPenaltyResponse)
def evaluate_route_penalties(payload: FloodPenaltyRequest) -> FloodPenaltyResponse:
    if payload.flood_zones is not None:
        flood_zones = payload.flood_zones
        provenance: DataProvenance = "SIMULATION"
    else:
        pack = _load_city_pack(payload.city_id)
        if pack is None:
            raise HTTPException(
                status_code=404,
                detail=f"City pack '{payload.city_id}' not found; supply flood_zones inline",
            )
        flood_zones = _flood_zones_from_pack(pack)
        provenance = pack.data_provenance

    result = evaluate_flood_penalties(
        payload.route_coordinates,
        flood_zones,
        rainfall_mm_hr=payload.rainfall_mm_hr,
    )
    return FloodPenaltyResponse(
        city_id=payload.city_id,
        result=result,
        evaluated_zones_count=len(flood_zones),
        data_provenance=provenance,
    )


@router.get("/health", response_model=RoutingHealthResponse)
def routing_health(
    engine: Annotated[RoutingEngine, Depends(get_routing_engine)],
) -> RoutingHealthResponse:
    statuses = engine.quota.all_statuses()
    any_open = any(
        s.provider in ("tomtom", "ors", "valhalla") and s.circuit_state == "OPEN" for s in statuses
    )
    return RoutingHealthResponse(
        status="degraded" if any_open else "ok",
        cache_entries=engine.cache.size,
        providers=statuses,
    )
