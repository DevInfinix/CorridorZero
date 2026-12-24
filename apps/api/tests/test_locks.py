from __future__ import annotations

import os
import sqlite3
import struct
import threading
from collections.abc import Generator
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from geoalchemy2 import WKBElement
from sqlalchemy import Engine, create_engine, event, select, text
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Session, sessionmaker

from app.db.session import get_db
from app.main import app
from app.models.enums import (
    ActorRoleEnum,
    BedClassEnum,
    BedLockStateEnum,
    TransferStatusEnum,
)
from app.models.operations import AuditLogRecord, BedLockEventRecord, IcuBedRecord, TransferRecord
from app.schemas.lock import BedLock, BedLockConflictFallback, BedLockRequest
from app.services.locks import (
    LOCK_TTL,
    _build_acquire_stmt,
    _build_expire_stmt,
    _extract_lon_lat,
    claim_bed_lock,
    confirm_bed_lock,
    expire_stale_locks,
    get_transfer_lock_state,
)

SQLITE_DDL = """
CREATE TABLE city_packs (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    country TEXT NOT NULL,
    state TEXT NOT NULL,
    timezone TEXT NOT NULL,
    bbox TEXT NOT NULL,
    emergency_numbers TEXT NOT NULL,
    verified_at TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE TABLE hospitals (
    id TEXT PRIMARY KEY,
    city_pack_id TEXT NOT NULL REFERENCES city_packs(id),
    name TEXT NOT NULL,
    short_name TEXT NOT NULL,
    ownership TEXT NOT NULL,
    tier TEXT NOT NULL,
    ward_or_zone TEXT NOT NULL,
    corridor_region TEXT NOT NULL,
    address TEXT NOT NULL,
    postal_code TEXT,
    location TEXT NOT NULL,
    phone_boardline TEXT,
    phone_emergency TEXT,
    phone_note TEXT,
    website TEXT,
    image_url TEXT,
    has_emergency_dept INTEGER,
    specialties TEXT NOT NULL,
    excluded_services TEXT,
    published_bed_capacity INTEGER,
    published_bed_capacity_note TEXT,
    operational_state TEXT NOT NULL,
    data_provenance TEXT NOT NULL,
    sources TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE TABLE transfers (
    id TEXT PRIMARY KEY,
    city_pack_id TEXT NOT NULL REFERENCES city_packs(id),
    acuity TEXT NOT NULL,
    age_band TEXT NOT NULL,
    required_capability TEXT NOT NULL,
    required_capabilities TEXT NOT NULL,
    chief_complaint_scrubbed TEXT NOT NULL,
    ambulance_unit_id TEXT,
    origin TEXT NOT NULL,
    selected_hospital_id TEXT REFERENCES hospitals(id),
    status TEXT NOT NULL,
    ttdc_total_seconds INTEGER,
    ttdc_breakdown TEXT,
    confidence_tier TEXT,
    route_provider TEXT,
    idempotency_key TEXT UNIQUE,
    handover_at TEXT,
    purge_after TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE TABLE icu_beds (
    id TEXT PRIMARY KEY,
    hospital_id TEXT NOT NULL REFERENCES hospitals(id),
    bed_class TEXT NOT NULL,
    state TEXT NOT NULL,
    locked_by_transfer_id TEXT REFERENCES transfers(id),
    lock_expires_at TEXT,
    version INTEGER NOT NULL CHECK (version >= 1),
    data_provenance TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE TABLE bed_lock_events (
    id TEXT PRIMARY KEY,
    bed_id TEXT NOT NULL REFERENCES icu_beds(id),
    transfer_id TEXT NOT NULL REFERENCES transfers(id),
    from_state TEXT NOT NULL,
    to_state TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE TABLE audit_logs (
    id TEXT PRIMARY KEY,
    actor_id TEXT,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    resource_type TEXT NOT NULL,
    resource_id TEXT NOT NULL,
    meta TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
);
"""


def _make_sqlite_engine(db_path: Path) -> Engine:
    engine = create_engine(
        f"sqlite:///{db_path}",
        connect_args={"check_same_thread": False, "timeout": 30},
        isolation_level=None,
        future=True,
    )

    @event.listens_for(engine, "connect")
    def _configure_sqlite(dbapi_conn: sqlite3.Connection, _record: Any) -> None:
        dbapi_conn.execute("PRAGMA foreign_keys=ON")
        dbapi_conn.create_function("AsEWKB", 1, lambda val: val)
        dbapi_conn.create_function("ST_GeomFromEWKT", 1, lambda val: val)

    @event.listens_for(engine, "begin")
    def _begin_immediate(conn: Any) -> None:
        # Simulate PostgreSQL write-serialization cleanly on SQLite file DBs.
        conn.exec_driver_sql("BEGIN IMMEDIATE")

    raw_conn = engine.raw_connection()
    try:
        raw_conn.driver_connection.executescript(SQLITE_DDL)  # type: ignore[union-attr]
        raw_conn.commit()
    finally:
        raw_conn.close()
    return engine


def _seed_fixture(engine: Engine) -> None:
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO city_packs "
                "(id, name, country, state, timezone, bbox, emergency_numbers, verified_at) "
                "VALUES ('mumbai', 'Mumbai', 'IN', 'MH', 'Asia/Kolkata', '[]', '[]', '2026-12-24')"
            )
        )
        # Origin at Lower Parel (72.8300, 19.0000)
        # hosp_a closest (72.8350, 19.0050), hosp_b Rank #2 (72.8500, 19.0200),
        # hosp_c Rank #3 (72.8800, 19.0700)
        hospitals = [
            ("hosp_a", "Alpha Hospital", "SRID=4326;POINT(72.8350 19.0050)"),
            ("hosp_b", "Beta Hospital", "SRID=4326;POINT(72.8500 19.0200)"),
            ("hosp_c", "Gamma Hospital", "SRID=4326;POINT(72.8800 19.0700)"),
        ]
        for hid, name, loc in hospitals:
            conn.execute(
                text(
                    "INSERT INTO hospitals "
                    "(id, city_pack_id, name, short_name, ownership, tier, ward_or_zone, "
                    "corridor_region, address, location, specialties, operational_state, "
                    "data_provenance, sources) VALUES "
                    "(:id, 'mumbai', :name, :name, 'public', 'tertiary', 'Ward A', 'central', "
                    "'Mumbai', :loc, '[]', 'simulation', 'SIMULATION', '[]')"
                ),
                {"id": hid, "name": name, "loc": loc},
            )
        for tid in ("tr_1", "tr_2", "tr_3"):
            conn.execute(
                text(
                    "INSERT INTO transfers "
                    "(id, city_pack_id, acuity, age_band, required_capability, "
                    "required_capabilities, chief_complaint_scrubbed, origin, status) VALUES "
                    "(:id, 'mumbai', 'ESI_1', 'ADULT', 'ICU_GENERAL', '[\"ICU_GENERAL\"]', "
                    "'Respiratory distress', 'SRID=4326;POINT(72.8300 19.0000)', 'TRIAGED')"
                ),
                {"id": tid},
            )
        beds = [
            ("bed_a1", "hosp_a", "ICU_GENERAL"),
            ("bed_b1", "hosp_b", "ICU_GENERAL"),
            ("bed_c1", "hosp_c", "ICU_GENERAL"),
        ]
        for bid, hid, bclass in beds:
            conn.execute(
                text(
                    "INSERT INTO icu_beds "
                    "(id, hospital_id, bed_class, state, version, data_provenance) VALUES "
                    "(:id, :hid, :bclass, 'AVAILABLE', 1, 'SIMULATION')"
                ),
                {"id": bid, "hid": hid, "bclass": bclass},
            )


@pytest.fixture()
def lock_env(
    tmp_path: Path,
) -> Generator[tuple[sessionmaker[Session], TestClient], None, None]:
    engine = _make_sqlite_engine(tmp_path / "locks.db")
    _seed_fixture(engine)
    factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False, class_=Session)

    def _override_db() -> Generator[Session, None, None]:
        db = factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_db
    try:
        yield factory, TestClient(app)
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_postgres_sql_uses_for_update_skip_locked() -> None:
    now = datetime(2026, 12, 24, 10, 0, tzinfo=UTC)
    acquire_sql = str(
        _build_acquire_stmt("hosp_a", BedClassEnum.ICU_GENERAL, now).compile(
            dialect=postgresql.dialect()
        )
    )
    assert "FOR UPDATE SKIP LOCKED" in acquire_sql
    assert "ORDER BY icu_beds.id" in acquire_sql
    assert "icu_beds.lock_expires_at <=" in acquire_sql
    assert "LIMIT" in acquire_sql

    expire_sql = str(_build_expire_stmt(now, 50).compile(dialect=postgresql.dialect()))
    assert "FOR UPDATE SKIP LOCKED" in expire_sql
    assert "icu_beds.lock_expires_at <=" in expire_sql


def test_extract_lon_lat_formats() -> None:
    ewkb_le = struct.pack("<BII2d", 1, 0x20000001, 4326, 72.84, 19.01)
    wkb_be = struct.pack(">BI2d", 0, 1, 72.85, 19.02)
    assert _extract_lon_lat(ewkb_le) == pytest.approx((72.84, 19.01))
    assert _extract_lon_lat(memoryview(wkb_be)) == pytest.approx((72.85, 19.02))
    assert _extract_lon_lat(ewkb_le.hex()) == pytest.approx((72.84, 19.01))
    assert _extract_lon_lat(WKBElement(ewkb_le, srid=4326)) == pytest.approx((72.84, 19.01))
    assert _extract_lon_lat("SRID=4326;POINT(72.8350 19.0050)") == pytest.approx((72.835, 19.005))
    assert _extract_lon_lat("INVALID") is None


def test_valid_fsm_lifecycle_and_audit_trail(
    lock_env: tuple[sessionmaker[Session], TestClient],
) -> None:
    factory, client = lock_env
    payload = {
        "transfer_id": "tr_1",
        "hospital_id": "hosp_a",
        "bed_class": "ICU_GENERAL",
        "allow_fallback": False,
        "idempotency_key": "idem-claim-0001",
    }

    # Claim
    r_claim = client.post(
        "/v1/transfers/tr_1/lock",
        json=payload,
        headers={"X-Actor-Role": "PARAMEDIC", "X-Actor-Id": "amb_14"},
    )
    assert r_claim.status_code == 200
    claimed = BedLock.model_validate(r_claim.json())
    assert claimed.bed_id == "bed_a1"
    assert claimed.state == "SOFT_LOCKED"
    assert claimed.locked_by_transfer_id == "tr_1"
    assert claimed.version == 2
    assert claimed.lock_expires_at is not None
    ttl_delta = claimed.lock_expires_at - datetime.now(UTC)
    assert timedelta(minutes=14) < ttl_delta <= LOCK_TTL + timedelta(seconds=5)

    # Idempotent replay returns same lock without bumping version
    r_replay = client.post("/v1/transfers/tr_1/lock", json=payload)
    assert r_replay.status_code == 200
    assert BedLock.model_validate(r_replay.json()).version == 2

    # Confirm
    r_confirm = client.post("/v1/transfers/tr_1/lock/confirm", json={"actor_role": "ER_DOCTOR"})
    assert r_confirm.status_code == 200
    confirmed = BedLock.model_validate(r_confirm.json())
    assert confirmed.state == "CONFIRMED"
    assert confirmed.lock_expires_at is None
    assert confirmed.version == 3

    # Double confirm rejected
    r_confirm_dup = client.post("/v1/transfers/tr_1/lock/confirm", json={})
    assert r_confirm_dup.status_code == 409

    # Release
    r_release = client.post("/v1/transfers/tr_1/lock/release", json={"reason": "Crew override"})
    assert r_release.status_code == 200
    released = BedLock.model_validate(r_release.json())
    assert released.state == "AVAILABLE"
    assert released.locked_by_transfer_id is None
    assert released.version == 4

    # Second release has no active lock
    assert client.post("/v1/transfers/tr_1/lock/release", json={}).status_code == 404

    # Check event history & audit logs
    r_state = client.get("/v1/transfers/tr_1/lock")
    assert r_state.status_code == 200
    body = r_state.json()
    assert body["lock"] is None
    assert [(ev["from_state"], ev["to_state"]) for ev in body["events"]] == [
        ("AVAILABLE", "SOFT_LOCKED"),
        ("SOFT_LOCKED", "CONFIRMED"),
        ("CONFIRMED", "RELEASED"),
        ("RELEASED", "AVAILABLE"),
    ]
    with factory() as db:
        actions = [row.action for row in db.execute(select(AuditLogRecord)).scalars().all()]
        assert sorted(actions) == ["bed_lock.claim", "bed_lock.confirm", "bed_lock.release"]
        transfer = db.get(TransferRecord, "tr_1")
        assert transfer is not None
        assert transfer.status == TransferStatusEnum.TRIAGED
        assert transfer.selected_hospital_id is None


def test_validation_errors(lock_env: tuple[sessionmaker[Session], TestClient]) -> None:
    _, client = lock_env
    # Mismatched path vs body transfer_id
    r_mismatch = client.post(
        "/v1/transfers/tr_1/lock",
        json={
            "transfer_id": "tr_2",
            "hospital_id": "hosp_a",
            "bed_class": "ICU_GENERAL",
            "idempotency_key": "idem-mismatch-1",
        },
    )
    assert r_mismatch.status_code == 422

    # Invalid X-Actor-Role header
    r_role = client.post(
        "/v1/transfers/tr_1/lock",
        json={
            "transfer_id": "tr_1",
            "hospital_id": "hosp_a",
            "bed_class": "ICU_GENERAL",
            "idempotency_key": "idem-badrole-01",
        },
        headers={"X-Actor-Role": "INVALID_ROLE"},
    )
    assert r_role.status_code == 422


def test_ttl_expiry_reclaim_sweep_and_on_read(
    lock_env: tuple[sessionmaker[Session], TestClient],
) -> None:
    factory, client = lock_env
    t0 = datetime(2026, 12, 24, 12, 0, tzinfo=UTC)

    with factory() as db:
        lock_1 = claim_bed_lock(
            db,
            BedLockRequest(
                transfer_id="tr_1",
                hospital_id="hosp_a",
                bed_class="ICU_GENERAL",
                idempotency_key="idem-ttl-00001",
            ),
            now=t0,
        )
        assert lock_1.state == "SOFT_LOCKED"

        # Before TTL expires, confirm fails? No, confirm succeeds only before expiry.
        # After TTL expires, reclaim immediately before periodic sweep runs:
        t_expired = t0 + LOCK_TTL + timedelta(seconds=1)
        lock_2 = claim_bed_lock(
            db,
            BedLockRequest(
                transfer_id="tr_2",
                hospital_id="hosp_a",
                bed_class="ICU_GENERAL",
                idempotency_key="idem-ttl-00002",
            ),
            now=t_expired,
        )
        assert lock_2.bed_id == "bed_a1"
        assert lock_2.locked_by_transfer_id == "tr_2"
        assert lock_2.version == 3
        tr1 = db.get(TransferRecord, "tr_1")
        assert tr1 is not None and tr1.status == TransferStatusEnum.EXPIRED

        # Expire sweep releases tr_2 once TTL elapses again and is idempotent.
        t_sweep = t_expired + LOCK_TTL + timedelta(seconds=1)
        released_ids, _ = expire_stale_locks(db, now=t_sweep)
        assert released_ids == ["bed_a1"]
        released_again, _ = expire_stale_locks(db, now=t_sweep)
        assert released_again == []

        # On-read expiry check + confirm rejection on expired lock
        claim_bed_lock(
            db,
            BedLockRequest(
                transfer_id="tr_3",
                hospital_id="hosp_b",
                bed_class="ICU_GENERAL",
                idempotency_key="idem-ttl-00003",
            ),
            now=t0,
        )
        lock_state, events, expired_on_read = get_transfer_lock_state(db, "tr_3", now=t_expired)
        assert lock_state is None
        assert expired_on_read is True
        assert [(e.from_state, e.to_state) for e in events] == [
            ("AVAILABLE", "SOFT_LOCKED"),
            ("SOFT_LOCKED", "EXPIRED"),
            ("EXPIRED", "AVAILABLE"),
        ]

        # Confirm on expired lock returns error and releases bed
        claim_bed_lock(
            db,
            BedLockRequest(
                transfer_id="tr_3",
                hospital_id="hosp_c",
                bed_class="ICU_GENERAL",
                idempotency_key="idem-ttl-00004",
            ),
            now=t0,
        )
        with pytest.raises(Exception, match="expired"):
            confirm_bed_lock(db, "tr_3", now=t_expired)
        bed_c1 = db.get(IcuBedRecord, "bed_c1")
        assert bed_c1 is not None and bed_c1.state == BedLockStateEnum.AVAILABLE

    # Endpoint smoke test for /v1/locks/expire
    r_expire = client.post("/v1/locks/expire")
    assert r_expire.status_code == 200
    assert r_expire.json()["expired_count"] == 0


def test_atomic_redirect_and_allow_fallback(
    lock_env: tuple[sessionmaker[Session], TestClient],
) -> None:
    _, client = lock_env

    # Claim hosp_a with tr_1
    r1 = client.post(
        "/v1/transfers/tr_1/lock",
        json={
            "transfer_id": "tr_1",
            "hospital_id": "hosp_a",
            "bed_class": "ICU_GENERAL",
            "idempotency_key": "idem-redir-0001",
        },
    )
    assert r1.status_code == 200

    # Auto-fallback claim by tr_2 on contended hosp_a lands on Rank #2 (hosp_b)
    r2 = client.post(
        "/v1/transfers/tr_2/lock",
        json={
            "transfer_id": "tr_2",
            "hospital_id": "hosp_a",
            "bed_class": "ICU_GENERAL",
            "allow_fallback": True,
            "idempotency_key": "idem-redir-0002",
        },
    )
    assert r2.status_code == 200
    lock_2 = BedLock.model_validate(r2.json())
    assert lock_2.hospital_id == "hosp_b"

    # Attempt to redirect tr_1 into full hosp_b -> rolls back, keeps hosp_a, suggests Rank #3
    r_redir_fail = client.post(
        "/v1/transfers/tr_1/redirect",
        json={"target_hospital_id": "hosp_b", "reason": "Try occupied hospital"},
    )
    assert r_redir_fail.status_code == 409
    fallback = BedLockConflictFallback.model_validate(r_redir_fail.json())
    assert fallback.reason == "CAPACITY_CLAIMED_CONCURRENTLY"
    assert fallback.requested_hospital_id == "hosp_b"
    assert fallback.fallback_hospital_id == "hosp_c"
    assert fallback.fallback_ttdc is not None

    still_held = client.get("/v1/transfers/tr_1/lock").json()["lock"]
    assert still_held is not None and still_held["hospital_id"] == "hosp_a"

    # Auto redirect tr_1 without explicit target picks Rank #3 (hosp_c) and releases hosp_a
    r_redir_ok = client.post("/v1/transfers/tr_1/redirect", json={"reason": "Flood detour"})
    assert r_redir_ok.status_code == 200
    redir_body = r_redir_ok.json()
    assert redir_body["previous_hospital_id"] == "hosp_a"
    assert redir_body["released_bed"]["state"] == "AVAILABLE"
    assert redir_body["locked_bed"]["hospital_id"] == "hosp_c"
    assert redir_body["locked_bed"]["state"] == "SOFT_LOCKED"
    assert redir_body["fallback_ttdc"] is not None


def test_concurrent_last_bed_claim_sqlite_barrier(
    lock_env: tuple[sessionmaker[Session], TestClient],
) -> None:
    """Two threads hit POST /v1/transfers/{id}/lock simultaneously on the last bed.

    SQLite uses BEGIN IMMEDIATE + optimistic version check in locks.py to serialize
    the race; PostgreSQL additionally enforces SELECT ... FOR UPDATE SKIP LOCKED.
    """
    factory, client = lock_env
    barrier = threading.Barrier(2)

    def _attempt(transfer_id: str, idem_key: str) -> tuple[int, dict[str, Any]]:
        barrier.wait(timeout=5)
        resp = client.post(
            f"/v1/transfers/{transfer_id}/lock",
            json={
                "transfer_id": transfer_id,
                "hospital_id": "hosp_a",
                "bed_class": "ICU_GENERAL",
                "allow_fallback": False,
                "idempotency_key": idem_key,
            },
        )
        return resp.status_code, resp.json()

    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [
            pool.submit(_attempt, "tr_1", "idem-race-0001"),
            pool.submit(_attempt, "tr_2", "idem-race-0002"),
        ]
        results = [f.result(timeout=15) for f in futures]

    statuses = sorted(code for code, _ in results)
    assert statuses == [200, 409]

    winner_body = next(body for code, body in results if code == 200)
    loser_body = next(body for code, body in results if code == 409)

    winner_lock = BedLock.model_validate(winner_body)
    assert winner_lock.bed_id == "bed_a1"
    assert winner_lock.state == "SOFT_LOCKED"

    conflict = BedLockConflictFallback.model_validate(loser_body)
    assert conflict.reason == "CAPACITY_CLAIMED_CONCURRENTLY"
    assert conflict.requested_hospital_id == "hosp_a"
    assert conflict.fallback_hospital_id == "hosp_b"
    assert conflict.fallback_ttdc is not None
    assert conflict.fallback_ttdc.ttdc_total_seconds > 0

    with factory() as db:
        claim_events = (
            db.execute(
                select(BedLockEventRecord).where(
                    BedLockEventRecord.bed_id == "bed_a1",
                    BedLockEventRecord.to_state == BedLockStateEnum.SOFT_LOCKED,
                )
            )
            .scalars()
            .all()
        )
        assert len(claim_events) == 1
        assert claim_events[0].transfer_id == winner_lock.locked_by_transfer_id


@pytest.mark.skipif(
    not os.getenv("DATABASE_URL"),
    reason="DATABASE_URL not set; live PostgreSQL FOR UPDATE SKIP LOCKED test skipped",
)
def test_postgres_concurrent_last_bed_claim() -> None:
    database_url = os.environ["DATABASE_URL"]
    engine = create_engine(database_url, pool_pre_ping=True, future=True)
    factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False, class_=Session)
    suffix = uuid4().hex[:8]
    city_id = f"test_city_{suffix}"
    h1, h2 = f"test_h1_{suffix}", f"test_h2_{suffix}"
    t1, t2 = f"test_t1_{suffix}", f"test_t2_{suffix}"
    b1, b2 = f"test_b1_{suffix}", f"test_b2_{suffix}"

    try:
        with engine.begin() as conn:
            conn.execute(
                text(
                    "INSERT INTO city_packs "
                    "(id, name, country, state, timezone, bbox, emergency_numbers, verified_at) "
                    "VALUES (:id, 'Test City', 'IN', 'MH', 'Asia/Kolkata', '[]'::jsonb, "
                    "'[]'::jsonb, '2026-12-24')"
                ),
                {"id": city_id},
            )
            for hid, wkt in (
                (h1, "SRID=4326;POINT(72.835 19.005)"),
                (h2, "SRID=4326;POINT(72.850 19.020)"),
            ):
                conn.execute(
                    text(
                        "INSERT INTO hospitals "
                        "(id, city_pack_id, name, short_name, ownership, tier, ward_or_zone, "
                        "corridor_region, address, location, specialties, operational_state, "
                        "data_provenance, sources) VALUES "
                        "(:id, :cid, 'Test', 'Test', 'public', 'tertiary', 'W', 'c', 'addr', "
                        "ST_GeomFromEWKT(:wkt), '[]'::jsonb, 'simulation', "
                        "'SIMULATION', '[]'::jsonb)"
                    ),
                    {"id": hid, "cid": city_id, "wkt": wkt},
                )
            for tid in (t1, t2):
                conn.execute(
                    text(
                        "INSERT INTO transfers "
                        "(id, city_pack_id, acuity, age_band, required_capability, "
                        "required_capabilities, chief_complaint_scrubbed, origin, status) VALUES "
                        "(:id, :cid, 'ESI_1', 'ADULT', 'ICU_GENERAL', '[\"ICU_GENERAL\"]'::jsonb, "
                        "'Test', ST_GeomFromEWKT('SRID=4326;POINT(72.830 19.000)'), 'TRIAGED')"
                    ),
                    {"id": tid, "cid": city_id},
                )
            for bid, hid in ((b1, h1), (b2, h2)):
                conn.execute(
                    text(
                        "INSERT INTO icu_beds "
                        "(id, hospital_id, bed_class, state, version, data_provenance) VALUES "
                        "(:bid, :hid, 'ICU_GENERAL', 'AVAILABLE', 1, 'SIMULATION')"
                    ),
                    {"bid": bid, "hid": hid},
                )

        barrier = threading.Barrier(2)

        def _claim(tid: str) -> str:
            with factory() as db:
                barrier.wait(timeout=10)
                try:
                    lock = claim_bed_lock(
                        db,
                        BedLockRequest(
                            transfer_id=tid,
                            hospital_id=h1,
                            bed_class="ICU_GENERAL",
                            idempotency_key=f"idem-pg-{tid}",
                        ),
                        actor_role=ActorRoleEnum.PARAMEDIC,
                    )
                    assert lock.bed_id == b1
                    return "WON"
                except Exception as exc:
                    assert getattr(exc, "fallback", None) is not None
                    assert exc.fallback.fallback_hospital_id == h2  # type: ignore[attr-defined]
                    return "CONFLICT"

        with ThreadPoolExecutor(max_workers=2) as pool:
            outcomes = sorted(pool.map(_claim, (t1, t2)))
        assert outcomes == ["CONFLICT", "WON"]
    finally:
        with engine.begin() as conn:
            conn.execute(
                text("DELETE FROM audit_logs WHERE resource_id IN (:b1, :b2)"),
                {"b1": b1, "b2": b2},
            )
            conn.execute(
                text("DELETE FROM bed_lock_events WHERE bed_id IN (:b1, :b2)"),
                {"b1": b1, "b2": b2},
            )
            conn.execute(text("DELETE FROM icu_beds WHERE id IN (:b1, :b2)"), {"b1": b1, "b2": b2})
            conn.execute(text("DELETE FROM transfers WHERE id IN (:t1, :t2)"), {"t1": t1, "t2": t2})
            conn.execute(text("DELETE FROM hospitals WHERE id IN (:h1, :h2)"), {"h1": h1, "h2": h2})
            conn.execute(text("DELETE FROM city_packs WHERE id = :cid"), {"cid": city_id})
        engine.dispose()
