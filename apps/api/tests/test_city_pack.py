from __future__ import annotations

import copy
import json
from pathlib import Path

import pytest
from pydantic import TypeAdapter, ValidationError

from app.schemas import (
    AmbulanceTelemetry,
    BedLockEvent,
    CityPack,
    GeoJsonPolygon,
    HospitalReadiness,
    SseEventEnvelope,
    TriageRequest,
    is_valid_bed_lock_transition,
)

CITY_PACK_PATH = Path(__file__).resolve().parents[3] / "data" / "city-packs" / "mumbai.json"


def _load_mumbai_pack() -> dict[str, object]:
    raw: dict[str, object] = json.loads(CITY_PACK_PATH.read_text(encoding="utf-8"))
    return raw


def test_mumbai_city_pack_valid() -> None:
    pack = CityPack.model_validate(_load_mumbai_pack())
    assert pack.city_id == "mumbai"
    assert pack.country == "IN"
    assert pack.timezone == "Asia/Kolkata"
    assert pack.coordinate_order == "lng_lat"
    assert pack.operational_status == "unknown_requires_live_feed"
    assert len(pack.hospitals) >= 18
    assert len(pack.flood_zones) >= 5
    assert [e.number for e in pack.emergency_numbers] == ["112", "108", "102", "1916"]
    assert len({h.id for h in pack.hospitals}) == len(pack.hospitals)
    assert len({f.id for f in pack.flood_zones}) == len(pack.flood_zones)

    for h in pack.hospitals:
        assert h.operational_state == "unknown_requires_live_feed"
        assert len(h.sources) >= 1
        assert all(str(s.source_url).startswith(("http://", "https://")) for s in h.sources)


def test_city_pack_rejects_duplicate_hospital_ids() -> None:
    raw = copy.deepcopy(_load_mumbai_pack())
    hospitals = raw["hospitals"]
    assert isinstance(hospitals, list)
    hospitals.append(copy.deepcopy(hospitals[0]))

    with pytest.raises(ValidationError, match="Duplicate identifier"):
        CityPack.model_validate(raw)


def test_city_pack_rejects_out_of_bbox_hospital() -> None:
    raw = copy.deepcopy(_load_mumbai_pack())
    hospitals = raw["hospitals"]
    assert isinstance(hospitals, list)
    first = hospitals[0]
    assert isinstance(first, dict)
    first["location"] = {"type": "Point", "coordinates": [77.2090, 28.6139]}

    with pytest.raises(ValidationError, match="outside city pack bbox"):
        CityPack.model_validate(raw)


def test_geojson_polygon_requires_closed_ccw_ring() -> None:
    with pytest.raises(ValidationError, match="closed"):
        GeoJsonPolygon.model_validate(
            {
                "type": "Polygon",
                "coordinates": [[[72.84, 19.0], [72.85, 19.0], [72.85, 19.01], [72.84, 19.01]]],
            }
        )

    with pytest.raises(ValidationError, match="counter-clockwise"):
        GeoJsonPolygon.model_validate(
            {
                "type": "Polygon",
                "coordinates": [
                    [
                        [72.84, 19.0],
                        [72.84, 19.01],
                        [72.85, 19.01],
                        [72.85, 19.0],
                        [72.84, 19.0],
                    ]
                ],
            }
        )


def test_triage_rejects_dpdpa_pii_fields_and_patterns() -> None:
    base = {
        "transfer_id": "tr_01JTEST",
        "city_id": "mumbai",
        "acuity": "ESI_1",
        "required_capabilities": ["cardiac", "cath_lab"],
        "chief_complaint": "Acute STEMI transfer requiring cath lab standby",
        "origin": {"type": "Point", "coordinates": [72.84218, 19.001551]},
        "requested_at": "2026-12-24T06:30:00Z",
    }

    parsed = TriageRequest.model_validate(base)
    assert parsed.acuity == "ESI_1"

    for bad_key, bad_val in [
        ("patient_name", "Example Name"),
        ("phone", "+919876543210"),
        ("aadhaar", "123456789012"),
    ]:
        with pytest.raises(ValidationError):
            TriageRequest.model_validate({**base, bad_key: bad_val})

    for bad_text in [
        "Reach attendant at 9876543210",
        "ID 1234 5678 9012 attached",
        "Send report to person@example.com",
    ]:
        with pytest.raises(ValidationError, match="raw PII"):
            TriageRequest.model_validate({**base, "chief_complaint": bad_text})


def test_readiness_lock_sse_and_telemetry_schemas() -> None:
    readiness = HospitalReadiness.model_validate(
        {
            "hospital_id": "kem-parel",
            "rank": 1,
            "eligible": True,
            "confidence_tier": "LIVE",
            "data_provenance": "PARTNER_LIVE",
            "available_icu_beds": 2,
            "ttdc": {
                "t_travel_seconds": 600,
                "t_flood_penalty_seconds": 300,
                "t_bay_prep_seconds": 180,
                "t_uncertainty_buffer_seconds": 60,
                "ttdc_total_seconds": 1140,
            },
            "intersecting_flood_zone_ids": ["hindmata-junction"],
            "route_provider": "tomtom",
            "computed_at": "2026-12-24T06:30:00Z",
            "override_allowed": True,
        }
    )
    assert readiness.ttdc.ttdc_total_seconds == 1140

    assert is_valid_bed_lock_transition("AVAILABLE", "SOFT_LOCKED")
    assert not is_valid_bed_lock_transition("AVAILABLE", "CONFIRMED")

    with pytest.raises(ValidationError, match="Invalid bed lock transition"):
        BedLockEvent.model_validate(
            {
                "event_id": "ev_1",
                "bed_id": "bed_1",
                "transfer_id": "tr_1",
                "from_state": "AVAILABLE",
                "to_state": "CONFIRMED",
                "actor_role": "ER_DOCTOR",
                "reason": "invalid skip",
                "created_at": "2026-12-24T06:30:00Z",
            }
        )

    adapter: TypeAdapter[SseEventEnvelope] = TypeAdapter(SseEventEnvelope)
    ev = adapter.validate_python(
        {
            "id": "sse_1",
            "hospital_id": "kem-parel",
            "emitted_at": "2026-12-24T06:30:00Z",
            "event": "pre_alert.created",
            "data": {
                "transfer_id": "tr_1",
                "acuity": "ESI_1",
                "required_capability": "cardiac",
                "eta_seconds": 720,
                "lock_expires_at": "2026-12-24T06:45:00Z",
                "scrubbed_summary": "Inferior STEMI inbound, cath lab requested",
            },
        }
    )
    assert ev.event == "pre_alert.created"

    pkt = AmbulanceTelemetry.model_validate(
        {
            "device_id": "cz-esp32-mh01-014",
            "transfer_id": "tr_01JTEST",
            "seq": 418,
            "ts_utc": "2026-12-24T06:30:00Z",
            "lat": 19.0760,
            "lon": 72.8777,
            "speed_kmh": 42.5,
            "heading_deg": 184,
            "siren_active": True,
            "battery_pct": 88,
            "gps_fix_quality": "3D_GNSS",
        }
    )
    assert pkt.device_id == "cz-esp32-mh01-014"
