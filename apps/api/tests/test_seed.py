from __future__ import annotations

from pathlib import Path
from typing import Any, cast

from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Session

from app.models.enums import DataProvenanceEnum
from app.schemas.geo import GeoJsonPoint, GeoJsonPolygon
from app.seed import (
    bbox_to_ewkt,
    build_seed_payload,
    derive_baseline_bed_classes,
    load_city_pack,
    main,
    point_to_ewkt,
    polygon_to_ewkt,
    seed_city_pack,
)

CITY_PACK_PATH = Path(__file__).resolve().parents[3] / "data" / "city-packs" / "mumbai.json"


class _CapturingSession:
    def __init__(self) -> None:
        self.executed_sql: list[str] = []
        self.commits: int = 0

    def execute(self, statement: Any) -> None:
        compiled = statement.compile(dialect=postgresql.dialect())
        self.executed_sql.append(str(compiled))

    def commit(self) -> None:
        self.commits += 1


def test_ewkt_geometry_helpers() -> None:
    point = GeoJsonPoint(type="Point", coordinates=(72.84218, 19.001551))
    assert point_to_ewkt(point) == "SRID=4326;POINT(72.84218 19.001551)"

    bbox_ewkt = bbox_to_ewkt((72.76, 18.88, 73.06, 19.3))
    assert bbox_ewkt == (
        "SRID=4326;POLYGON((72.76 18.88, 73.06 18.88, 73.06 19.3, 72.76 19.3, 72.76 18.88))"
    )

    polygon = GeoJsonPolygon(
        type="Polygon",
        coordinates=[
            [(0.0, 0.0), (10.0, 0.0), (10.0, 10.0), (0.0, 10.0), (0.0, 0.0)],
            [(2.0, 2.0), (2.0, 4.0), (4.0, 4.0), (4.0, 2.0), (2.0, 2.0)],
        ],
    )
    assert polygon_to_ewkt(polygon) == (
        "SRID=4326;POLYGON((0.0 0.0, 10.0 0.0, 10.0 10.0, 0.0 10.0, 0.0 0.0), "
        "(2.0 2.0, 2.0 4.0, 4.0 4.0, 4.0 2.0, 2.0 2.0))"
    )


def test_build_seed_payload_from_mumbai_pack() -> None:
    pack = load_city_pack(CITY_PACK_PATH)
    first = build_seed_payload(pack)
    second = build_seed_payload(pack)

    assert first.city_pack["id"] == "mumbai"
    assert first.city_pack["bbox"].startswith("SRID=4326;POLYGON(")
    assert len(first.hospitals) == 24
    assert len(first.flood_zones) == 8
    assert len(first.corridors) == 6
    assert len(first.icu_beds) > 0

    # Deterministic IDs and zero duplicates across repeated payload builds.
    for attr in ("hospitals", "flood_zones", "corridors", "icu_beds"):
        rows_1 = getattr(first, attr)
        rows_2 = getattr(second, attr)
        ids_1 = [row["id"] for row in rows_1]
        ids_2 = [row["id"] for row in rows_2]
        assert ids_1 == ids_2
        assert len(ids_1) == len(set(ids_1))

    assert all(row["location"].startswith("SRID=4326;POINT(") for row in first.hospitals)
    assert all(row["geometry"].startswith("SRID=4326;POLYGON(") for row in first.flood_zones)
    assert all(row["reference_point"].startswith("SRID=4326;POINT(") for row in first.corridors)
    assert all(
        row["data_provenance"] == DataProvenanceEnum.SIMULATION.value for row in first.icu_beds
    )


def test_derive_baseline_bed_classes_respects_emergency_flag() -> None:
    assert derive_baseline_bed_classes(["cardiac", "burns"], False) == []
    classes = derive_baseline_bed_classes(["emergency", "cardiac", "stroke", "trauma"], True)
    assert [c.value for c in classes] == [
        "ICU_GENERAL",
        "ICU_CARDIAC",
        "ICU_NEURO",
        "ICU_TRAUMA",
    ]


def test_seed_city_pack_uses_idempotent_upserts() -> None:
    pack = load_city_pack(CITY_PACK_PATH)
    fake_session = _CapturingSession()
    summary = seed_city_pack(cast(Session, fake_session), pack)

    assert summary.city_id == "mumbai"
    assert summary.dry_run is False
    assert fake_session.commits == 1
    assert len(fake_session.executed_sql) == 5

    # Static City Pack entities upsert cleanly on id conflict.
    for sql in fake_session.executed_sql[:4]:
        assert "ON CONFLICT (id) DO UPDATE SET" in sql

    # Baseline simulation beds must never overwrite live lock state on conflict.
    bed_sql = fake_session.executed_sql[4]
    assert "INSERT INTO icu_beds" in bed_sql
    assert "ON CONFLICT (id) DO NOTHING" in bed_sql


def test_seed_cli_dry_run_without_database(capsys: Any) -> None:
    exit_code = main(["--city-pack", str(CITY_PACK_PATH), "--dry-run"])
    out = capsys.readouterr().out
    assert exit_code == 0
    assert "[dry-run] Validated city_pack=mumbai" in out
    assert "hospitals=24" in out
    assert "flood_zones=8" in out
    assert "corridors=6" in out
    assert "simulation_icu_beds=" in out
