import { create } from "zustand";
import { useShallow } from "zustand/react/shallow";
import {
  BedLockSchema,
  containsDisallowedPii,
  isValidBedLockTransition,
} from "../../../../packages/contracts/src/index";
import type {
  ActorRole,
  BedClass,
  BedLock,
  BedLockEvent,
  BedLockState,
} from "../../../../packages/contracts/src/index";
import {
  BED_LOCK_TTL_MS,
  DEFAULT_BAY_CHECKLIST_TEMPLATE,
  TRACK_TOKEN_TTL_MS,
} from "./operational-types";
import type {
  FamilyTrackToken,
  HospitalRecord,
  OperationalAdapter,
  OperationalState,
  OperationalStoreState,
  PreAlertRecord,
  SessionInfo,
} from "./operational-types";
import { createSimulationAdapter } from "./simulation-adapter";

let seqCounter = 1;
function nextId(prefix: string): string {
  seqCounter += 1;
  return `${prefix}-${seqCounter.toString(36).padStart(4, "0")}`;
}

function generateTrackTokenValue(seed: string): string {
  const randomPart =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID().replaceAll("-", "").slice(0, 12)
      : nextId("tk").replaceAll("-", "");
  return `czt_${seed.slice(-4)}_${randomPart}`.toLowerCase();
}

function buildLockEvent(
  bedId: string,
  transferId: string,
  fromState: BedLockState,
  toState: BedLockState,
  actorRole: ActorRole,
  reason: string,
  nowIso: string,
): BedLockEvent {
  return {
    event_id: nextId("ev"),
    bed_id: bedId,
    transfer_id: transferId,
    from_state: fromState,
    to_state: toState,
    actor_role: actorRole,
    reason,
    created_at: nowIso,
  };
}

function initialStateFromAdapter(
  adapter: OperationalAdapter,
): OperationalState {
  const seed = adapter.loadSeed();
  const nowIso = new Date(adapter.nowMs()).toISOString();
  return {
    mode: "simulation",
    session: null,
    environment: seed.environment,
    cityMeta: seed.cityMeta,
    hospitals: seed.hospitals,
    capabilityFilter: null,
    searchQuery: "",
    activeIncident: seed.activeIncident,
    selectedHospitalId: seed.selectedHospitalId,
    bedLocks: seed.bedLocks,
    bedLockEvents: seed.bedLockEvents,
    preAlerts: seed.preAlerts,
    familyTrackTokens: seed.familyTrackTokens,
    voiceTriage: {
      lastTranscript: null,
      parsedCommand: null,
      inputMode: "text",
      updatedAt: null,
    },
    queuedActionCount: 0,
    lastUpdatedAt: nowIso,
    adapterKind: adapter.kind,
  };
}

function syncTrackTokens(
  tokens: Record<string, FamilyTrackToken>,
  preAlerts: ReadonlyArray<PreAlertRecord>,
  hospitals: ReadonlyArray<HospitalRecord>,
  locks: ReadonlyArray<BedLock>,
  floodsActive: boolean,
): Record<string, FamilyTrackToken> {
  const alertMap = new Map(preAlerts.map((a) => [a.alertId, a]));
  const hospitalMap = new Map(hospitals.map((h) => [h.staticData.id, h]));
  const lockMap = new Map(locks.map((l) => [l.bed_id, l]));
  const updated: Record<string, FamilyTrackToken> = {};

  for (const [tokenKey, token] of Object.entries(tokens)) {
    const alert = alertMap.get(token.alertId);
    if (!alert) {
      updated[tokenKey] = { ...token, floodsActive };
      continue;
    }
    const hospital = hospitalMap.get(alert.hospitalId);
    const lock = alert.lockId ? lockMap.get(alert.lockId) : undefined;
    updated[tokenKey] = {
      ...token,
      destinationHospitalId: alert.hospitalId,
      destinationName: hospital?.staticData.short_name ?? token.destinationName,
      destinationAddress:
        hospital?.staticData.address ?? token.destinationAddress,
      etaSeconds: hospital?.readiness.ttdc.t_travel_seconds ?? alert.etaSeconds,
      bayStatus: alert.bayStatus,
      lockState: lock?.state ?? "NONE",
      floodsActive,
    };
  }
  return updated;
}

export function createOperationalStore(
  adapter: OperationalAdapter = createSimulationAdapter(),
) {
  const defaultState = initialStateFromAdapter(adapter);

  return create<OperationalStoreState>()((set, get) => ({
    ...defaultState,

    setMode: (mode) =>
      set({
        mode,
        lastUpdatedAt: new Date(adapter.nowMs()).toISOString(),
      }),

    signIn: (input) => {
      const displayName = input.displayName.trim();
      if (!displayName) {
        return { ok: false, error: "Display name is required." };
      }
      const nowIso = new Date(adapter.nowMs()).toISOString();
      const session: SessionInfo = {
        role: input.role,
        displayName,
        unitId: input.unitId?.trim() || null,
        signedInAt: nowIso,
        isPreview: true,
      };
      set({
        mode: "operations",
        session,
        lastUpdatedAt: nowIso,
      });
      return { ok: true, data: session };
    },

    signOut: () =>
      set({
        mode: "simulation",
        session: null,
        lastUpdatedAt: new Date(adapter.nowMs()).toISOString(),
      }),

    toggleFloods: () => {
      const current = get();
      current.setFloodsActive(!current.environment.floodsActive);
    },

    setFloodsActive: (active) => {
      const state = get();
      const nowIso = new Date(adapter.nowMs()).toISOString();
      const environment = { ...state.environment, floodsActive: active };
      const hospitals = adapter.recomputeReadiness(
        state.hospitals,
        state.bedLocks,
        environment,
        state.activeIncident.requiredCapabilities,
        nowIso,
      );
      const hospitalMap = new Map(hospitals.map((h) => [h.staticData.id, h]));
      const preAlerts = state.preAlerts.map((alert) => {
        const hospital = hospitalMap.get(alert.hospitalId);
        return hospital
          ? {
              ...alert,
              etaSeconds: hospital.readiness.ttdc.t_travel_seconds,
            }
          : alert;
      });
      set({
        environment,
        hospitals,
        preAlerts,
        familyTrackTokens: syncTrackTokens(
          state.familyTrackTokens,
          preAlerts,
          hospitals,
          state.bedLocks,
          active,
        ),
        queuedActionCount: environment.offlineQueued
          ? state.queuedActionCount + 1
          : state.queuedActionCount,
        lastUpdatedAt: nowIso,
      });
    },

    setTrafficLevel: (trafficLevel) => {
      const state = get();
      const nowIso = new Date(adapter.nowMs()).toISOString();
      const environment = { ...state.environment, trafficLevel };
      const hospitals = adapter.recomputeReadiness(
        state.hospitals,
        state.bedLocks,
        environment,
        state.activeIncident.requiredCapabilities,
        nowIso,
      );
      const hospitalMap = new Map(hospitals.map((h) => [h.staticData.id, h]));
      const preAlerts = state.preAlerts.map((alert) => {
        const hospital = hospitalMap.get(alert.hospitalId);
        return hospital
          ? {
              ...alert,
              etaSeconds: hospital.readiness.ttdc.t_travel_seconds,
            }
          : alert;
      });
      set({
        environment,
        hospitals,
        preAlerts,
        familyTrackTokens: syncTrackTokens(
          state.familyTrackTokens,
          preAlerts,
          hospitals,
          state.bedLocks,
          environment.floodsActive,
        ),
        lastUpdatedAt: nowIso,
      });
    },

    toggleOfflineQueued: () => {
      const current = get();
      current.setOfflineQueued(!current.environment.offlineQueued);
    },

    setOfflineQueued: (offlineQueued) => {
      const state = get();
      const nowIso = new Date(adapter.nowMs()).toISOString();
      const environment = { ...state.environment, offlineQueued };
      const hospitals = adapter.recomputeReadiness(
        state.hospitals,
        state.bedLocks,
        environment,
        state.activeIncident.requiredCapabilities,
        nowIso,
      );
      set({
        environment,
        hospitals,
        queuedActionCount: offlineQueued ? state.queuedActionCount : 0,
        lastUpdatedAt: nowIso,
      });
    },

    setCapabilityFilter: (capabilityFilter) => set({ capabilityFilter }),

    setSearchQuery: (searchQuery) => set({ searchQuery }),

    selectHospital: (hospitalId) => {
      const state = get();
      const exists = state.hospitals.some(
        (h) => h.staticData.id === hospitalId,
      );
      if (!exists) {
        return { ok: false, error: `Unknown hospital id: ${hospitalId}` };
      }
      const nowIso = new Date(adapter.nowMs()).toISOString();
      set({
        selectedHospitalId: hospitalId,
        activeIncident: {
          ...state.activeIncident,
          selectedHospitalId: hospitalId,
        },
        queuedActionCount: state.environment.offlineQueued
          ? state.queuedActionCount + 1
          : state.queuedActionCount,
        lastUpdatedAt: nowIso,
      });
      return { ok: true, data: hospitalId };
    },

    holdBed: (
      hospitalId,
      bedClass: BedClass = "ICU_GENERAL",
      reason = "Soft-lock requested from portal",
    ) => {
      const state = get();
      const hospital = state.hospitals.find(
        (h) => h.staticData.id === hospitalId,
      );
      if (!hospital) {
        return { ok: false, error: "Selected hospital was not found." };
      }
      const availableBeds = hospital.readiness.available_icu_beds ?? 0;
      if (availableBeds <= 0) {
        return {
          ok: false,
          error: `No available simulated beds left at ${hospital.staticData.short_name}. Choose Rank #2 or another facility.`,
        };
      }
      const now = adapter.nowMs();
      const nowIso = new Date(now).toISOString();
      const existingAtHospital = state.bedLocks.filter(
        (l) => l.hospital_id === hospitalId,
      ).length;
      const newLock: BedLock = BedLockSchema.parse({
        bed_id: `bed-${hospitalId}-${String(existingAtHospital + 1).padStart(2, "0")}`,
        hospital_id: hospitalId,
        bed_class: bedClass,
        state: "SOFT_LOCKED",
        locked_by_transfer_id: state.activeIncident.transferId,
        lock_expires_at: new Date(now + BED_LOCK_TTL_MS).toISOString(),
        version: 1,
      });
      const bedLocks = [newLock, ...state.bedLocks];
      const hospitals = adapter.recomputeReadiness(
        state.hospitals,
        bedLocks,
        state.environment,
        state.activeIncident.requiredCapabilities,
        nowIso,
      );
      const event = buildLockEvent(
        newLock.bed_id,
        state.activeIncident.transferId,
        "AVAILABLE",
        "SOFT_LOCKED",
        "PARAMEDIC",
        reason,
        nowIso,
      );
      set({
        bedLocks,
        bedLockEvents: [event, ...state.bedLockEvents],
        hospitals,
        selectedHospitalId: hospitalId,
        activeIncident: {
          ...state.activeIncident,
          selectedHospitalId: hospitalId,
        },
        queuedActionCount: state.environment.offlineQueued
          ? state.queuedActionCount + 1
          : state.queuedActionCount,
        lastUpdatedAt: nowIso,
      });
      return { ok: true, data: newLock };
    },

    confirmBed: (lockId, actorRole = "ER_DOCTOR") => {
      const state = get();
      const target = state.bedLocks.find((l) => l.bed_id === lockId);
      if (!target) {
        return { ok: false, error: "Bed lock not found." };
      }
      if (!isValidBedLockTransition(target.state, "CONFIRMED")) {
        return {
          ok: false,
          error: `Cannot confirm bed lock from state ${target.state}.`,
        };
      }
      const nowIso = new Date(adapter.nowMs()).toISOString();
      const updatedLock: BedLock = {
        ...target,
        state: "CONFIRMED",
        lock_expires_at: null,
        version: target.version + 1,
      };
      const bedLocks = state.bedLocks.map((l) =>
        l.bed_id === lockId ? updatedLock : l,
      );
      const preAlerts = state.preAlerts.map((alert) =>
        alert.lockId === lockId
          ? {
              ...alert,
              lockExpiresAt: null,
              acknowledged: true,
              acknowledgedAt: alert.acknowledgedAt ?? nowIso,
            }
          : alert,
      );
      const event = buildLockEvent(
        lockId,
        target.locked_by_transfer_id ?? state.activeIncident.transferId,
        target.state,
        "CONFIRMED",
        actorRole,
        "Receiving ER confirmed reserved ICU bed",
        nowIso,
      );
      set({
        bedLocks,
        bedLockEvents: [event, ...state.bedLockEvents],
        preAlerts,
        familyTrackTokens: syncTrackTokens(
          state.familyTrackTokens,
          preAlerts,
          state.hospitals,
          bedLocks,
          state.environment.floodsActive,
        ),
        lastUpdatedAt: nowIso,
      });
      return { ok: true, data: updatedLock };
    },

    releaseBed: (
      lockId,
      reason = "Released by crew or ER coordinator",
      actorRole = "PARAMEDIC",
    ) => {
      const state = get();
      const target = state.bedLocks.find((l) => l.bed_id === lockId);
      if (!target) {
        return { ok: false, error: "Bed lock not found." };
      }
      if (!isValidBedLockTransition(target.state, "RELEASED")) {
        return {
          ok: false,
          error: `Cannot release bed lock from state ${target.state}.`,
        };
      }
      const nowIso = new Date(adapter.nowMs()).toISOString();
      const updatedLock: BedLock = {
        ...target,
        state: "RELEASED",
        lock_expires_at: null,
        version: target.version + 1,
      };
      const bedLocks = state.bedLocks.map((l) =>
        l.bed_id === lockId ? updatedLock : l,
      );
      const hospitals = adapter.recomputeReadiness(
        state.hospitals,
        bedLocks,
        state.environment,
        state.activeIncident.requiredCapabilities,
        nowIso,
      );
      const event = buildLockEvent(
        lockId,
        target.locked_by_transfer_id ?? state.activeIncident.transferId,
        target.state,
        "RELEASED",
        actorRole,
        reason,
        nowIso,
      );
      set({
        bedLocks,
        bedLockEvents: [event, ...state.bedLockEvents],
        hospitals,
        familyTrackTokens: syncTrackTokens(
          state.familyTrackTokens,
          state.preAlerts,
          hospitals,
          bedLocks,
          state.environment.floodsActive,
        ),
        queuedActionCount: state.environment.offlineQueued
          ? state.queuedActionCount + 1
          : state.queuedActionCount,
        lastUpdatedAt: nowIso,
      });
      return { ok: true, data: updatedLock };
    },

    redirectBed: (
      lockId,
      targetHospitalId,
      reason = "Redirected to alternate facility",
    ) => {
      const state = get();
      const currentLock = state.bedLocks.find((l) => l.bed_id === lockId);
      if (!currentLock) {
        return { ok: false, error: "Source bed lock not found." };
      }
      if (currentLock.hospital_id === targetHospitalId) {
        return {
          ok: false,
          error: "Destination hospital is already locked by this transfer.",
        };
      }
      if (!isValidBedLockTransition(currentLock.state, "RELEASED")) {
        return {
          ok: false,
          error: `Source lock in state ${currentLock.state} cannot be redirected.`,
        };
      }
      const targetHospital = state.hospitals.find(
        (h) => h.staticData.id === targetHospitalId,
      );
      if (!targetHospital) {
        return { ok: false, error: "Target hospital was not found." };
      }
      if ((targetHospital.readiness.available_icu_beds ?? 0) <= 0) {
        return {
          ok: false,
          error: `No available simulated beds at ${targetHospital.staticData.short_name}.`,
        };
      }

      const now = adapter.nowMs();
      const nowIso = new Date(now).toISOString();
      const releasedSource: BedLock = {
        ...currentLock,
        state: "RELEASED",
        lock_expires_at: null,
        version: currentLock.version + 1,
      };
      const existingAtTarget = state.bedLocks.filter(
        (l) => l.hospital_id === targetHospitalId,
      ).length;
      const newLock: BedLock = BedLockSchema.parse({
        bed_id: `bed-${targetHospitalId}-${String(existingAtTarget + 1).padStart(2, "0")}`,
        hospital_id: targetHospitalId,
        bed_class: currentLock.bed_class,
        state: "SOFT_LOCKED",
        locked_by_transfer_id:
          currentLock.locked_by_transfer_id ?? state.activeIncident.transferId,
        lock_expires_at: new Date(now + BED_LOCK_TTL_MS).toISOString(),
        version: 1,
      });

      const bedLocks = [
        newLock,
        ...state.bedLocks.map((l) =>
          l.bed_id === lockId ? releasedSource : l,
        ),
      ];
      const hospitals = adapter.recomputeReadiness(
        state.hospitals,
        bedLocks,
        state.environment,
        state.activeIncident.requiredCapabilities,
        nowIso,
      );
      const updatedTarget = hospitals.find(
        (h) => h.staticData.id === targetHospitalId,
      );
      const preAlerts = state.preAlerts.map((alert) =>
        alert.lockId === lockId
          ? {
              ...alert,
              hospitalId: targetHospitalId,
              lockId: newLock.bed_id,
              lockExpiresAt: newLock.lock_expires_at,
              etaSeconds:
                updatedTarget?.readiness.ttdc.t_travel_seconds ??
                alert.etaSeconds,
              acknowledged: false,
              acknowledgedAt: null,
              bayStatus: "PREPARING" as const,
            }
          : alert,
      );

      const events = [
        buildLockEvent(
          newLock.bed_id,
          newLock.locked_by_transfer_id ?? state.activeIncident.transferId,
          "AVAILABLE",
          "SOFT_LOCKED",
          "PARAMEDIC",
          reason,
          nowIso,
        ),
        buildLockEvent(
          releasedSource.bed_id,
          releasedSource.locked_by_transfer_id ??
            state.activeIncident.transferId,
          currentLock.state,
          "RELEASED",
          "PARAMEDIC",
          `Redirected to ${targetHospital.staticData.short_name}`,
          nowIso,
        ),
      ];

      set({
        bedLocks,
        bedLockEvents: [...events, ...state.bedLockEvents],
        hospitals,
        selectedHospitalId: targetHospitalId,
        activeIncident: {
          ...state.activeIncident,
          selectedHospitalId: targetHospitalId,
        },
        preAlerts,
        familyTrackTokens: syncTrackTokens(
          state.familyTrackTokens,
          preAlerts,
          hospitals,
          bedLocks,
          state.environment.floodsActive,
        ),
        queuedActionCount: state.environment.offlineQueued
          ? state.queuedActionCount + 1
          : state.queuedActionCount,
        lastUpdatedAt: nowIso,
      });

      return { ok: true, data: newLock };
    },

    simulateIcuContention: () => {
      const state = get();
      if (state.mode !== "simulation") {
        return {
          ok: false,
          error: "ICU contention is available in Simulation mode only.",
        };
      }
      const source = state.bedLocks.find(
        (lock) =>
          lock.hospital_id === state.selectedHospitalId &&
          (lock.state === "SOFT_LOCKED" || lock.state === "CONFIRMED"),
      );
      const target = state.hospitals.find(
        (hospital) =>
          hospital.readiness.eligible &&
          hospital.readiness.rank > 1 &&
          (hospital.readiness.available_icu_beds ?? 0) > 0,
      );
      if (!source || !target) {
        return {
          ok: false,
          error: "No active lock or ready Rank #2 simulated ICU capacity.",
        };
      }
      return get().redirectBed(
        source.bed_id,
        target.staticData.id,
        "Simulation: assigned ICU full; redirected to Rank #2",
      );
    },

    tickLocks: (nowMsOverride) => {
      const state = get();
      const now = nowMsOverride ?? adapter.nowMs();
      const nowIso = new Date(now).toISOString();
      const expiredEvents: Array<BedLockEvent> = [];

      const bedLocks = state.bedLocks.map((lock) => {
        if (
          lock.state === "SOFT_LOCKED" &&
          lock.lock_expires_at !== null &&
          Date.parse(lock.lock_expires_at) <= now &&
          isValidBedLockTransition(lock.state, "EXPIRED")
        ) {
          expiredEvents.push(
            buildLockEvent(
              lock.bed_id,
              lock.locked_by_transfer_id ?? state.activeIncident.transferId,
              "SOFT_LOCKED",
              "EXPIRED",
              "SYSTEM",
              "15-minute soft-lock TTL elapsed",
              nowIso,
            ),
          );
          return {
            ...lock,
            state: "EXPIRED" as const,
            version: lock.version + 1,
          };
        }
        return lock;
      });

      if (expiredEvents.length === 0) {
        return 0;
      }

      const hospitals = adapter.recomputeReadiness(
        state.hospitals,
        bedLocks,
        state.environment,
        state.activeIncident.requiredCapabilities,
        nowIso,
      );
      set({
        bedLocks,
        bedLockEvents: [...expiredEvents, ...state.bedLockEvents],
        hospitals,
        familyTrackTokens: syncTrackTokens(
          state.familyTrackTokens,
          state.preAlerts,
          hospitals,
          bedLocks,
          state.environment.floodsActive,
        ),
        lastUpdatedAt: nowIso,
      });
      return expiredEvents.length;
    },

    sendPreAlert: (input) => {
      const state = get();
      const hospital = state.hospitals.find(
        (h) => h.staticData.id === input.hospitalId,
      );
      if (!hospital) {
        return { ok: false, error: "Hospital not found for pre-alert." };
      }
      const summary = (
        input.scrubbedSummary ?? state.activeIncident.chiefComplaint
      ).trim();
      if (!summary) {
        return { ok: false, error: "Clinical summary cannot be empty." };
      }
      if (containsDisallowedPii(summary)) {
        return {
          ok: false,
          error:
            "Summary blocked by DPDPA 2023 Sec 7(f) check: remove emails, phone numbers, or 12-digit IDs.",
        };
      }
      const nowIso = new Date(adapter.nowMs()).toISOString();
      const matchingLock = input.lockId
        ? state.bedLocks.find((l) => l.bed_id === input.lockId)
        : state.bedLocks.find(
            (l) =>
              l.hospital_id === input.hospitalId &&
              (l.state === "SOFT_LOCKED" || l.state === "CONFIRMED"),
          );

      const newAlert: PreAlertRecord = {
        alertId: nextId("pa"),
        transferId: input.transferId ?? state.activeIncident.transferId,
        hospitalId: input.hospitalId,
        lockId: matchingLock?.bed_id ?? null,
        acuity: input.acuity ?? state.activeIncident.acuity,
        requiredCapability: input.requiredCapability ?? "icu",
        etaSeconds: hospital.readiness.ttdc.t_travel_seconds,
        lockExpiresAt: matchingLock?.lock_expires_at ?? null,
        scrubbedSummary: summary,
        bayStatus: "PENDING",
        acknowledged: false,
        acknowledgedAt: null,
        checklist: DEFAULT_BAY_CHECKLIST_TEMPLATE.map((item) => ({
          key: item.key,
          label: item.label,
          completed: false,
          updatedAt: null,
        })),
        createdAt: nowIso,
        dataProvenance: "SIMULATION",
      };

      set({
        preAlerts: [newAlert, ...state.preAlerts],
        queuedActionCount: state.environment.offlineQueued
          ? state.queuedActionCount + 1
          : state.queuedActionCount,
        lastUpdatedAt: nowIso,
      });
      return { ok: true, data: newAlert };
    },

    acknowledgePreAlert: (alertId) => {
      const state = get();
      const target = state.preAlerts.find((a) => a.alertId === alertId);
      if (!target) {
        return { ok: false, error: "Pre-alert not found." };
      }
      const nowIso = new Date(adapter.nowMs()).toISOString();
      const updated: PreAlertRecord = {
        ...target,
        acknowledged: true,
        acknowledgedAt: target.acknowledgedAt ?? nowIso,
        bayStatus:
          target.bayStatus === "PENDING" ? "PREPARING" : target.bayStatus,
      };
      const preAlerts = state.preAlerts.map((a) =>
        a.alertId === alertId ? updated : a,
      );
      set({
        preAlerts,
        familyTrackTokens: syncTrackTokens(
          state.familyTrackTokens,
          preAlerts,
          state.hospitals,
          state.bedLocks,
          state.environment.floodsActive,
        ),
        lastUpdatedAt: nowIso,
      });
      return { ok: true, data: updated };
    },

    setBayStatus: (alertId, bayStatus) => {
      const state = get();
      const target = state.preAlerts.find((a) => a.alertId === alertId);
      if (!target) {
        return { ok: false, error: "Pre-alert not found." };
      }
      const nowIso = new Date(adapter.nowMs()).toISOString();
      const updated: PreAlertRecord = {
        ...target,
        bayStatus,
        acknowledged: bayStatus !== "PENDING" ? true : target.acknowledged,
        acknowledgedAt:
          bayStatus !== "PENDING"
            ? (target.acknowledgedAt ?? nowIso)
            : target.acknowledgedAt,
      };
      const preAlerts = state.preAlerts.map((a) =>
        a.alertId === alertId ? updated : a,
      );
      set({
        preAlerts,
        familyTrackTokens: syncTrackTokens(
          state.familyTrackTokens,
          preAlerts,
          state.hospitals,
          state.bedLocks,
          state.environment.floodsActive,
        ),
        lastUpdatedAt: nowIso,
      });
      return { ok: true, data: updated };
    },

    toggleBayChecklistItem: (alertId, itemKey) => {
      const state = get();
      const target = state.preAlerts.find((a) => a.alertId === alertId);
      if (!target) {
        return { ok: false, error: "Pre-alert not found." };
      }
      const nowIso = new Date(adapter.nowMs()).toISOString();
      const checklist = target.checklist.map((item) =>
        item.key === itemKey
          ? {
              ...item,
              completed: !item.completed,
              updatedAt: nowIso,
            }
          : item,
      );
      const allCompleted = checklist.every((item) => item.completed);
      const anyCompleted = checklist.some((item) => item.completed);
      const updated: PreAlertRecord = {
        ...target,
        checklist,
        bayStatus: allCompleted
          ? "READY"
          : anyCompleted
            ? "PREPARING"
            : "PENDING",
      };
      const preAlerts = state.preAlerts.map((a) =>
        a.alertId === alertId ? updated : a,
      );
      set({
        preAlerts,
        familyTrackTokens: syncTrackTokens(
          state.familyTrackTokens,
          preAlerts,
          state.hospitals,
          state.bedLocks,
          state.environment.floodsActive,
        ),
        lastUpdatedAt: nowIso,
      });
      return { ok: true, data: updated };
    },

    createTrackToken: (alertId) => {
      const state = get();
      const alert = state.preAlerts.find((a) => a.alertId === alertId);
      if (!alert) {
        return { ok: false, error: "Pre-alert not found." };
      }
      const hospital = state.hospitals.find(
        (h) => h.staticData.id === alert.hospitalId,
      );
      if (!hospital) {
        return { ok: false, error: "Destination hospital not found." };
      }
      const lock = alert.lockId
        ? state.bedLocks.find((l) => l.bed_id === alert.lockId)
        : undefined;
      const now = adapter.nowMs();
      const tokenValue = generateTrackTokenValue(alert.transferId);
      const tokenRecord: FamilyTrackToken = {
        token: tokenValue,
        alertId: alert.alertId,
        transferId: alert.transferId,
        destinationHospitalId: hospital.staticData.id,
        destinationName: hospital.staticData.short_name,
        destinationAddress: hospital.staticData.address,
        etaSeconds: hospital.readiness.ttdc.t_travel_seconds,
        bayStatus: alert.bayStatus,
        lockState: lock?.state ?? "NONE",
        floodsActive: state.environment.floodsActive,
        createdAt: new Date(now).toISOString(),
        expiresAt: new Date(now + TRACK_TOKEN_TTL_MS).toISOString(),
        dataProvenance: alert.dataProvenance,
      };
      set({
        familyTrackTokens: {
          ...state.familyTrackTokens,
          [tokenValue]: tokenRecord,
        },
        lastUpdatedAt: tokenRecord.createdAt,
      });
      return { ok: true, data: tokenRecord };
    },

    resolveTrackToken: (token) => {
      const trimmed = token.trim().toLowerCase();
      if (!trimmed) {
        return null;
      }
      const record = get().familyTrackTokens[trimmed];
      if (!record) {
        return null;
      }
      if (Date.parse(record.expiresAt) <= adapter.nowMs()) {
        return null;
      }
      return record;
    },

    submitVoiceTriage: (transcript, inputMode = "text") => {
      const state = get();
      const trimmed = transcript.trim();
      if (!trimmed) {
        return { ok: false, error: "Enter or dictate a triage command." };
      }
      if (containsDisallowedPii(trimmed)) {
        return {
          ok: false,
          error:
            "Command blocked by DPDPA 2023 Sec 7(f) check: remove raw phone numbers, emails, or 12-digit IDs.",
        };
      }
      const parsedCommand = adapter.parseVoiceTriage(trimmed, state.hospitals);
      const nowIso = new Date(adapter.nowMs()).toISOString();
      set({
        voiceTriage: {
          lastTranscript: trimmed,
          parsedCommand,
          inputMode,
          updatedAt: nowIso,
        },
        lastUpdatedAt: nowIso,
      });
      return { ok: true, data: parsedCommand };
    },

    clearVoiceTriage: () =>
      set({
        voiceTriage: {
          lastTranscript: null,
          parsedCommand: null,
          inputMode: "text",
          updatedAt: null,
        },
      }),

    resetSimulation: () => {
      const currentSession = get().session;
      const currentMode = get().mode;
      const fresh = initialStateFromAdapter(adapter);
      set({
        ...fresh,
        mode: currentMode,
        session: currentSession,
      });
    },
  }));
}

export const defaultOperationalAdapter = createSimulationAdapter();
export const useOperationalStore = createOperationalStore(
  defaultOperationalAdapter,
);

export function useShellSummary() {
  return useOperationalStore(
    useShallow((state) => {
      const activeBedLocks = state.bedLocks.filter(
        (l) => l.state === "SOFT_LOCKED" || l.state === "CONFIRMED",
      ).length;
      const pendingPreAlerts = state.preAlerts.filter(
        (a) => !a.acknowledged,
      ).length;
      return {
        mode: state.mode,
        session: state.session,
        cityName: state.cityMeta.cityName,
        cityId: state.cityMeta.cityId,
        hospitalCount: state.hospitals.length,
        activeBedLocks,
        pendingPreAlerts,
        floodsActive: state.environment.floodsActive,
        trafficLevel: state.environment.trafficLevel,
        offlineQueued: state.environment.offlineQueued,
        queuedActionCount: state.queuedActionCount,
      };
    }),
  );
}
