import { describe, expect, it } from "vitest";
import mumbaiPack from "../../../../data/city-packs/mumbai.json";
import {
  AmbulanceTelemetrySchema,
  BedLockEventSchema,
  CityPackSchema,
  generateContractsJsonSchemas,
  GeoJsonPolygonSchema,
  HospitalReadinessSchema,
  isValidBedLockTransition,
  isWithinBbox,
  SseEventEnvelopeSchema,
  TriageRequestSchema,
} from "../../../../packages/contracts/src/index";

describe("Mumbai City Pack (data/city-packs/mumbai.json)", () => {
  it("conforms strictly to CityPackSchema with verified coverage and provenance", () => {
    const pack = CityPackSchema.parse(mumbaiPack);

    expect(pack.city_id).toBe("mumbai");
    expect(pack.country).toBe("IN");
    expect(pack.timezone).toBe("Asia/Kolkata");
    expect(pack.coordinate_order).toBe("lng_lat");
    expect(pack.operational_status).toBe("unknown_requires_live_feed");

    expect(pack.hospitals.length).toBeGreaterThanOrEqual(18);
    expect(pack.flood_zones.length).toBeGreaterThanOrEqual(5);
    expect(pack.emergency_numbers.map((e) => e.number)).toEqual([
      "112",
      "108",
      "102",
      "1916",
    ]);

    const hospitalIds = new Set(pack.hospitals.map((h) => h.id));
    expect(hospitalIds.size).toBe(pack.hospitals.length);

    for (const h of pack.hospitals) {
      expect(isWithinBbox(h.location.coordinates, pack.bbox)).toBe(true);
      expect(h.operational_state).toBe("unknown_requires_live_feed");
      expect(h.sources.length).toBeGreaterThanOrEqual(1);
      for (const s of h.sources) {
        expect(s.source_url.length).toBeGreaterThan(0);
        expect(s.verified_at.length).toBe(10);
      }
      if (h.phone_boardline !== null) {
        expect(h.phone_boardline).toMatch(/^\+91-\d{2}-\d{7,8}$/);
      }
      if (h.phone_emergency !== null) {
        expect(h.phone_emergency).toMatch(/^\+91-\d{2}-\d{7,8}$/);
      }
    }

    const floodIds = new Set(pack.flood_zones.map((f) => f.id));
    expect(floodIds.size).toBe(pack.flood_zones.length);
    for (const f of pack.flood_zones) {
      expect(isWithinBbox(f.centroid.coordinates, pack.bbox)).toBe(true);
      expect(f.sources.length).toBeGreaterThanOrEqual(1);
    }
  });

  it("rejects duplicate hospital IDs", () => {
    const first = mumbaiPack.hospitals[0];
    expect(first).toBeDefined();
    const result = CityPackSchema.safeParse({
      ...mumbaiPack,
      hospitals: [first, { ...first }],
    });
    expect(result.success).toBe(false);
  });

  it("rejects unclosed or clockwise GeoJSON polygons", () => {
    const unclosed = GeoJsonPolygonSchema.safeParse({
      type: "Polygon",
      coordinates: [
        [
          [72.84, 19.0],
          [72.85, 19.0],
          [72.85, 19.01],
          [72.84, 19.01],
        ],
      ],
    });
    expect(unclosed.success).toBe(false);

    const clockwise = GeoJsonPolygonSchema.safeParse({
      type: "Polygon",
      coordinates: [
        [
          [72.84, 19.0],
          [72.84, 19.01],
          [72.85, 19.01],
          [72.85, 19.0],
          [72.84, 19.0],
        ],
      ],
    });
    expect(clockwise.success).toBe(false);
  });
});

describe("Shared domain schemas", () => {
  it("rejects raw PII keys and patterns in TriageRequestSchema (DPDPA Sec 7(f))", () => {
    const base = {
      transfer_id: "tr_01JTEST",
      city_id: "mumbai",
      acuity: "ESI_1",
      required_capabilities: ["cardiac", "cath_lab"],
      chief_complaint: "Acute STEMI transfer requiring cath lab standby",
      origin: { type: "Point", coordinates: [72.84218, 19.001551] },
      requested_at: "2026-12-24T06:30:00Z",
    };

    expect(TriageRequestSchema.safeParse(base).success).toBe(true);
    expect(
      TriageRequestSchema.safeParse({ ...base, patient_name: "Test" }).success,
    ).toBe(false);
    expect(
      TriageRequestSchema.safeParse({ ...base, aadhaar: "123456789012" })
        .success,
    ).toBe(false);
    expect(
      TriageRequestSchema.safeParse({
        ...base,
        chief_complaint: "Call family at 9876543210 immediately",
      }).success,
    ).toBe(false);
    expect(
      TriageRequestSchema.safeParse({
        ...base,
        chief_complaint: "Patient id 1234 5678 9012",
      }).success,
    ).toBe(false);
  });

  it("validates TTDC sum, lock FSM, SSE envelope, and ESP32-S3 telemetry", () => {
    const readinessOk = HospitalReadinessSchema.safeParse({
      hospital_id: "kem-parel",
      rank: 1,
      eligible: true,
      confidence_tier: "LIVE",
      data_provenance: "PARTNER_LIVE",
      available_icu_beds: 2,
      ttdc: {
        t_travel_seconds: 600,
        t_flood_penalty_seconds: 300,
        t_bay_prep_seconds: 180,
        t_uncertainty_buffer_seconds: 60,
        ttdc_total_seconds: 1140,
      },
      intersecting_flood_zone_ids: ["hindmata-junction"],
      route_provider: "tomtom",
      computed_at: "2026-12-24T06:30:00Z",
      override_allowed: true,
    });
    expect(readinessOk.success).toBe(true);

    expect(isValidBedLockTransition("AVAILABLE", "SOFT_LOCKED")).toBe(true);
    expect(isValidBedLockTransition("AVAILABLE", "CONFIRMED")).toBe(false);
    expect(
      BedLockEventSchema.safeParse({
        event_id: "ev_1",
        bed_id: "bed_1",
        transfer_id: "tr_1",
        from_state: "AVAILABLE",
        to_state: "CONFIRMED",
        actor_role: "ER_DOCTOR",
        reason: "skip invalid transition",
        created_at: "2026-12-24T06:30:00Z",
      }).success,
    ).toBe(false);

    expect(
      SseEventEnvelopeSchema.safeParse({
        id: "sse_1",
        hospital_id: "kem-parel",
        emitted_at: "2026-12-24T06:30:00Z",
        event: "heartbeat",
        data: { server_time: "2026-12-24T06:30:00Z" },
      }).success,
    ).toBe(true);

    expect(
      AmbulanceTelemetrySchema.safeParse({
        device_id: "cz-esp32-mh01-014",
        transfer_id: "tr_01JTEST",
        seq: 418,
        ts_utc: "2026-12-24T06:30:00Z",
        lat: 19.076,
        lon: 72.8777,
        speed_kmh: 42.5,
        heading_deg: 184,
        siren_active: true,
        battery_pct: 88,
        gps_fix_quality: "3D_GNSS",
      }).success,
    ).toBe(true);
  });

  it("generates JSON Schema draft-2020-12 definitions for all contracts", () => {
    const schemas = generateContractsJsonSchemas();
    expect(Object.keys(schemas)).toContain("CityPack");
    expect(Object.keys(schemas)).toContain("TriageRequest");
    expect(Object.keys(schemas)).toContain("SseEventEnvelope");
  });
});
