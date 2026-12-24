import type {
  BedLock,
  Corridor,
  FloodZone,
} from "../../../../../packages/contracts/src/index";
import type {
  HospitalRecord,
  OperationalStoreState,
  VoiceTriageCommand,
} from "../../lib/operational-types";
import { formatMinutes } from "../../lib/format";

export type LngLat = [number, number];

export interface FloodZoneProperties {
  id: string;
  name: string;
  severity_tier: FloodZone["severity_tier"];
  penalty_minutes: number;
  historical_note: string;
}

export interface HospitalMarkerProperties {
  id: string;
  short_name: string;
  rank: number;
  status: "selected" | "available" | "saturated" | "ineligible";
  available_icu_beds: number;
  eta_minutes: number;
  flood_penalty_minutes: number;
  tier: string;
}

export interface CorridorNodeProperties {
  id: string;
  name: string;
  connects: string;
  road_class: Corridor["road_class"];
}

export interface RouteSplineResult {
  coordinates: Array<LngLat>;
  avoidsFloodZones: Array<string>;
  intersectsFloodZones: Array<string>;
  distanceKm: number;
}

export interface GeoJsonFeature<TProps, TGeom> {
  type: "Feature";
  properties: TProps;
  geometry: TGeom;
}

export interface GeoJsonFeatureCollection<TProps, TGeom> {
  type: "FeatureCollection";
  features: Array<GeoJsonFeature<TProps, TGeom>>;
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineKm(a: LngLat, b: LngLat): number {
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

function polylineDistanceKm(points: ReadonlyArray<LngLat>): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const curr = points[i];
    if (prev && curr) {
      total += haversineKm(prev, curr);
    }
  }
  return Math.round(total * 10) / 10;
}

function segmentNearBox(
  a: LngLat,
  b: LngLat,
  minLng: number,
  maxLng: number,
  minLat: number,
  maxLat: number,
): boolean {
  const pad = 0.0025;
  const steps = 16;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const lng = a[0] + (b[0] - a[0]) * t;
    const lat = a[1] + (b[1] - a[1]) * t;
    if (
      lng >= minLng - pad &&
      lng <= maxLng + pad &&
      lat >= minLat - pad &&
      lat <= maxLat + pad
    ) {
      return true;
    }
  }
  return false;
}

function getPolygonBounds(zone: FloodZone) {
  const ring = zone.geometry.coordinates[0] ?? [];
  let minLng = Number.POSITIVE_INFINITY;
  let maxLng = Number.NEGATIVE_INFINITY;
  let minLat = Number.POSITIVE_INFINITY;
  let maxLat = Number.NEGATIVE_INFINITY;
  for (const pt of ring) {
    const [lng, lat] = pt;
    if (lng < minLng) {
      minLng = lng;
    }
    if (lng > maxLng) {
      maxLng = lng;
    }
    if (lat < minLat) {
      minLat = lat;
    }
    if (lat > maxLat) {
      maxLat = lat;
    }
  }
  return { minLng, maxLng, minLat, maxLat };
}

function quadraticCurve(
  p0: LngLat,
  p1: LngLat,
  p2: LngLat,
  segments = 24,
): Array<LngLat> {
  const pts: Array<LngLat> = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const mt = 1 - t;
    const lng = mt * mt * p0[0] + 2 * mt * t * p1[0] + t * t * p2[0];
    const lat = mt * mt * p0[1] + 2 * mt * t * p1[1] + t * t * p2[1];
    pts.push([lng, lat]);
  }
  return pts;
}

/**
 * Generates a simulated corridor spline between origin and destination.
 * When active flood zones lie along the direct segment and detour mode is
 * enabled, bends the control point laterally to avoid the flood bounding box.
 */
export function buildRouteSpline(
  origin: LngLat,
  destination: LngLat,
  floodZones: ReadonlyArray<FloodZone>,
  floodsActive: boolean,
  useDetour: boolean,
): RouteSplineResult {
  const hits: Array<FloodZone> = [];
  if (floodsActive) {
    for (const zone of floodZones) {
      const b = getPolygonBounds(zone);
      if (
        segmentNearBox(
          origin,
          destination,
          b.minLng,
          b.maxLng,
          b.minLat,
          b.maxLat,
        )
      ) {
        hits.push(zone);
      }
    }
  }

  const dx = destination[0] - origin[0];
  const dy = destination[1] - origin[1];
  const length = Math.hypot(dx, dy) || 1;
  // Unit perpendicular pointing east/seaward-clear of central depressions.
  const nx = -dy / length;
  const ny = dx / length;

  const midLng = (origin[0] + destination[0]) / 2;
  const midLat = (origin[1] + destination[1]) / 2;

  if (!useDetour || hits.length === 0) {
    const subtleBend = Math.min(0.008, length * 0.14);
    const control: LngLat = [
      midLng - nx * subtleBend * 0.35,
      midLat - ny * subtleBend * 0.35,
    ];
    const coordinates = quadraticCurve(origin, control, destination, 20);
    return {
      coordinates,
      avoidsFloodZones: [],
      intersectsFloodZones: hits.map((z) => z.id),
      distanceKm: polylineDistanceKm(coordinates),
    };
  }

  // Pick the lateral side furthest from the average hit centroid.
  let sumSide = 0;
  for (const zone of hits) {
    const [zlng, zlat] = zone.centroid.coordinates;
    sumSide += (zlng - midLng) * nx + (zlat - midLat) * ny;
  }
  const detourSign = sumSide >= 0 ? -1 : 1;
  const bendMag = Math.min(
    0.028,
    Math.max(0.011, length * 0.42 + hits.length * 0.003),
  );
  const control: LngLat = [
    midLng + nx * bendMag * detourSign,
    midLat + ny * bendMag * detourSign,
  ];
  const coordinates = quadraticCurve(origin, control, destination, 28);

  return {
    coordinates,
    avoidsFloodZones: hits.map((z) => z.id),
    intersectsFloodZones: [],
    distanceKm: polylineDistanceKm(coordinates),
  };
}

export function buildFloodZonesGeoJson(
  floodZones: ReadonlyArray<FloodZone>,
): GeoJsonFeatureCollection<
  FloodZoneProperties,
  { type: "Polygon"; coordinates: FloodZone["geometry"]["coordinates"] }
> {
  return {
    type: "FeatureCollection",
    features: floodZones.map((zone) => ({
      type: "Feature",
      properties: {
        id: zone.id,
        name: zone.name,
        severity_tier: zone.severity_tier,
        penalty_minutes: Math.round(zone.default_penalty_seconds / 60),
        historical_note: zone.historical_note,
      },
      geometry: {
        type: "Polygon",
        coordinates: zone.geometry.coordinates,
      },
    })),
  };
}

export function buildHospitalsGeoJson(
  hospitals: ReadonlyArray<HospitalRecord>,
  selectedHospitalId: string,
  bedLocks: ReadonlyArray<BedLock>,
): GeoJsonFeatureCollection<
  HospitalMarkerProperties,
  { type: "Point"; coordinates: LngLat }
> {
  const lockedIds = new Set<string>();
  for (const lock of bedLocks) {
    if (lock.state === "SOFT_LOCKED" || lock.state === "CONFIRMED") {
      lockedIds.add(lock.hospital_id);
    }
  }

  return {
    type: "FeatureCollection",
    features: hospitals.map((h) => {
      const freeBeds = h.readiness.available_icu_beds ?? 0;
      const isSelected = h.staticData.id === selectedHospitalId;
      let status: HospitalMarkerProperties["status"] = "available";
      if (isSelected) {
        status = "selected";
      } else if (freeBeds === 0 && !lockedIds.has(h.staticData.id)) {
        status = "saturated";
      } else if (!h.readiness.eligible) {
        status = "ineligible";
      }
      return {
        type: "Feature",
        properties: {
          id: h.staticData.id,
          short_name: h.staticData.short_name,
          rank: h.readiness.rank,
          status,
          available_icu_beds: freeBeds,
          eta_minutes: Math.round(h.readiness.ttdc.t_travel_seconds / 60),
          flood_penalty_minutes: Math.round(
            h.readiness.ttdc.t_flood_penalty_seconds / 60,
          ),
          tier: h.staticData.tier,
        },
        geometry: {
          type: "Point",
          coordinates: h.staticData.location.coordinates,
        },
      };
    }),
  };
}

export function buildCorridorsGeoJson(
  corridors: ReadonlyArray<Corridor>,
): GeoJsonFeatureCollection<
  CorridorNodeProperties,
  { type: "Point"; coordinates: LngLat }
> {
  return {
    type: "FeatureCollection",
    features: corridors.map((c) => ({
      type: "Feature",
      properties: {
        id: c.id,
        name: c.name,
        connects: c.connects,
        road_class: c.road_class,
      },
      geometry: {
        type: "Point",
        coordinates: c.reference_point.coordinates,
      },
    })),
  };
}

export interface ExecutedVoiceResult {
  ok: boolean;
  message: string;
  command: VoiceTriageCommand | null;
}

function findHospitalByAlias(
  transcript: string,
  hospitals: ReadonlyArray<HospitalRecord>,
): HospitalRecord | undefined {
  const normalized = transcript.toLowerCase();
  return hospitals.find((h) => {
    const firstWord = h.staticData.short_name.toLowerCase().split(/[\s(]+/)[0];
    const idPrefix = h.staticData.id.split("-")[0];
    const candidates = [firstWord, idPrefix].filter(
      (token): token is string => token !== undefined && token.length >= 3,
    );
    return candidates.some((token) =>
      new RegExp(`\\b${token}\\b`).test(normalized),
    );
  });
}

/**
 * Parses and executes a voice/text command through the operational store.
 * Never echoes raw phone numbers, emails, or 12-digit IDs back into UI state.
 */
export function executeVoiceCommand(
  transcript: string,
  inputMode: "text" | "voice",
  store: Pick<
    OperationalStoreState,
    | "submitVoiceTriage"
    | "setFloodsActive"
    | "holdBed"
    | "selectHospital"
    | "sendPreAlert"
    | "selectedHospitalId"
    | "hospitals"
  >,
): ExecutedVoiceResult {
  const parsed = store.submitVoiceTriage(transcript, inputMode);
  if (!parsed.ok || !parsed.data) {
    return {
      ok: false,
      message:
        parsed.error ??
        "Command blocked or unrecognized. Try 'activate floods' or 'switch to KEM'.",
      command: null,
    };
  }

  const rawCmd = parsed.data;
  const aliasHospital = rawCmd.targetHospitalId
    ? undefined
    : findHospitalByAlias(transcript, store.hospitals);
  const resolvedHospitalId =
    rawCmd.targetHospitalId ?? aliasHospital?.staticData.id ?? null;
  const cmd: VoiceTriageCommand =
    resolvedHospitalId && !rawCmd.targetHospitalId
      ? { ...rawCmd, targetHospitalId: resolvedHospitalId, confidence: "high" }
      : rawCmd;
  const targetId = resolvedHospitalId ?? store.selectedHospitalId;
  const target = store.hospitals.find((h) => h.staticData.id === targetId);
  const targetName = target?.staticData.short_name ?? "selected hospital";

  switch (cmd.intent) {
    case "ACTIVATE_FLOODS":
      store.setFloodsActive(true);
      return {
        ok: true,
        message:
          "Simulated monsoon flood overlay activated. Routes recomputed.",
        command: cmd,
      };
    case "CLEAR_FLOODS":
      store.setFloodsActive(false);
      return {
        ok: true,
        message: "Simulated flood overlay cleared. Direct routes restored.",
        command: cmd,
      };
    case "HOLD_BED": {
      const res = store.holdBed(targetId);
      return {
        ok: res.ok,
        message: res.ok
          ? `15-min simulated ICU soft-lock held at ${targetName}.`
          : (res.error ?? "Unable to hold ICU bed."),
        command: cmd,
      };
    }
    case "OVERRIDE_HOSPITAL": {
      if (!cmd.targetHospitalId) {
        return {
          ok: false,
          message:
            "Specify a verified Mumbai hospital name (e.g. 'switch to KEM').",
          command: cmd,
        };
      }
      const res = store.selectHospital(cmd.targetHospitalId);
      return {
        ok: res.ok,
        message: res.ok
          ? `Active route switched to ${targetName}. ER view synced.`
          : (res.error ?? "Unable to switch destination."),
        command: cmd,
      };
    }
    case "SEND_PRE_ALERT": {
      const res = store.sendPreAlert({ hospitalId: targetId });
      return {
        ok: res.ok,
        message: res.ok
          ? `Simulated ER pre-alert queued for ${targetName}.`
          : (res.error ?? "Unable to send pre-alert."),
        command: cmd,
      };
    }
    case "SHOW_STATUS": {
      const eta = target
        ? formatMinutes(target.readiness.ttdc.t_travel_seconds)
        : "unknown";
      return {
        ok: true,
        message: `Destination ${targetName} · ETA ${eta} (Simulation).`,
        command: cmd,
      };
    }
    default:
      return {
        ok: false,
        message:
          "Try: 'activate floods', 'clear floods', 'switch to KEM', 'hold bed', or 'send pre-alert'.",
        command: cmd,
      };
  }
}
