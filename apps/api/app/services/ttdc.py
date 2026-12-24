from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime

from app.schemas.city_pack import HospitalSpecialty
from app.schemas.geo import DataProvenance, GeoJsonPoint
from app.schemas.readiness import ConfidenceTier, HospitalReadiness, TtdcBreakdown
from app.schemas.triage import AcuityLevel
from app.services.routing import (
    FloodPenaltyResult,
    FloodZoneInput,
    RouteEstimate,
    RoutingEngine,
    evaluate_flood_penalties,
)

_ACUITY_BASE_PREP_SECONDS: dict[AcuityLevel, int] = {
    "ESI_1": 120,
    "ESI_2": 180,
    "ESI_3": 300,
    "ESI_4": 420,
}

_CAPABILITY_PREP_OVERHEAD_SECONDS: dict[str, int] = {
    "cath_lab": 180,
    "transplant": 180,
    "stroke": 120,
    "burns": 120,
    "trauma": 90,
    "cardiac": 90,
    "neuro": 90,
}

_CONFIDENCE_BUFFER_SECONDS: dict[ConfidenceTier, int] = {
    "LIVE": 60,
    "CACHED": 150,
    "FALLBACK": 300,
    "DEGRADED": 480,
}


@dataclass(slots=True, frozen=True)
class HospitalCandidate:
    hospital_id: str
    location: GeoJsonPoint
    specialties: list[HospitalSpecialty]
    data_provenance: DataProvenance
    available_icu_beds: int | None = None
    bay_prep_seconds: int | None = None
    has_emergency_dept: bool | None = None


@dataclass(slots=True, frozen=True)
class RankedHospitalEntry:
    readiness: HospitalReadiness
    route: RouteEstimate
    flood_penalties: FloodPenaltyResult


@dataclass(slots=True, frozen=True)
class TtdcRankingResult:
    entries: list[RankedHospitalEntry]
    computed_at: datetime


def compute_bay_prep_seconds(
    acuity: AcuityLevel,
    required_capabilities: Sequence[HospitalSpecialty],
    *,
    override_seconds: int | None = None,
) -> int:
    if override_seconds is not None:
        return max(0, override_seconds)
    base = _ACUITY_BASE_PREP_SECONDS[acuity]
    overhead = max(
        (_CAPABILITY_PREP_OVERHEAD_SECONDS.get(cap, 0) for cap in required_capabilities),
        default=0,
    )
    return base + overhead


def compute_uncertainty_buffer_seconds(
    confidence_tier: ConfidenceTier,
    *,
    has_severe_flood_zone: bool,
    bed_feed_unknown: bool,
) -> int:
    buffer_seconds = _CONFIDENCE_BUFFER_SECONDS[confidence_tier]
    if has_severe_flood_zone:
        buffer_seconds += 180
    if bed_feed_unknown:
        buffer_seconds += 120
    return buffer_seconds


def _is_eligible(
    candidate: HospitalCandidate,
    required_capabilities: Sequence[HospitalSpecialty],
) -> bool:
    if candidate.has_emergency_dept is False:
        return False
    if candidate.available_icu_beds is not None and candidate.available_icu_beds == 0:
        return False
    available_caps = set(candidate.specialties)
    return all(cap in available_caps for cap in required_capabilities)


def _combined_provenance(
    hospital_provenance: DataProvenance,
    route_provenance: DataProvenance,
) -> DataProvenance:
    if "SIMULATION" in (hospital_provenance, route_provenance):
        return "SIMULATION"
    if "VERIFIED_PUBLIC" in (hospital_provenance, route_provenance):
        return "VERIFIED_PUBLIC"
    return "PARTNER_LIVE"


def _build_breakdown(
    *,
    t_travel: int,
    t_flood: int,
    t_bay_prep: int,
    t_uncertainty: int,
) -> TtdcBreakdown:
    return TtdcBreakdown(
        t_travel_seconds=t_travel,
        t_flood_penalty_seconds=t_flood,
        t_bay_prep_seconds=t_bay_prep,
        t_uncertainty_buffer_seconds=t_uncertainty,
        ttdc_total_seconds=t_travel + t_flood + t_bay_prep + t_uncertainty,
    )


async def rank_hospitals(
    *,
    origin: GeoJsonPoint,
    candidates: Sequence[HospitalCandidate],
    required_capabilities: Sequence[HospitalSpecialty],
    acuity: AcuityLevel,
    flood_zones: Sequence[FloodZoneInput],
    routing_engine: RoutingEngine,
    rainfall_mm_hr: float = 0.0,
    computed_at: datetime | None = None,
) -> TtdcRankingResult:
    """Rank hospitals by Total Time to Definitive Care (TTDC) with human override kept open."""
    ts = datetime.now(UTC) if computed_at is None else computed_at
    raw_entries: list[
        tuple[bool, TtdcBreakdown, HospitalCandidate, RouteEstimate, FloodPenaltyResult]
    ] = []

    for candidate in candidates:
        route = await routing_engine.get_route(origin.coordinates, candidate.location.coordinates)
        flood_result = evaluate_flood_penalties(
            route.geometry,
            flood_zones,
            rainfall_mm_hr=rainfall_mm_hr,
        )
        t_bay_prep = compute_bay_prep_seconds(
            acuity,
            required_capabilities,
            override_seconds=candidate.bay_prep_seconds,
        )
        t_uncertainty = compute_uncertainty_buffer_seconds(
            route.confidence_tier,
            has_severe_flood_zone=flood_result.has_severe_zone,
            bed_feed_unknown=candidate.available_icu_beds is None,
        )
        breakdown = _build_breakdown(
            t_travel=route.duration_seconds,
            t_flood=flood_result.total_penalty_seconds,
            t_bay_prep=t_bay_prep,
            t_uncertainty=t_uncertainty,
        )
        eligible = _is_eligible(candidate, required_capabilities)
        raw_entries.append((eligible, breakdown, candidate, route, flood_result))

    raw_entries.sort(
        key=lambda item: (
            not item[0],
            item[1].ttdc_total_seconds,
            item[2].hospital_id,
        )
    )

    entries: list[RankedHospitalEntry] = []
    for rank, (eligible, breakdown, candidate, route, flood_result) in enumerate(
        raw_entries, start=1
    ):
        readiness = HospitalReadiness(
            hospital_id=candidate.hospital_id,
            rank=rank,
            eligible=eligible,
            confidence_tier=route.confidence_tier,
            data_provenance=_combined_provenance(
                candidate.data_provenance,
                route.data_provenance,
            ),
            available_icu_beds=candidate.available_icu_beds,
            ttdc=breakdown,
            intersecting_flood_zone_ids=flood_result.intersecting_flood_zone_ids,
            route_provider=route.provider,
            computed_at=ts,
            override_allowed=True,
        )
        entries.append(
            RankedHospitalEntry(
                readiness=readiness,
                route=route,
                flood_penalties=flood_result,
            )
        )

    return TtdcRankingResult(entries=entries, computed_at=ts)
