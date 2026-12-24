import type {
  AcuityLevel,
  BayPrepStatus,
  BedLock,
  BedLockEvent,
  DataProvenance,
  HospitalSpecialty,
} from "../../../../../packages/contracts/src/index";
import type {
  FamilyTrackToken,
  HospitalRecord,
  PreAlertRecord,
} from "../../lib/operational-types";

export interface SimulatedVitals {
  hr: number;
  spo2: number;
  spo2Warn: boolean;
  bp: string;
  bayName: string;
  preHospitalTags: ReadonlyArray<string>;
}

export interface ErBaySlot {
  id: string;
  name: string;
  status: "Ready" | "Preparing" | "Occupied";
  unitLabel: string;
  teamLabel: string;
}

export interface CapacityAdjusterItem {
  key: "cardiac_icu" | "general_icu" | "ventilators" | "blood_o_neg";
  label: string;
  count: number;
  unit: string;
}

export interface SessionLogEntry {
  id: string;
  timestampIso: string;
  badge: string;
  tone: "emerald" | "vermilion" | "ochre" | "crimson" | "neutral";
  actor: string;
  message: string;
}

export const CORRIDOR_STEPS = [
  "Dispatched",
  "En Route",
  "Arriving",
  "Handover",
] as const;

export const ALLOWED_FAMILY_VIEW_KEYS = [
  "transferAlias",
  "destinationName",
  "destinationWard",
  "coarseEtaMinutes",
  "etaLabel",
  "bayStatus",
  "lockState",
  "corridorStepIndex",
  "corridorStepLabel",
  "progressPercent",
  "floodsActive",
  "dataProvenance",
] as const;

export interface FamilyEtaView {
  transferAlias: string;
  destinationName: string;
  destinationWard: string;
  coarseEtaMinutes: number;
  etaLabel: string;
  bayStatus: BayPrepStatus;
  lockState: BedLock["state"] | "NONE";
  corridorStepIndex: number;
  corridorStepLabel: (typeof CORRIDOR_STEPS)[number];
  progressPercent: number;
  floodsActive: boolean;
  dataProvenance: DataProvenance;
}

function stableHash(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function deriveBackupHospitals(
  hospitals: ReadonlyArray<HospitalRecord>,
  currentHospitalId: string,
  limit = 3,
): Array<HospitalRecord> {
  return hospitals
    .filter(
      (h) =>
        h.staticData.id !== currentHospitalId &&
        (h.readiness.available_icu_beds ?? 0) > 0,
    )
    .sort((a, b) => {
      if (a.readiness.eligible !== b.readiness.eligible) {
        return a.readiness.eligible ? -1 : 1;
      }
      return (
        a.readiness.ttdc.ttdc_total_seconds -
        b.readiness.ttdc.ttdc_total_seconds
      );
    })
    .slice(0, limit);
}

const PRE_HOSPITAL_TAGS: Readonly<
  Partial<Record<HospitalSpecialty, ReadonlyArray<string>>>
> = {
  cardiac: ["Aspirin protocol", "O₂ 4L / min", "IV line open", "ECG relayed"],
  cath_lab: ["Aspirin protocol", "O₂ 4L / min", "IV line open", "ECG relayed"],
  trauma: ["Cervical collar", "Bleeding controlled", "IV fluids", "Splint set"],
  stroke: [
    "Blood glucose checked",
    "Airway clear",
    "Head elevated",
    "CT standby",
  ],
  icu: [
    "O₂ support active",
    "IV access patent",
    "Continuous SpO₂",
    "Airway monitored",
  ],
};

export function deriveBayName(capability: HospitalSpecialty): string {
  switch (capability) {
    case "cath_lab":
    case "cardiac":
      return "Cath Bay 2";
    case "trauma":
    case "orthopedics":
      return "Trauma Bay 1";
    case "stroke":
    case "neuro":
      return "Stroke CT Bay";
    case "burns":
      return "Burns Resus Bay";
    default:
      return "ICU Resus Bay 1";
  }
}

export function deriveVitalsForAlert(
  alert: Pick<PreAlertRecord, "alertId" | "acuity" | "requiredCapability">,
  pulseOffset = 0,
): SimulatedVitals {
  const seed = stableHash(alert.alertId);
  const acuityBase: Record<
    AcuityLevel,
    { hr: number; spo2: number; bp: string }
  > = {
    ESI_1: { hr: 114, spo2: 91, bp: "94/62" },
    ESI_2: { hr: 102, spo2: 94, bp: "106/68" },
    ESI_3: { hr: 88, spo2: 97, bp: "120/78" },
    ESI_4: { hr: 78, spo2: 98, bp: "122/80" },
  };
  const base = acuityBase[alert.acuity];
  const jitter = (seed % 5) - 2;
  const wave = pulseOffset % 3 === 0 ? 1 : pulseOffset % 3 === 1 ? 0 : -1;
  const spo2 = Math.min(99, Math.max(88, base.spo2 + (seed % 2)));

  return {
    hr: Math.max(58, base.hr + jitter + wave),
    spo2,
    spo2Warn: spo2 <= 93,
    bp: base.bp,
    bayName: deriveBayName(alert.requiredCapability),
    preHospitalTags:
      PRE_HOSPITAL_TAGS[alert.requiredCapability] ??
      PRE_HOSPITAL_TAGS.icu ??
      [],
  };
}

export function deriveCorridorProgress(
  etaSeconds: number,
  bayStatus: BayPrepStatus,
  lockState: BedLock["state"] | "NONE",
): {
  stepIndex: number;
  stepLabel: (typeof CORRIDOR_STEPS)[number];
  progressPercent: number;
} {
  if (etaSeconds <= 0) {
    return {
      stepIndex: 3,
      stepLabel: CORRIDOR_STEPS[3],
      progressPercent: 100,
    };
  }
  if (
    etaSeconds <= 240 ||
    (bayStatus === "READY" && lockState === "CONFIRMED")
  ) {
    return {
      stepIndex: 2,
      stepLabel: CORRIDOR_STEPS[2],
      progressPercent: Math.max(
        76,
        Math.min(96, Math.round(100 - etaSeconds / 15)),
      ),
    };
  }
  if (etaSeconds <= 1500) {
    return {
      stepIndex: 1,
      stepLabel: CORRIDOR_STEPS[1],
      progressPercent: Math.max(
        28,
        Math.min(78, Math.round(92 - etaSeconds / 22)),
      ),
    };
  }
  return {
    stepIndex: 0,
    stepLabel: CORRIDOR_STEPS[0],
    progressPercent: 18,
  };
}

export function deriveErBays(
  capability: HospitalSpecialty,
  unitId: string,
  bayStatus: BayPrepStatus,
): Array<ErBaySlot> {
  const primaryName = deriveBayName(capability);
  const mappedStatus: ErBaySlot["status"] =
    bayStatus === "READY"
      ? "Ready"
      : bayStatus === "PREPARING"
        ? "Preparing"
        : "Preparing";

  return [
    {
      id: "bay-primary",
      name: primaryName,
      status: mappedStatus,
      unitLabel: `${unitId} (Inbound)`,
      teamLabel: "Resus Lead · Duty Nurse",
    },
    {
      id: "bay-trauma-2",
      name: "Trauma Bay 2",
      status: "Ready",
      unitLabel: "Standby (Open)",
      teamLabel: "Trauma Surgeon · Imaging Tech",
    },
    {
      id: "bay-ct-stroke",
      name: "Stroke CT Bay",
      status: "Ready",
      unitLabel: "Standby (Open)",
      teamLabel: "Neurology On-Call · CT Nurse",
    },
  ];
}

export function deriveCapacityAdjusters(
  hospital: HospitalRecord,
): Array<CapacityAdjusterItem> {
  const freeIcu = hospital.readiness.available_icu_beds ?? 0;
  const seed = stableHash(hospital.staticData.id);
  return [
    {
      key: "cardiac_icu",
      label: "Cardiac ICU",
      count: Math.max(
        0,
        Math.min(freeIcu, Math.max(1, Math.ceil(freeIcu / 2))),
      ),
      unit: "beds",
    },
    {
      key: "general_icu",
      label: "General ICU",
      count: freeIcu,
      unit: "beds",
    },
    {
      key: "ventilators",
      label: "Ventilators",
      count: freeIcu + (seed % 3) + 1,
      unit: "units",
    },
    {
      key: "blood_o_neg",
      label: "O− Blood Units",
      count: 4 + (seed % 7),
      unit: "bags",
    },
  ];
}

export function formatIstTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "--:--:--";
  }
  const formatted = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
  return `${formatted} IST`;
}

function toneForLockState(state: BedLock["state"]): SessionLogEntry["tone"] {
  switch (state) {
    case "CONFIRMED":
      return "emerald";
    case "SOFT_LOCKED":
      return "vermilion";
    case "EXPIRED":
      return "ochre";
    case "RELEASED":
      return "crimson";
    default:
      return "neutral";
  }
}

export function buildActivityLog(
  events: ReadonlyArray<BedLockEvent>,
  alerts: ReadonlyArray<PreAlertRecord>,
  sessionEntries: ReadonlyArray<SessionLogEntry>,
): Array<SessionLogEntry> {
  const lockItems: Array<SessionLogEntry> = events.map((ev) => ({
    id: `lock-${ev.event_id}`,
    timestampIso: ev.created_at,
    badge: `${ev.from_state} → ${ev.to_state}`,
    tone: toneForLockState(ev.to_state),
    actor: ev.actor_role.replaceAll("_", " "),
    message: `${ev.bed_id}: ${ev.reason}`,
  }));

  const alertItems: Array<SessionLogEntry> = alerts.map((alert) => ({
    id: `alert-${alert.alertId}`,
    timestampIso: alert.acknowledgedAt ?? alert.createdAt,
    badge: alert.acknowledged ? "PRE-ALERT ACK" : "PRE-ALERT",
    tone: alert.acknowledged ? "emerald" : "vermilion",
    actor: "ER DESK",
    message: `Transfer ${alert.transferId} · Bay status ${alert.bayStatus}`,
  }));

  return [...sessionEntries, ...lockItems, ...alertItems].sort(
    (a, b) => Date.parse(b.timestampIso) - Date.parse(a.timestampIso),
  );
}

/**
 * Privacy-safe projection for the public `/track/:token` view.
 * Explicitly excludes patient names, phone numbers, Aadhaar, street addresses,
 * clinical summaries, transcripts, and raw vitals.
 */
export function projectFamilyEtaView(
  record: FamilyTrackToken,
  hospital: HospitalRecord | undefined,
  ambulanceUnitId?: string,
): FamilyEtaView {
  const coarseEtaMinutes = Math.max(0, Math.round(record.etaSeconds / 60));
  const { stepIndex, stepLabel, progressPercent } = deriveCorridorProgress(
    record.etaSeconds,
    record.bayStatus,
    record.lockState,
  );
  const transferSuffix = record.transferId.slice(-3).toUpperCase();
  const transferAlias = ambulanceUnitId
    ? ambulanceUnitId
    : `UNIT-${transferSuffix}`;

  return {
    transferAlias,
    destinationName: hospital?.staticData.name ?? record.destinationName,
    destinationWard:
      hospital?.staticData.ward_or_zone ?? "Mumbai Emergency Corridor",
    coarseEtaMinutes,
    etaLabel:
      coarseEtaMinutes <= 0 ? "Arriving now" : `~${coarseEtaMinutes} min`,
    bayStatus: record.bayStatus,
    lockState: record.lockState,
    corridorStepIndex: stepIndex,
    corridorStepLabel: stepLabel,
    progressPercent,
    floodsActive: record.floodsActive,
    dataProvenance: record.dataProvenance,
  };
}

export function formatPhoneTelHref(phone: string): string {
  return `tel:${phone.replaceAll(/[^+\d]/g, "")}`;
}

export function formatLockBadgeLabel(
  lock: BedLock | undefined,
  nowMs: number,
): {
  label: string;
  tone: "emerald" | "vermilion" | "ochre" | "crimson" | "neutral";
} {
  if (!lock) {
    return { label: "NO ACTIVE LOCK", tone: "neutral" };
  }
  if (lock.state === "CONFIRMED") {
    return { label: "CONFIRMED", tone: "emerald" };
  }
  if (lock.state === "RELEASED") {
    return { label: "RELEASED", tone: "crimson" };
  }
  if (lock.state === "EXPIRED") {
    return { label: "EXPIRED", tone: "ochre" };
  }
  if (lock.state === "SOFT_LOCKED") {
    const remainingMs = lock.lock_expires_at
      ? Math.max(0, Date.parse(lock.lock_expires_at) - nowMs)
      : 0;
    const totalSec = Math.ceil(remainingMs / 1000);
    const mins = String(Math.floor(totalSec / 60)).padStart(2, "0");
    const secs = String(totalSec % 60).padStart(2, "0");
    return {
      label: `SOFT_LOCKED · ${mins}:${secs}`,
      tone: remainingMs <= 180_000 ? "ochre" : "emerald",
    };
  }
  return { label: lock.state, tone: "neutral" };
}
