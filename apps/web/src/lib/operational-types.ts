import type {
  AcuityLevel,
  ActorRole,
  BayPrepStatus,
  BedClass,
  BedLock,
  BedLockEvent,
  CityPack,
  Corridor,
  DataProvenance,
  EmergencyNumber,
  FloodZone,
  Hospital,
  HospitalReadiness,
  HospitalSpecialty,
} from "../../../../packages/contracts/src/index";

export type OperationalMode = "simulation" | "operations";

export type TrafficLevel = "normal" | "congested" | "severe";

export type SessionRole = "PARAMEDIC" | "ER_COORDINATOR" | "DISPATCH_OPERATOR";

export interface SessionInfo {
  role: SessionRole;
  displayName: string;
  unitId: string | null;
  signedInAt: string;
  isPreview: boolean;
}

export interface SignInInput {
  role: SessionRole;
  displayName: string;
  unitId?: string;
}

export interface EnvironmentState {
  floodsActive: boolean;
  trafficLevel: TrafficLevel;
  offlineQueued: boolean;
}

export interface HospitalRecord {
  staticData: Hospital;
  readiness: HospitalReadiness;
  simulatedBedCapacity: number;
  baseTravelSeconds: number;
  bayPrepSeconds: number;
  intersectingFloodZoneIds: Array<string>;
}

export interface ActiveIncident {
  transferId: string;
  acuity: AcuityLevel;
  requiredCapabilities: Array<HospitalSpecialty>;
  chiefComplaint: string;
  ambulanceUnitId: string;
  originCoordinates: [number, number];
  originLabel: string;
  selectedHospitalId: string;
  startedAt: string;
  dataProvenance: DataProvenance;
}

export type BayChecklistKey =
  | "bay_cleared"
  | "team_paged"
  | "ventilator_staged"
  | "imaging_notified"
  | "blood_bank_alerted";

export interface BayChecklistItem {
  key: BayChecklistKey;
  label: string;
  completed: boolean;
  updatedAt: string | null;
}

export interface PreAlertRecord {
  alertId: string;
  transferId: string;
  hospitalId: string;
  lockId: string | null;
  acuity: AcuityLevel;
  requiredCapability: HospitalSpecialty;
  etaSeconds: number;
  lockExpiresAt: string | null;
  scrubbedSummary: string;
  bayStatus: BayPrepStatus;
  acknowledged: boolean;
  acknowledgedAt: string | null;
  checklist: Array<BayChecklistItem>;
  createdAt: string;
  dataProvenance: DataProvenance;
}

export interface FamilyTrackToken {
  token: string;
  alertId: string;
  transferId: string;
  destinationHospitalId: string;
  destinationName: string;
  destinationAddress: string;
  etaSeconds: number;
  bayStatus: BayPrepStatus;
  lockState: BedLock["state"] | "NONE";
  floodsActive: boolean;
  createdAt: string;
  expiresAt: string;
  dataProvenance: DataProvenance;
}

export interface VoiceTriageCommand {
  intent:
    | "ACTIVATE_FLOODS"
    | "CLEAR_FLOODS"
    | "HOLD_BED"
    | "OVERRIDE_HOSPITAL"
    | "SEND_PRE_ALERT"
    | "SHOW_STATUS"
    | "UNKNOWN";
  summary: string;
  targetHospitalId: string | null;
  confidence: "high" | "low";
}

export interface VoiceTriageState {
  lastTranscript: string | null;
  parsedCommand: VoiceTriageCommand | null;
  inputMode: "text" | "voice";
  updatedAt: string | null;
}

export interface ActionResult<T = undefined> {
  ok: boolean;
  error?: string;
  data?: T;
}

export interface SendPreAlertInput {
  hospitalId: string;
  transferId?: string;
  lockId?: string | null;
  acuity?: AcuityLevel;
  requiredCapability?: HospitalSpecialty;
  scrubbedSummary?: string;
}

export interface OperationalSeed {
  cityPack: CityPack;
  cityMeta: {
    cityId: string;
    cityName: string;
    verifiedAt: string;
    disclaimer: string;
    emergencyNumbers: Array<EmergencyNumber>;
    floodZones: Array<FloodZone>;
    corridors: Array<Corridor>;
  };
  hospitals: Array<HospitalRecord>;
  activeIncident: ActiveIncident;
  selectedHospitalId: string;
  bedLocks: Array<BedLock>;
  bedLockEvents: Array<BedLockEvent>;
  preAlerts: Array<PreAlertRecord>;
  familyTrackTokens: Record<string, FamilyTrackToken>;
  environment: EnvironmentState;
}

/**
 * Adapter boundary separating portal UI & store transitions from the
 * underlying data source. Milestone M1 uses `createSimulationAdapter`;
 * Milestone M2 swaps in an HTTP/SSE Neon PostGIS adapter behind the same
 * interface without rewriting portal components.
 */
export interface OperationalAdapter {
  readonly kind: "simulation" | "api";
  loadSeed: (environment?: Partial<EnvironmentState>) => OperationalSeed;
  recomputeReadiness: (
    hospitals: Array<HospitalRecord>,
    locks: Array<BedLock>,
    environment: EnvironmentState,
    requiredCapabilities: Array<HospitalSpecialty>,
    nowIso: string,
  ) => Array<HospitalRecord>;
  parseVoiceTriage: (
    transcript: string,
    hospitals: Array<HospitalRecord>,
  ) => VoiceTriageCommand;
  nowMs: () => number;
}

export interface OperationalState {
  mode: OperationalMode;
  session: SessionInfo | null;
  environment: EnvironmentState;
  cityMeta: OperationalSeed["cityMeta"];
  hospitals: Array<HospitalRecord>;
  capabilityFilter: HospitalSpecialty | null;
  searchQuery: string;
  activeIncident: ActiveIncident;
  selectedHospitalId: string;
  bedLocks: Array<BedLock>;
  bedLockEvents: Array<BedLockEvent>;
  preAlerts: Array<PreAlertRecord>;
  familyTrackTokens: Record<string, FamilyTrackToken>;
  voiceTriage: VoiceTriageState;
  queuedActionCount: number;
  lastUpdatedAt: string;
  adapterKind: OperationalAdapter["kind"];
}

export interface OperationalActions {
  setMode: (mode: OperationalMode) => void;
  signIn: (input: SignInInput) => ActionResult<SessionInfo>;
  signOut: () => void;
  toggleFloods: () => void;
  setFloodsActive: (active: boolean) => void;
  setTrafficLevel: (level: TrafficLevel) => void;
  toggleOfflineQueued: () => void;
  setOfflineQueued: (queued: boolean) => void;
  setCapabilityFilter: (specialty: HospitalSpecialty | null) => void;
  setSearchQuery: (query: string) => void;
  selectHospital: (hospitalId: string) => ActionResult<string>;
  holdBed: (
    hospitalId: string,
    bedClass?: BedClass,
    reason?: string,
  ) => ActionResult<BedLock>;
  confirmBed: (lockId: string, actorRole?: ActorRole) => ActionResult<BedLock>;
  releaseBed: (
    lockId: string,
    reason?: string,
    actorRole?: ActorRole,
  ) => ActionResult<BedLock>;
  redirectBed: (
    lockId: string,
    targetHospitalId: string,
    reason?: string,
  ) => ActionResult<BedLock>;
  simulateIcuContention: () => ActionResult<BedLock>;
  tickLocks: (nowMs?: number) => number;
  sendPreAlert: (input: SendPreAlertInput) => ActionResult<PreAlertRecord>;
  acknowledgePreAlert: (alertId: string) => ActionResult<PreAlertRecord>;
  setBayStatus: (
    alertId: string,
    status: BayPrepStatus,
  ) => ActionResult<PreAlertRecord>;
  toggleBayChecklistItem: (
    alertId: string,
    itemKey: BayChecklistKey,
  ) => ActionResult<PreAlertRecord>;
  createTrackToken: (alertId: string) => ActionResult<FamilyTrackToken>;
  resolveTrackToken: (token: string) => FamilyTrackToken | null;
  submitVoiceTriage: (
    transcript: string,
    inputMode?: "text" | "voice",
  ) => ActionResult<VoiceTriageCommand>;
  clearVoiceTriage: () => void;
  resetSimulation: () => void;
}

export type OperationalStoreState = OperationalState & OperationalActions;

export const BED_LOCK_TTL_MS = 15 * 60 * 1000;
export const TRACK_TOKEN_TTL_MS = 6 * 60 * 60 * 1000;

export const DEFAULT_BAY_CHECKLIST_TEMPLATE: ReadonlyArray<{
  key: BayChecklistKey;
  label: string;
}> = [
  { key: "bay_cleared", label: "Resuscitation bay cleared" },
  { key: "team_paged", label: "Specialty team paged" },
  { key: "ventilator_staged", label: "Ventilator and monitor staged" },
  { key: "imaging_notified", label: "CT / imaging suite notified" },
  { key: "blood_bank_alerted", label: "Blood bank standby confirmed" },
];
