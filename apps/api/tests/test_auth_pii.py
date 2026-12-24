from __future__ import annotations

import contextlib
import io
import re
from collections.abc import Generator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from alembic.command import downgrade, upgrade
from alembic.config import Config
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Column, MetaData, String, Table, create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.core.pii import (
    _VERHOEFF_D,
    _VERHOEFF_P,
    PIIDetectedError,
    assert_no_pii,
    scan_for_pii,
    scrub_pii,
    verhoeff_checksum,
)
from app.core.security import (
    constant_time_equals,
    generate_session_token,
    hash_email,
    hash_password,
    hash_session_token,
    require_roles,
    verify_password,
)
from app.db.session import get_db
from app.main import app as main_app
from app.middleware.pii import PIIScrubberMiddleware
from app.models.auth import SessionRecord, UserRecord, UserRoleEnum
from app.routers.auth import router as auth_router

API_DIR = Path(__file__).resolve().parents[1]
ALEMBIC_INI = API_DIR / "alembic.ini"

_VERHOEFF_INV = (0, 4, 3, 2, 1, 5, 6, 7, 8, 9)


def _compute_verhoeff_check_digit(prefix_11: str) -> str:
    c = 0
    for idx, ch in enumerate(reversed(prefix_11)):
        c = _VERHOEFF_D[c][_VERHOEFF_P[(idx + 1) % 8][int(ch)]]
    return str(_VERHOEFF_INV[c])


def _make_auth_test_env() -> tuple[
    TestClient, sessionmaker[Session], dict[UserRoleEnum, UserRecord]
]:
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        future=True,
    )
    stub_meta = MetaData()
    Table("hospitals", stub_meta, Column("id", String(64), primary_key=True))
    Table("transfers", stub_meta, Column("id", String(64), primary_key=True))
    stub_meta.create_all(engine)
    UserRecord.__table__.create(engine)  # type: ignore[attr-defined]
    SessionRecord.__table__.create(engine)  # type: ignore[attr-defined]

    factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False, class_=Session)
    with factory() as db:
        db.execute(stub_meta.tables["hospitals"].insert().values(id="hosp-kem"))
        db.execute(stub_meta.tables["hospitals"].insert().values(id="hosp-lilavati"))
        db.execute(stub_meta.tables["transfers"].insert().values(id="tr-001"))

        users: dict[UserRoleEnum, UserRecord] = {}
        role_handles = {
            UserRoleEnum.DISPATCHER: ("usr-disp", "dispatcher.1", None),
            UserRoleEnum.AMBULANCE_CREW: ("usr-crew", "amb-108", None),
            UserRoleEnum.HOSPITAL_ER_STAFF: ("usr-er", "er.kem", "hosp-kem"),
            UserRoleEnum.COMMAND_ADMIN: ("usr-admin", "cmd.admin", None),
        }
        for role, (uid, handle, hospital_id) in role_handles.items():
            user = UserRecord(
                id=uid,
                handle=handle,
                email_hash=hash_email(f"{handle}@corridorzero.example"),
                role=role,
                hospital_id=hospital_id,
                password_hash=hash_password(f"StrongPass!{role.value}"),
                is_active=True,
            )
            db.add(user)
            users[role] = user
        db.add(
            UserRecord(
                id="usr-inactive",
                handle="inactive.user",
                email_hash=None,
                role=UserRoleEnum.DISPATCHER,
                hospital_id=None,
                password_hash=hash_password("InactivePass!1"),
                is_active=False,
            )
        )
        db.commit()

    def _override_get_db() -> Generator[Session, None, None]:
        session = factory()
        try:
            yield session
        finally:
            session.close()

    test_app = FastAPI()
    test_app.add_middleware(PIIScrubberMiddleware)
    test_app.include_router(auth_router)
    test_app.dependency_overrides[get_db] = _override_get_db

    @test_app.get("/v1/protected/dispatcher")
    def dispatcher_only(
        session: SessionRecord = Depends(require_roles(UserRoleEnum.DISPATCHER)),  # noqa: B008
    ) -> dict[str, str]:
        return {"role": session.role.value}

    require_er_or_admin = require_roles(UserRoleEnum.HOSPITAL_ER_STAFF, UserRoleEnum.COMMAND_ADMIN)

    @test_app.get("/v1/protected/er-or-admin")
    def er_or_admin(
        session: SessionRecord = Depends(require_er_or_admin),  # noqa: B008
    ) -> dict[str, str]:
        return {"role": session.role.value}

    @test_app.get("/v1/protected/crew")
    def crew_only(
        session: SessionRecord = Depends(require_roles(UserRoleEnum.AMBULANCE_CREW)),  # noqa: B008
    ) -> dict[str, str]:
        return {"role": session.role.value}

    @test_app.post("/v1/clinical/notes")
    def post_notes(payload: dict[str, Any]) -> dict[str, Any]:
        return {"accepted": True, "keys": sorted(payload.keys())}

    @test_app.put("/v1/clinical/notes")
    def put_notes(payload: dict[str, Any]) -> dict[str, Any]:
        return {"accepted": True, "keys": sorted(payload.keys())}

    @test_app.patch("/v1/clinical/notes")
    def patch_notes(payload: dict[str, Any]) -> dict[str, Any]:
        return {"accepted": True, "keys": sorted(payload.keys())}

    return TestClient(test_app), factory, users


def test_password_and_token_crypto_primitives(monkeypatch: pytest.MonkeyPatch) -> None:
    pw_hash = hash_password("EmergencyShift!2026")
    assert pw_hash.startswith("scrypt$")
    assert "EmergencyShift!2026" not in pw_hash
    assert verify_password("EmergencyShift!2026", pw_hash) is True
    assert verify_password("wrong-password", pw_hash) is False
    assert verify_password("anything", "not-a-valid-hash") is False
    assert verify_password("anything", "scrypt$bad$8$1$aa$bb") is False

    token = generate_session_token()
    monkeypatch.setattr(settings, "session_secret", "unit-test-secret-key")
    digest_hmac = hash_session_token(token)
    assert len(digest_hmac) == 64
    assert digest_hmac != token
    assert constant_time_equals(digest_hmac, hash_session_token(token))
    assert not constant_time_equals(digest_hmac, hash_session_token(token, secret="other-secret"))

    digest_plain = hash_session_token(token, secret="")
    assert len(digest_plain) == 64
    assert digest_plain != digest_hmac
    assert digest_plain != token


def test_auth_login_rbac_and_no_raw_token_or_email_in_db() -> None:
    client, factory, users = _make_auth_test_env()

    # Unauthenticated calls fail with 401
    assert client.get("/v1/auth/me").status_code == 401
    assert client.get("/v1/protected/dispatcher").status_code == 401
    assert (
        client.get("/v1/auth/me", headers={"Authorization": "Bearer forged-token"}).status_code
        == 401
    )

    # Wrong password, unknown user, and inactive user fail with 401
    assert (
        client.post(
            "/v1/auth/login",
            json={"handle": "dispatcher.1", "password": "wrong"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/v1/auth/login",
            json={"handle": "unknown.user", "password": "any"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/v1/auth/login",
            json={"handle": "inactive.user", "password": "InactivePass!1"},
        ).status_code
        == 401
    )

    # Verify all 4 roles can log in and receive scoped RBAC enforcement
    tokens: dict[UserRoleEnum, str] = {}
    session_ids: dict[UserRoleEnum, str] = {}
    for role, user in users.items():
        resp = client.post(
            "/v1/auth/login",
            json={
                "handle": user.handle.upper(),  # normalized lowercase
                "password": f"StrongPass!{role.value}",
                "transfer_id": "tr-001",
            },
        )
        assert resp.status_code == 200
        body = resp.json()
        raw_token = body["access_token"]
        tokens[role] = raw_token
        session_ids[role] = body["session"]["id"]
        assert body["session"]["role"] == role.value
        assert body["session"]["transfer_id"] == "tr-001"

        headers = {"Authorization": f"Bearer {raw_token}"}
        me = client.get("/v1/auth/me", headers=headers)
        assert me.status_code == 200
        assert me.json()["handle"] == user.handle

        roles_resp = client.get("/v1/auth/roles", headers=headers)
        assert roles_resp.status_code == 200
        assert roles_resp.json()["current_role"] == role.value
        assert set(roles_resp.json()["roles"]) == {r.value for r in UserRoleEnum}

    # DB stores only SHA-256 hash, never raw token or raw email
    with factory() as db:
        db_sessions = list(db.scalars(select(SessionRecord)))
        db_users = list(db.scalars(select(UserRecord)))
        assert len(db_sessions) == 4
        raw_token_set = set(tokens.values())
        for ses in db_sessions:
            assert len(ses.token_hash) == 64
            assert ses.token_hash not in raw_token_set
        for usr in db_users:
            assert usr.email_hash is None or "@" not in usr.email_hash

    # RBAC matrix: 200 allowed, 403 forbidden
    assert (
        client.get(
            "/v1/protected/dispatcher",
            headers={"Authorization": f"Bearer {tokens[UserRoleEnum.DISPATCHER]}"},
        ).status_code
        == 200
    )
    assert (
        client.get(
            "/v1/protected/dispatcher",
            headers={"Authorization": f"Bearer {tokens[UserRoleEnum.AMBULANCE_CREW]}"},
        ).status_code
        == 403
    )
    assert (
        client.get(
            "/v1/protected/crew",
            headers={"Authorization": f"Bearer {tokens[UserRoleEnum.AMBULANCE_CREW]}"},
        ).status_code
        == 200
    )
    assert (
        client.get(
            "/v1/protected/crew",
            headers={"Authorization": f"Bearer {tokens[UserRoleEnum.HOSPITAL_ER_STAFF]}"},
        ).status_code
        == 403
    )
    for allowed in (UserRoleEnum.HOSPITAL_ER_STAFF, UserRoleEnum.COMMAND_ADMIN):
        assert (
            client.get(
                "/v1/protected/er-or-admin",
                headers={"Authorization": f"Bearer {tokens[allowed]}"},
            ).status_code
            == 200
        )
    for denied in (UserRoleEnum.DISPATCHER, UserRoleEnum.AMBULANCE_CREW):
        assert (
            client.get(
                "/v1/protected/er-or-admin",
                headers={"Authorization": f"Bearer {tokens[denied]}"},
            ).status_code
            == 403
        )

    # Logout revokes session
    logout_resp = client.post(
        "/v1/auth/logout",
        headers={"Authorization": f"Bearer {tokens[UserRoleEnum.DISPATCHER]}"},
    )
    assert logout_resp.status_code == 200
    assert (
        client.get(
            "/v1/auth/me",
            headers={"Authorization": f"Bearer {tokens[UserRoleEnum.DISPATCHER]}"},
        ).status_code
        == 401
    )


def test_session_expiry_and_15_min_post_handover_cap() -> None:
    client, factory, _ = _make_auth_test_env()

    crew_login = client.post(
        "/v1/auth/login",
        json={"handle": "amb-108", "password": f"StrongPass!{UserRoleEnum.AMBULANCE_CREW.value}"},
    ).json()
    crew_token = crew_login["access_token"]
    crew_session_id = crew_login["session"]["id"]

    er_login = client.post(
        "/v1/auth/login",
        json={"handle": "er.kem", "password": f"StrongPass!{UserRoleEnum.HOSPITAL_ER_STAFF.value}"},
    ).json()
    er_token = er_login["access_token"]

    admin_login = client.post(
        "/v1/auth/login",
        json={"handle": "cmd.admin", "password": f"StrongPass!{UserRoleEnum.COMMAND_ADMIN.value}"},
    ).json()
    admin_token = admin_login["access_token"]

    # Unrelated ER staff cannot stamp handover on crew session without matching hospital_id
    assert (
        client.post(
            f"/v1/auth/sessions/{crew_session_id}/handover",
            headers={"Authorization": f"Bearer {er_token}"},
        ).status_code
        == 403
    )

    # Admin can stamp handover; caps expiry at <= now + 15m
    before = datetime.now(UTC)
    ho_resp = client.post(
        f"/v1/auth/sessions/{crew_session_id}/handover",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert ho_resp.status_code == 200
    ho_data = ho_resp.json()
    capped_expiry = datetime.fromisoformat(ho_data["expires_at"])
    handover_at = datetime.fromisoformat(ho_data["handover_completed_at"])
    assert capped_expiry <= handover_at + timedelta(minutes=15)
    assert capped_expiry >= before + timedelta(minutes=14)

    # Repeated handover call does not extend TTL or change handover_completed_at
    ho_resp_2 = client.post(
        f"/v1/auth/sessions/{crew_session_id}/handover",
        headers={"Authorization": f"Bearer {crew_token}"},
    )
    assert ho_resp_2.status_code == 200
    assert ho_resp_2.json()["handover_completed_at"] == ho_data["handover_completed_at"]
    assert ho_resp_2.json()["expires_at"] == ho_data["expires_at"]

    # Still active within 15 minutes
    assert (
        client.get("/v1/auth/me", headers={"Authorization": f"Bearer {crew_token}"}).status_code
        == 200
    )

    # Push handover_completed_at back 16 minutes while leaving expires_at far ahead
    with factory() as db:
        ses = db.get(SessionRecord, crew_session_id)
        assert ses is not None
        ses.handover_completed_at = datetime.now(UTC) - timedelta(minutes=16)
        ses.expires_at = datetime.now(UTC) + timedelta(hours=4)
        db.commit()

    # Post-handover 15m enforcement rejects session even with future expires_at
    assert (
        client.get("/v1/auth/me", headers={"Authorization": f"Bearer {crew_token}"}).status_code
        == 401
    )

    # Direct expired session (no handover) is also rejected
    with factory() as db:
        admin_ses = db.get(SessionRecord, admin_login["session"]["id"])
        assert admin_ses is not None
        admin_ses.expires_at = datetime.now(UTC) - timedelta(seconds=1)
        db.commit()
    assert (
        client.get("/v1/auth/me", headers={"Authorization": f"Bearer {admin_token}"}).status_code
        == 401
    )


def test_pii_scrubber_blocks_all_categories_and_avoids_false_positives() -> None:
    valid_aadhaar = "23456789012" + _compute_verhoeff_check_digit("23456789012")
    invalid_aadhaar = "23456789012" + str((int(valid_aadhaar[-1]) + 1) % 10)
    assert verhoeff_checksum(valid_aadhaar) is True
    assert verhoeff_checksum(invalid_aadhaar) is False
    assert verhoeff_checksum("12345") is False

    # Strict Verhoeff option distinguishes valid vs invalid checksum
    assert scan_for_pii({"id_note": valid_aadhaar}, strict_aadhaar_checksum=True) != []
    assert scan_for_pii({"id_note": invalid_aadhaar}, strict_aadhaar_checksum=True) == []

    # Default scan blocks all categories across nested dicts/lists
    dirty_payload = {
        "patient_name": "Aarav Mehta",
        "triage": {"full_name": "Meera Nair", "name": "Ravi"},
        "notes": [
            {"text": "Patient name: Rajesh Kumar"},
            {"text": "Hon: Mr. Vikram Singh"},
            {"text": "Call +91 9876543210 or 98765 43210"},
            {"text": "Intl contact +1-415-555-2671"},
            {"text": "ID 2345-6789-0123 and 2345 6789 0123 and 234567890123"},
            {"text": "Reach at patient.test@example.org"},
            {"text": "PAN ABCDE1234F on file"},
        ],
    }
    violations = scan_for_pii(dirty_payload)
    categories = {v.category for v in violations}
    assert categories == {"patient_name", "phone_number", "aadhaar", "email", "pan"}
    with pytest.raises(PIIDetectedError) as exc_info:
        assert_no_pii(dirty_payload)
    err_msg = str(exc_info.value)
    for leaked in (
        "Aarav",
        "Meera",
        "Rajesh",
        "9876543210",
        "2345-6789-0123",
        "patient.test@example.org",
        "ABCDE1234F",
    ):
        assert leaked not in err_msg

    # Clean clinical payloads with coordinates, UUIDs, ISO timestamps, unit IDs, hospital names
    clean_payload = {
        "transfer_id": "550e8400-e29b-41d4-a716-446655440000",
        "ambulance_unit_id": "AMB-108",
        "acuity": "ESI_1",
        "age_band": "ADULT",
        "required_capabilities": ["NEURO_ICU", "STROKE_CT"],
        "origin": {"type": "Point", "coordinates": [72.8777123456, 19.0760423891]},
        "lat_str": "19.0760423891",
        "lon_str": "72.8777123456",
        "requested_at": "2026-12-24T06:30:00Z",
        "hospital": {"id": "hosp-kem", "name": "KEM Hospital"},
        "chief_complaint": "Acute ischemic stroke, BP 140/90, SpO2 94%, GCS 12, onset 45 min ago",
    }
    assert scan_for_pii(clean_payload) == []

    # scrub_pii redacts free text without corrupting clinical terms
    raw_text = (
        "Acute STEMI, SpO2 96%, call +91 9876543210, email user@example.org, "
        "Aadhaar 2345 6789 0123, PAN ABCDE1234F, Mr. Vikram Singh"
    )
    scrubbed = scrub_pii(raw_text)
    assert "Acute STEMI, SpO2 96%" in scrubbed
    assert "[REDACTED_PHONE]" in scrubbed
    assert "[REDACTED_EMAIL]" in scrubbed
    assert "[REDACTED_AADHAAR]" in scrubbed
    assert "[REDACTED_PAN]" in scrubbed
    assert "[REDACTED_NAME]" in scrubbed
    for secret in ("9876543210", "user@example.org", "2345 6789 0123", "ABCDE1234F", "Vikram"):
        assert secret not in scrubbed


def test_pii_middleware_rejects_mutating_v1_requests_without_leaking_values() -> None:
    client, _, _ = _make_auth_test_env()

    for method in ("POST", "PUT", "PATCH"):
        resp = client.request(
            method,
            "/v1/clinical/notes",
            json={
                "patient_name": "Aarav Mehta",
                "nested": {"contact": "+919876543210", "pan": "ABCDE1234F"},
            },
        )
        assert resp.status_code == 422
        body = resp.json()
        assert "violations" in body
        assert {v["category"] for v in body["violations"]} == {
            "patient_name",
            "phone_number",
            "pan",
        }
        assert {v["field_path"] for v in body["violations"]} == {
            "$.patient_name",
            "$.nested.contact",
            "$.nested.pan",
        }
        serialized = resp.text
        for leaked in ("Aarav", "Mehta", "9876543210", "ABCDE1234F"):
            assert leaked not in serialized

    # Clean JSON passes through to the route handler
    ok_resp = client.post(
        "/v1/clinical/notes",
        json={
            "transfer_id": "550e8400-e29b-41d4-a716-446655440000",
            "unit": "AMB-108",
            "note": "Stroke alert, BP 150/90, timestamp 2026-12-24T07:00:00Z",
            "coords": [72.877712, 19.076042],
        },
    )
    assert ok_resp.status_code == 200
    assert ok_resp.json()["accepted"] is True

    # Real app also blocks PII on /v1/* before route handling
    real_client = TestClient(main_app)
    blocked = real_client.post(
        "/v1/triage",
        json={"notes": "email leak@example.org aadhaar 234567890123"},
    )
    assert blocked.status_code == 422
    assert "leak@example.org" not in blocked.text
    assert "234567890123" not in blocked.text
    assert real_client.get("/api/v1/health").status_code == 200


def test_alembic_migration_0002_offline_upgrade_and_downgrade_sql() -> None:
    def _render(fn: str, target: str) -> str:
        buf = io.StringIO()
        cfg = Config(str(ALEMBIC_INI))
        cfg.set_main_option("script_location", str(API_DIR / "alembic"))
        cfg.set_main_option("sqlalchemy.url", "postgresql+psycopg://")
        with contextlib.redirect_stdout(buf):
            if fn == "upgrade":
                upgrade(cfg, target, sql=True)
            else:
                downgrade(cfg, target, sql=True)
        return buf.getvalue()

    up_sql = _render("upgrade", "20261224_0001:20261224_0002")
    down_sql = _render("downgrade", "20261224_0002:20261224_0001")

    assert "CREATE TYPE user_role_enum AS ENUM" in up_sql
    assert "DROP TYPE user_role_enum;" in down_sql
    assert "CREATE TABLE users" in up_sql
    assert "CREATE TABLE sessions" in up_sql
    assert "length(token_hash) = 64" in up_sql

    up_indexes = re.findall(r"CREATE (?:UNIQUE )?INDEX (\S+)", up_sql)
    down_indexes = re.findall(r"DROP INDEX (\S+);", down_sql)
    assert len(up_indexes) == len(set(up_indexes))
    assert set(up_indexes) == set(down_indexes)

    up_tables = re.findall(r"CREATE TABLE (\S+)", up_sql)
    down_tables = re.findall(r"DROP TABLE (\S+);", down_sql)
    assert set(up_tables) == {"users", "sessions"}
    assert set(down_tables) == {"users", "sessions"}
