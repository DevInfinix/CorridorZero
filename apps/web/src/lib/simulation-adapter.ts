import mumbaiPackRaw from "../../../../data/city-packs/mumbai.json";
import {
  BedLockSchema,
  CityPackSchema,
  HospitalReadinessSchema,
} from "../../../../packages/contracts/src/index";
import type {
  BedLock,
  CityPack,
  FloodZone,
  Hospital,
  HospitalSpecialty,
} from "../../../../packages/contracts/src/index";
import {
  BED_LOCK_TTL_MS,
  DEFAULT_BAY_CHECKLIST_TEMPLATE,
} from "./operational-types";
import type {
  ActiveIncident,
  EnvironmentState,
  HospitalRecord,
  OperationalAdapter,
  PreAlertRecord,
  TrafficLevel,
} from "./operational-types";

const ORIGIN_DADAR_COORDS: [number, number] = [72.8432, 19.0178];

const TRAFFIC_MULTIPLIER: Record<TrafficLevel, number> = {
  normal: 1.0,
  congested: 1.32,
  severe: 1.65,
};

const UNCERTAINTY_BY_TRAFFIC: Record<TrafficLevel, number> = {
  normal: 60,
  congested: 150,
  severe: 240,
};

const FLOOD_ZONE_ASSIGNMENTS: Readonly<Record<string, ReadonlyArray<string>>> =
  {
    "kem-parel": ["hindmata-junction", "dadar-tt-circle"],
    "ltmg-sion": [
      "sion-circle",
      "gandhi-market-matunga",
      "kings-circle-matunga",
    ],
    "nair-mumbai-central": ["dadar-tt-circle"],
    "jj-byculla": ["hindmata-junction"],
    "cooper-vile-parle": ["milan-subway-santacruz", "andheri-subway-west"],
    "rajawadi-ghatkopar": ["kurla-station-west-lbs"],
    "hinduja-mahim": ["dadar-tt-circle"],
    "lilavati-bandra": ["milan-subway-santacruz"],
    "nanavati-vile-parle": ["milan-subway-santacruz"],
    "kokilaben-andheri": ["andheri-subway-west"],
    "fortis-mulund": ["kurla-station-west-lbs"],
    "kohinoor-kurla": ["kurla-station-west-lbs"],
  };

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function haversineKm(a: [number, number], b: [number, number]): number {
  const [lng1, lat1] = a;
  const [lng2, lat2] = b;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * sinLng * sinLng;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function deterministicInt(seed: string, min: number, max: number): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const span = max - min + 1;
  return min + (hash % span);
}

function computeBaseTravelSeconds(hospital: Hospital): number {
  const km = haversineKm(ORIGIN_DADAR_COORDS, hospital.location.coordinates);
  const roadDistanceKm = Math.max(1.2, km * 1.28);
  const avgSpeedKmh = 30;
  return Math.round((roadDistanceKm / avgSpeedKmh) * 3600);
}

function computeSimulatedBedCapacity(hospital: Hospital): number {
  if (hospital.tier === "quaternary") {
    return deterministicInt(hospital.id, 3, 5);
  }
  if (hospital.tier === "tertiary") {
    return deterministicInt(hospital.id, 1, 4);
  }
  return deterministicInt(hospital.id, 1, 2);
}

function computeBayPrepSeconds(hospital: Hospital): number {
  if (hospital.tier === "quaternary") {
    return 150;
  }
  if (hospital.tier === "tertiary") {
    return 210;
  }
  return 300;
}

function sumFloodPenalties(
  zoneIds: ReadonlyArray<string>,
  floodZoneMap: ReadonlyMap<string, FloodZone>,
  floodsActive: boolean,
): number {
  if (!floodsActive) {
    return 0;
  }
  let total = 0;
  for (const id of zoneIds) {
    const zone = floodZoneMap.get(id);
    if (zone !== undefined) {
      total += zone.default_penalty_seconds;
    }
  }
  return total;
}

function countActiveLocksForHospital(
  locks: ReadonlyArray<BedLock>,
  hospitalId: string,
): number {
  let count = 0;
  for (const lock of locks) {
    if (
      lock.hospital_id === hospitalId &&
      (lock.state === "SOFT_LOCKED" || lock.state === "CONFIRMED")
    ) {
      count += 1;
    }
  }
  return count;
}

function loadValidatedMumbaiPack(): CityPack {
  return CityPackSchema.parse(mumbaiPackRaw);
}

const parseVoiceTriage: OperationalAdapter["parseVoiceTriage"] = (
  transcript,
  hospitals,
) => {
  const normalized = transcript.trim().toLowerCase();
  if (!normalized) {
    return {
      intent: "UNKNOWN",
      summary: "No command detected in transcript.",
      targetHospitalId: null,
      confidence: "low",
    };
  }

  const matchedHospital = hospitals.find((h) => {
    const shortName = h.staticData.short_name.toLowerCase();
    const idToken = h.staticData.id.replaceAll("-", " ");
    return (
      normalized.includes(shortName) ||
      normalized.includes(h.staticData.id) ||
      normalized.includes(idToken)
    );
  });

  if (normalized.includes("flood") || normalized.includes("waterlog")) {
    const clearing =
      normalized.includes("clear") ||
      normalized.includes("off") ||
      normalized.includes("disable");
    return {
      intent: clearing ? "CLEAR_FLOODS" : "ACTIVATE_FLOODS",
      summary: clearing
        ? "Clear simulated monsoon flood overlay"
        : "Activate simulated monsoon flood penalties",
      targetHospitalId: null,
      confidence: "high",
    };
  }

  if (
    normalized.includes("hold bed") ||
    normalized.includes("lock bed") ||
    normalized.includes("reserve")
  ) {
    return {
      intent: "HOLD_BED",
      summary: matchedHospital
        ? `Request 15-min soft-lock at ${matchedHospital.staticData.short_name}`
        : "Request 15-min soft-lock at selected hospital",
      targetHospitalId: matchedHospital?.staticData.id ?? null,
      confidence: matchedHospital ? "high" : "low",
    };
  }

  if (
    normalized.includes("switch") ||
    normalized.includes("override") ||
    normalized.includes("redirect")
  ) {
    return {
      intent: "OVERRIDE_HOSPITAL",
      summary: matchedHospital
        ? `Override destination to ${matchedHospital.staticData.short_name}`
        : "Override requires a matching Mumbai hospital name",
      targetHospitalId: matchedHospital?.staticData.id ?? null,
      confidence: matchedHospital ? "high" : "low",
    };
  }

  if (normalized.includes("pre-alert") || normalized.includes("alert er")) {
    return {
      intent: "SEND_PRE_ALERT",
      summary: matchedHospital
        ? `Send ER pre-alert to ${matchedHospital.staticData.short_name}`
        : "Send ER pre-alert to selected hospital",
      targetHospitalId: matchedHospital?.staticData.id ?? null,
      confidence: "high",
    };
  }

  if (normalized.includes("status") || normalized.includes("eta")) {
    return {
      intent: "SHOW_STATUS",
      summary: "Read back active transfer ETA and lock state",
      targetHospitalId: matchedHospital?.staticData.id ?? null,
      confidence: "high",
    };
  }

  return {
    intent: "UNKNOWN",
    summary: "Unrecognized triage command. Use a hospital name or action.",
    targetHospitalId: matchedHospital?.staticData.id ?? null,
    confidence: "low",
  };
};

export interface SimulationAdapterOptions {
  nowMs?: () => number;
}

export function createSimulationAdapter(
  options: SimulationAdapterOptions = {},
): OperationalAdapter {
  const nowMs = options.nowMs ?? (() => Date.now());
  const cityPack = loadValidatedMumbaiPack();
  const floodZoneMap = new Map(cityPack.flood_zones.map((z) => [z.id, z]));

  const recomputeReadiness: OperationalAdapter["recomputeReadiness"] = (
    hospitals,
    locks,
    environment,
    requiredCapabilities,
    nowIso,
  ) => {
    const multiplier = TRAFFIC_MULTIPLIER[environment.trafficLevel];
    const baseUncertainty = UNCERTAINTY_BY_TRAFFIC[environment.trafficLevel];
    const confidenceTier = environment.offlineQueued
      ? "DEGRADED"
      : environment.trafficLevel === "severe"
        ? "FALLBACK"
        : environment.trafficLevel === "congested"
          ? "CACHED"
          : "LIVE";
    const extraUncertainty = environment.offlineQueued ? 180 : 0;

    const scored = hospitals.map((record) => {
      const activeLockedCount = countActiveLocksForHospital(
        locks,
        record.staticData.id,
      );
      const availableBeds = Math.max(
        0,
        record.simulatedBedCapacity - activeLockedCount,
      );
      const hasAllCapabilities =
        requiredCapabilities.length === 0 ||
        requiredCapabilities.every((cap) =>
          record.staticData.specialties.includes(cap),
        );
      const tTravel = Math.round(record.baseTravelSeconds * multiplier);
      const tFlood = sumFloodPenalties(
        record.intersectingFloodZoneIds,
        floodZoneMap,
        environment.floodsActive,
      );
      const tBayPrep = record.bayPrepSeconds;
      const tUncertainty = baseUncertainty + extraUncertainty;
      const ttdcTotal = tTravel + tFlood + tBayPrep + tUncertainty;
      const eligible = hasAllCapabilities && availableBeds > 0;

      const readiness = HospitalReadinessSchema.parse({
        hospital_id: record.staticData.id,
        rank: 1,
        eligible,
        confidence_tier: confidenceTier,
        data_provenance: "SIMULATION",
        available_icu_beds: availableBeds,
        ttdc: {
          t_travel_seconds: tTravel,
          t_flood_penalty_seconds: tFlood,
          t_bay_prep_seconds: tBayPrep,
          t_uncertainty_buffer_seconds: tUncertainty,
          ttdc_total_seconds: ttdcTotal,
        },
        intersecting_flood_zone_ids: environment.floodsActive
          ? record.intersectingFloodZoneIds
          : [],
        route_provider: environment.offlineQueued
          ? "simulation-offline-cache"
          : "simulation-mumbai-pack",
        computed_at: nowIso,
        override_allowed: true,
      });

      return { ...record, readiness };
    });

    const sorted = [...scored].sort((a, b) => {
      if (a.readiness.eligible !== b.readiness.eligible) {
        return a.readiness.eligible ? -1 : 1;
      }
      return (
        a.readiness.ttdc.ttdc_total_seconds -
        b.readiness.ttdc.ttdc_total_seconds
      );
    });

    return sorted.map((entry, index) => ({
      ...entry,
      readiness: {
        ...entry.readiness,
        rank: index + 1,
      },
    }));
  };

  const loadSeed: OperationalAdapter["loadSeed"] = (envOverrides = {}) => {
    const now = nowMs();
    const nowIso = new Date(now).toISOString();
    const environment: EnvironmentState = {
      floodsActive: envOverrides.floodsActive ?? false,
      trafficLevel: envOverrides.trafficLevel ?? "normal",
      offlineQueued: envOverrides.offlineQueued ?? false,
    };

    const requiredCapabilities: Array<HospitalSpecialty> = ["emergency", "icu"];

    const initialHospitals: Array<HospitalRecord> = cityPack.hospitals.map(
      (hospital) => {
        const zoneIds = [...(FLOOD_ZONE_ASSIGNMENTS[hospital.id] ?? [])];
        const baseTravelSeconds = computeBaseTravelSeconds(hospital);
        const bayPrepSeconds = computeBayPrepSeconds(hospital);
        const simulatedBedCapacity = computeSimulatedBedCapacity(hospital);
        const readiness = HospitalReadinessSchema.parse({
          hospital_id: hospital.id,
          rank: 1,
          eligible: true,
          confidence_tier: "LIVE",
          data_provenance: "SIMULATION",
          available_icu_beds: simulatedBedCapacity,
          ttdc: {
            t_travel_seconds: baseTravelSeconds,
            t_flood_penalty_seconds: 0,
            t_bay_prep_seconds: bayPrepSeconds,
            t_uncertainty_buffer_seconds: 60,
            ttdc_total_seconds: baseTravelSeconds + bayPrepSeconds + 60,
          },
          intersecting_flood_zone_ids: [],
          route_provider: "simulation-mumbai-pack",
          computed_at: nowIso,
          override_allowed: true,
        });

        return {
          staticData: hospital,
          readiness,
          simulatedBedCapacity,
          baseTravelSeconds,
          bayPrepSeconds,
          intersectingFloodZoneIds: zoneIds,
        };
      },
    );

    const ranked = recomputeReadiness(
      initialHospitals,
      [],
      environment,
      requiredCapabilities,
      nowIso,
    );
    const primary = ranked.find((h) => h.readiness.eligible) ?? ranked[0];
    if (!primary) {
      throw new Error("City pack must contain at least one hospital");
    }

    const activeIncident: ActiveIncident = {
      transferId: "tr-sim-mum-001",
      acuity: "ESI_1",
      requiredCapabilities,
      chiefComplaint:
        "Simulated acute respiratory distress transfer requiring ICU standby",
      ambulanceUnitId: "AMB-MH01-108",
      originCoordinates: ORIGIN_DADAR_COORDS,
      originLabel: "Dadar East corridor pickup (simulated)",
      selectedHospitalId: primary.staticData.id,
      startedAt: nowIso,
      dataProvenance: "SIMULATION",
    };

    const seedLock: BedLock = BedLockSchema.parse({
      bed_id: `bed-${primary.staticData.id}-01`,
      hospital_id: primary.staticData.id,
      bed_class: "ICU_GENERAL",
      state: "SOFT_LOCKED",
      locked_by_transfer_id: activeIncident.transferId,
      lock_expires_at: new Date(now + BED_LOCK_TTL_MS).toISOString(),
      version: 1,
    });

    const rankedWithLock = recomputeReadiness(
      ranked,
      [seedLock],
      environment,
      requiredCapabilities,
      nowIso,
    );

    const seedPreAlert: PreAlertRecord = {
      alertId: "pa-sim-mum-001",
      transferId: activeIncident.transferId,
      hospitalId: primary.staticData.id,
      lockId: seedLock.bed_id,
      acuity: activeIncident.acuity,
      requiredCapability: "icu",
      etaSeconds: primary.readiness.ttdc.t_travel_seconds,
      lockExpiresAt: seedLock.lock_expires_at,
      scrubbedSummary: activeIncident.chiefComplaint,
      bayStatus: "PREPARING",
      acknowledged: false,
      acknowledgedAt: null,
      checklist: DEFAULT_BAY_CHECKLIST_TEMPLATE.map((item, idx) => ({
        key: item.key,
        label: item.label,
        completed: idx === 0,
        updatedAt: idx === 0 ? nowIso : null,
      })),
      createdAt: nowIso,
      dataProvenance: "SIMULATION",
    };

    return {
      cityPack,
      cityMeta: {
        cityId: cityPack.city_id,
        cityName: cityPack.city_name,
        verifiedAt: cityPack.verified_at,
        disclaimer: cityPack.disclaimer,
        emergencyNumbers: cityPack.emergency_numbers,
        floodZones: cityPack.flood_zones,
        corridors: cityPack.corridors,
      },
      hospitals: rankedWithLock,
      activeIncident,
      selectedHospitalId: primary.staticData.id,
      bedLocks: [seedLock],
      bedLockEvents: [
        {
          event_id: "ev-sim-001",
          bed_id: seedLock.bed_id,
          transfer_id: activeIncident.transferId,
          from_state: "AVAILABLE",
          to_state: "SOFT_LOCKED",
          actor_role: "PARAMEDIC",
          reason: "Initial simulation soft-lock created on launch",
          created_at: nowIso,
        },
      ],
      preAlerts: [seedPreAlert],
      familyTrackTokens: {},
      environment,
    };
  };

  return {
    kind: "simulation",
    loadSeed,
    recomputeReadiness,
    parseVoiceTriage,
    nowMs,
  };
}
