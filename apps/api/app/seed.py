from __future__ import annotations

import argparse
import json
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.db.session import get_session_factory
from app.models.city_pack import (
    CityPackRecord,
    CorridorRecord,
    FloodZoneRecord,
    HospitalRecord,
)
from app.models.enums import BedClassEnum, BedLockStateEnum, DataProvenanceEnum
from app.models.operations import IcuBedRecord
from app.schemas.city_pack import CityPack
from app.schemas.geo import BoundingBox, GeoJsonPoint, GeoJsonPolygon

DEFAULT_CITY_PACK_PATH = Path(__file__).resolve().parents[3] / "data" / "city-packs" / "mumbai.json"

_SPECIALTY_TO_BED_CLASS: tuple[tuple[frozenset[str], BedClassEnum], ...] = (
    (frozenset({"cardiac", "cath_lab"}), BedClassEnum.ICU_CARDIAC),
    (frozenset({"neuro", "stroke"}), BedClassEnum.ICU_NEURO),
    (frozenset({"pediatric"}), BedClassEnum.ICU_PEDIATRIC),
    (frozenset({"trauma"}), BedClassEnum.ICU_TRAUMA),
    (frozenset({"burns"}), BedClassEnum.BURNS_UNIT),
)


@dataclass(frozen=True)
class SeedPayload:
    city_pack: dict[str, Any]
    hospitals: list[dict[str, Any]]
    flood_zones: list[dict[str, Any]]
    corridors: list[dict[str, Any]]
    icu_beds: list[dict[str, Any]]


@dataclass(frozen=True)
class SeedSummary:
    city_id: str
    city_packs: int
    hospitals: int
    flood_zones: int
    corridors: int
    icu_beds: int
    dry_run: bool


def point_to_ewkt(point: GeoJsonPoint) -> str:
    lng, lat = point.coordinates
    return f"SRID=4326;POINT({lng} {lat})"


def bbox_to_ewkt(bbox: BoundingBox) -> str:
    min_lng, min_lat, max_lng, max_lat = bbox
    ring = [
        f"{min_lng} {min_lat}",
        f"{max_lng} {min_lat}",
        f"{max_lng} {max_lat}",
        f"{min_lng} {max_lat}",
        f"{min_lng} {min_lat}",
    ]
    return f"SRID=4326;POLYGON(({', '.join(ring)}))"


def polygon_to_ewkt(polygon: GeoJsonPolygon) -> str:
    rings = [", ".join(f"{lng} {lat}" for lng, lat in ring) for ring in polygon.coordinates]
    inner = ", ".join(f"({r})" for r in rings)
    return f"SRID=4326;POLYGON({inner})"


def derive_baseline_bed_classes(
    specialties: Sequence[str], has_emergency_dept: bool | None
) -> list[BedClassEnum]:
    """Derive deterministic baseline simulation bed slots from verified specialties."""
    if has_emergency_dept is False:
        return []
    specialty_set = set(specialties)
    classes: list[BedClassEnum] = [BedClassEnum.ICU_GENERAL]
    for triggers, bed_class in _SPECIALTY_TO_BED_CLASS:
        if specialty_set & triggers:
            classes.append(bed_class)
    return classes


def load_city_pack(path: Path) -> CityPack:
    raw = json.loads(path.read_text(encoding="utf-8"))
    return CityPack.model_validate(raw)


def build_seed_payload(pack: CityPack) -> SeedPayload:
    city_pack_row: dict[str, Any] = {
        "id": pack.city_id,
        "slug": pack.city_id,
        "name": pack.city_name,
        "country": pack.country,
        "timezone": pack.timezone,
        "schema_version": pack.schema_version,
        "bbox": bbox_to_ewkt(pack.bbox),
        "bbox_coords": list(pack.bbox),
        "data_provenance": pack.data_provenance,
        "operational_status": pack.operational_status,
        "verified_at": pack.verified_at,
        "disclaimer": pack.disclaimer,
        "emergency_numbers": [e.model_dump(mode="json") for e in pack.emergency_numbers],
    }

    hospital_rows: list[dict[str, Any]] = []
    bed_rows: list[dict[str, Any]] = []
    for h in pack.hospitals:
        hospital_rows.append(
            {
                "id": h.id,
                "city_pack_id": pack.city_id,
                "name": h.name,
                "short_name": h.short_name,
                "ownership": h.ownership,
                "tier": h.tier,
                "ward_or_zone": h.ward_or_zone,
                "corridor_region": h.corridor_region,
                "address": h.address,
                "postal_code": h.postal_code,
                "location": point_to_ewkt(h.location),
                "phone_boardline": h.phone_boardline,
                "phone_emergency": h.phone_emergency,
                "phone_note": h.phone_note,
                "website": str(h.website) if h.website is not None else None,
                "image_url": None,
                "has_emergency_dept": h.has_emergency_dept,
                "specialties": list(h.specialties),
                "excluded_services": (
                    list(h.excluded_services) if h.excluded_services is not None else None
                ),
                "published_bed_capacity": h.published_bed_capacity,
                "published_bed_capacity_note": h.published_bed_capacity_note,
                "operational_state": h.operational_state,
                "data_provenance": h.data_provenance,
                "sources": [s.model_dump(mode="json") for s in h.sources],
            }
        )
        # Static City Packs never carry live ICU availability; label baseline slots SIMULATION.
        for bed_class in derive_baseline_bed_classes(h.specialties, h.has_emergency_dept):
            bed_id = f"{h.id}-{bed_class.value.lower().replace('_', '-')}-01"
            bed_rows.append(
                {
                    "id": bed_id,
                    "hospital_id": h.id,
                    "bed_class": bed_class.value,
                    "state": BedLockStateEnum.AVAILABLE.value,
                    "locked_by_transfer_id": None,
                    "lock_expires_at": None,
                    "version": 1,
                    "data_provenance": DataProvenanceEnum.SIMULATION.value,
                }
            )

    flood_zone_rows: list[dict[str, Any]] = [
        {
            "id": f.id,
            "city_pack_id": pack.city_id,
            "name": f.name,
            "hazard_type": f.hazard_type,
            "severity_tier": f.severity_tier,
            "default_penalty_seconds": f.default_penalty_seconds,
            "centroid": point_to_ewkt(f.centroid),
            "geometry": polygon_to_ewkt(f.geometry),
            "historical_note": f.historical_note,
            "elevation_m": None,
            "seasonal_active": True,
            "valid_until": None,
            "operational_state": f.operational_state,
            "data_provenance": f.data_provenance,
            "sources": [s.model_dump(mode="json") for s in f.sources],
        }
        for f in pack.flood_zones
    ]

    corridor_rows: list[dict[str, Any]] = [
        {
            "id": c.id,
            "city_pack_id": pack.city_id,
            "name": c.name,
            "road_class": c.road_class,
            "connects": c.connects,
            "reference_point": point_to_ewkt(c.reference_point),
            "geometry": None,
            "base_travel_seconds": None,
            "length_meters": None,
            "sources": [s.model_dump(mode="json") for s in c.sources],
        }
        for c in pack.corridors
    ]

    return SeedPayload(
        city_pack=city_pack_row,
        hospitals=hospital_rows,
        flood_zones=flood_zone_rows,
        corridors=corridor_rows,
        icu_beds=bed_rows,
    )


def _upsert_rows(session: Session, model: type[Any], rows: list[dict[str, Any]]) -> None:
    if not rows:
        return
    stmt = pg_insert(model).values(rows)
    update_cols = {
        key: stmt.excluded[key] for key in rows[0] if key != "id" and key != "created_at"
    }
    session.execute(stmt.on_conflict_do_update(index_elements=["id"], set_=update_cols))


def seed_city_pack(session: Session, pack: CityPack) -> SeedSummary:
    payload = build_seed_payload(pack)
    _upsert_rows(session, CityPackRecord, [payload.city_pack])
    _upsert_rows(session, HospitalRecord, payload.hospitals)
    _upsert_rows(session, FloodZoneRecord, payload.flood_zones)
    _upsert_rows(session, CorridorRecord, payload.corridors)

    if payload.icu_beds:
        # Preserve live bed lock state on repeated seed runs.
        bed_stmt = (
            pg_insert(IcuBedRecord)
            .values(payload.icu_beds)
            .on_conflict_do_nothing(index_elements=["id"])
        )
        session.execute(bed_stmt)

    session.commit()
    return SeedSummary(
        city_id=pack.city_id,
        city_packs=1,
        hospitals=len(payload.hospitals),
        flood_zones=len(payload.flood_zones),
        corridors=len(payload.corridors),
        icu_beds=len(payload.icu_beds),
        dry_run=False,
    )


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Seed a verified City Pack into Neon PostGIS.")
    parser.add_argument(
        "--city-pack",
        type=Path,
        default=DEFAULT_CITY_PACK_PATH,
        help="Path to City Pack JSON file (default: data/city-packs/mumbai.json).",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Validate City Pack and print upsert plan without connecting to a database.",
    )
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    pack = load_city_pack(args.city_pack)
    payload = build_seed_payload(pack)

    if args.dry_run:
        summary = SeedSummary(
            city_id=pack.city_id,
            city_packs=1,
            hospitals=len(payload.hospitals),
            flood_zones=len(payload.flood_zones),
            corridors=len(payload.corridors),
            icu_beds=len(payload.icu_beds),
            dry_run=True,
        )
        print(
            f"[dry-run] Validated city_pack={summary.city_id} "
            f"hospitals={summary.hospitals} flood_zones={summary.flood_zones} "
            f"corridors={summary.corridors} simulation_icu_beds={summary.icu_beds}"
        )
        return 0

    with get_session_factory()() as session:
        summary = seed_city_pack(session, pack)
    print(
        f"Seeded city_pack={summary.city_id} "
        f"hospitals={summary.hospitals} flood_zones={summary.flood_zones} "
        f"corridors={summary.corridors} simulation_icu_beds={summary.icu_beds}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
