import type {
  BedLock,
  Hospital,
  HospitalOwnership,
} from "../../../../../packages/contracts/src/index";
import { formatSpecialtyLabel } from "../../lib/format";
import type { HospitalRecord } from "../../lib/operational-types";

export type HospitalFilterId =
  "all" | "icu" | "cardiac" | "trauma" | "stroke" | "public" | "private";

export interface HospitalFilterOption {
  id: HospitalFilterId;
  label: string;
  description: string;
}

export const HOSPITAL_FILTERS: ReadonlyArray<HospitalFilterOption> = [
  {
    id: "all",
    label: "All Hospitals",
    description: "All 24 verified Mumbai City Pack facilities",
  },
  {
    id: "icu",
    label: "ICU Ready",
    description: "Facilities with simulated open ICU beds",
  },
  {
    id: "cardiac",
    label: "Heart Lab",
    description: "Verified cardiac or cath lab capability",
  },
  {
    id: "trauma",
    label: "Trauma",
    description: "Verified trauma specialty listed",
  },
  {
    id: "stroke",
    label: "Stroke",
    description: "Verified stroke unit listed",
  },
  {
    id: "public",
    label: "BMC Public",
    description: "Public municipal and government hospitals",
  },
  {
    id: "private",
    label: "Private",
    description: "Private and charitable trust hospitals",
  },
];

export function matchesHospitalFilter(
  record: HospitalRecord,
  filterId: HospitalFilterId,
): boolean {
  const { ownership, specialties } = record.staticData;
  switch (filterId) {
    case "all":
      return true;
    case "icu":
      return (record.readiness.available_icu_beds ?? 0) > 0;
    case "cardiac":
      return (
        specialties.includes("cardiac") || specialties.includes("cath_lab")
      );
    case "trauma":
      return specialties.includes("trauma");
    case "stroke":
      return specialties.includes("stroke");
    case "public":
      return ownership === "public";
    case "private":
      return ownership === "private" || ownership === "trust";
  }
}

export function matchesHospitalSearch(
  record: HospitalRecord,
  rawQuery: string,
): boolean {
  const query = rawQuery.trim().toLowerCase();
  if (!query) {
    return true;
  }
  const {
    name,
    short_name: shortName,
    ward_or_zone: ward,
    address,
    ownership,
    corridor_region: region,
    specialties,
  } = record.staticData;

  const haystack = [
    name,
    shortName,
    ward,
    address,
    ownership,
    region.replaceAll("_", " "),
    ...specialties,
    ...specialties.map((s) => formatSpecialtyLabel(s)),
  ]
    .join(" ")
    .toLowerCase();

  return haystack.includes(query);
}

export function filterHospitals(
  hospitals: ReadonlyArray<HospitalRecord>,
  filterId: HospitalFilterId,
  searchQuery: string,
): Array<HospitalRecord> {
  return hospitals.filter(
    (h) =>
      matchesHospitalFilter(h, filterId) &&
      matchesHospitalSearch(h, searchQuery),
  );
}

export interface TtdcSegment {
  key: "base" | "traffic" | "flood" | "bay" | "uncertainty";
  label: string;
  seconds: number;
  detail: string;
  toneClass: string;
}

export interface TtdcBreakdownView {
  baseDriveSeconds: number;
  trafficDeltaSeconds: number;
  floodPenaltySeconds: number;
  bayPrepSeconds: number;
  uncertaintySeconds: number;
  totalSeconds: number;
  segments: Array<TtdcSegment>;
}

/**
 * Splits ttdc_total_seconds into non-overlapping integer components so
 * baseDrive + trafficDelta + flood + bayPrep + uncertainty === total always holds.
 */
export function computeTtdcBreakdown(
  record: HospitalRecord,
): TtdcBreakdownView {
  const {
    ttdc,
    confidence_tier: tier,
    intersecting_flood_zone_ids: zones,
  } = record.readiness;
  const trafficDeltaSeconds = Math.max(
    0,
    ttdc.t_travel_seconds - record.baseTravelSeconds,
  );
  const baseDriveSeconds = ttdc.t_travel_seconds - trafficDeltaSeconds;

  const segments: Array<TtdcSegment> = [
    {
      key: "base",
      label: "Base Drive",
      seconds: baseDriveSeconds,
      detail: "Baseline corridor transit from Dadar pickup (~30 km/h est.)",
      toneClass: "bg-on-surface/75",
    },
    {
      key: "traffic",
      label: "Traffic Delay",
      seconds: trafficDeltaSeconds,
      detail:
        trafficDeltaSeconds > 0
          ? "Added congestion multiplier from active traffic state"
          : "No congestion multiplier applied",
      toneClass: "bg-tactical-ochre",
    },
    {
      key: "flood",
      label: "Flood Detour",
      seconds: ttdc.t_flood_penalty_seconds,
      detail:
        zones.length > 0
          ? `Avoids ${zones.length} active flood zone${zones.length === 1 ? "" : "s"}`
          : "No active monsoon flood detour on corridor",
      toneClass: "bg-arterial-crimson",
    },
    {
      key: "bay",
      label: "Bay Prep",
      seconds: ttdc.t_bay_prep_seconds,
      detail: `Simulated ER intake readiness (${record.staticData.tier} tier)`,
      toneClass: "bg-surgical-emerald",
    },
    {
      key: "uncertainty",
      label: "Signal Buffer",
      seconds: ttdc.t_uncertainty_buffer_seconds,
      detail: `Confidence margin for ${tier} data tier`,
      toneClass: "bg-signal-vermilion",
    },
  ];

  return {
    baseDriveSeconds,
    trafficDeltaSeconds,
    floodPenaltySeconds: ttdc.t_flood_penalty_seconds,
    bayPrepSeconds: ttdc.t_bay_prep_seconds,
    uncertaintySeconds: ttdc.t_uncertainty_buffer_seconds,
    totalSeconds: ttdc.ttdc_total_seconds,
    segments,
  };
}

const OWNERSHIP_LABELS: Record<HospitalOwnership, string> = {
  public: "BMC Public",
  trust: "Charitable Trust",
  private: "Private",
};

export function formatOwnershipLabel(ownership: HospitalOwnership): string {
  return OWNERSHIP_LABELS[ownership];
}

export interface DialablePhone {
  display: string;
  href: string;
  kind: "Emergency" | "Boardline";
}

export function getDialablePhone(hospital: Hospital): DialablePhone | null {
  const raw = hospital.phone_emergency ?? hospital.phone_boardline;
  if (!raw) {
    return null;
  }
  const hrefDigits = raw.replaceAll(/[^+\d]/g, "");
  return {
    display: raw,
    href: `tel:${hrefDigits}`,
    kind: hospital.phone_emergency ? "Emergency" : "Boardline",
  };
}

export function formatEstimatedDistanceKm(baseTravelSeconds: number): string {
  const km = (baseTravelSeconds / 3600) * 30;
  return `${km.toFixed(1)} km`;
}

export function findActiveLockForHospital(
  locks: ReadonlyArray<BedLock>,
  hospitalId: string,
): BedLock | null {
  return (
    locks.find(
      (lock) =>
        lock.hospital_id === hospitalId &&
        (lock.state === "SOFT_LOCKED" || lock.state === "CONFIRMED"),
    ) ?? null
  );
}

export function getWindowedHospitals(
  hospitals: ReadonlyArray<HospitalRecord>,
  currentIndex: number,
  windowSize = 6,
): Array<HospitalRecord> {
  if (hospitals.length <= windowSize) {
    return [...hospitals];
  }
  const half = Math.floor(windowSize / 2);
  let start = Math.max(0, currentIndex - half);
  if (start + windowSize > hospitals.length) {
    start = hospitals.length - windowSize;
  }
  return hospitals.slice(start, start + windowSize);
}
