import { describe, expect, it } from "vitest";
import { BED_LOCK_TTL_MS, TRACK_TOKEN_TTL_MS } from "./operational-types";
import { createOperationalStore } from "./operational-store";
import { createSimulationAdapter } from "./simulation-adapter";

function makeDeterministicStore(startIso = "2026-12-24T06:00:00.000Z") {
  let currentMs = Date.parse(startIso);
  const adapter = createSimulationAdapter({ nowMs: () => currentMs });
  const store = createOperationalStore(adapter);
  return {
    store,
    advanceMs: (deltaMs: number) => {
      currentMs += deltaMs;
      return currentMs;
    },
    getNowMs: () => currentMs,
  };
}

describe("Operational Zustand store (Mumbai simulation adapter)", () => {
  it("seeds deterministically from data/city-packs/mumbai.json with honest provenance", () => {
    const { store } = makeDeterministicStore();
    const state = store.getState();

    expect(state.adapterKind).toBe("simulation");
    expect(state.mode).toBe("simulation");
    expect(state.cityMeta.cityId).toBe("mumbai");
    expect(state.hospitals.length).toBe(24);
    expect(state.cityMeta.floodZones.length).toBe(8);
    expect(state.cityMeta.corridors.length).toBe(6);
    expect(state.cityMeta.emergencyNumbers.map((e) => e.number)).toEqual([
      "112",
      "108",
      "102",
      "1916",
    ]);

    for (const h of state.hospitals) {
      expect(h.staticData.data_provenance).toBe("VERIFIED_PUBLIC");
      expect(h.staticData.operational_state).toBe("unknown_requires_live_feed");
      expect(h.readiness.data_provenance).toBe("SIMULATION");
      expect(h.readiness.override_allowed).toBe(true);
      expect(h.readiness.ttdc.ttdc_total_seconds).toBe(
        h.readiness.ttdc.t_travel_seconds +
          h.readiness.ttdc.t_flood_penalty_seconds +
          h.readiness.ttdc.t_bay_prep_seconds +
          h.readiness.ttdc.t_uncertainty_buffer_seconds,
      );
    }

    expect(state.bedLocks.length).toBe(1);
    expect(state.bedLocks[0]?.state).toBe("SOFT_LOCKED");
    expect(state.preAlerts.length).toBe(1);
    expect(state.preAlerts[0]?.hospitalId).toBe(state.selectedHospitalId);
  });

  it("handles preview sign-in and sign-out role transitions cleanly", () => {
    const { store } = makeDeterministicStore();

    const invalid = store.getState().signIn({
      role: "ER_COORDINATOR",
      displayName: "   ",
    });
    expect(invalid.ok).toBe(false);

    const ok = store.getState().signIn({
      role: "ER_COORDINATOR",
      displayName: "S. Deshmukh",
      unitId: "KEM-ER-BAY1",
    });
    expect(ok.ok).toBe(true);
    expect(store.getState().mode).toBe("operations");
    expect(store.getState().session?.isPreview).toBe(true);
    expect(store.getState().session?.role).toBe("ER_COORDINATOR");
    expect(store.getState().session?.unitId).toBe("KEM-ER-BAY1");

    store.getState().signOut();
    expect(store.getState().mode).toBe("simulation");
    expect(store.getState().session).toBeNull();
  });

  it("updates TTDC penalties and rankings when flood, traffic, or offline toggles change", () => {
    const { store } = makeDeterministicStore();
    const beforeFloods = store.getState().hospitals;
    const hindmataTargetBefore = beforeFloods.find(
      (h) => h.staticData.id === "ltmg-sion",
    );
    expect(hindmataTargetBefore?.readiness.ttdc.t_flood_penalty_seconds).toBe(
      0,
    );

    store.getState().setFloodsActive(true);
    const withFloods = store.getState().hospitals;
    expect(
      withFloods.some(
        (hospital) =>
          hospital.readiness.rank !==
          beforeFloods.find(
            (item) => item.staticData.id === hospital.staticData.id,
          )?.readiness.rank,
      ),
    ).toBe(true);
    const sionAfter = withFloods.find((h) => h.staticData.id === "ltmg-sion");
    expect(sionAfter?.readiness.ttdc.t_flood_penalty_seconds).toBeGreaterThan(
      0,
    );

    store.getState().setTrafficLevel("severe");
    const severeSion = store
      .getState()
      .hospitals.find((h) => h.staticData.id === "ltmg-sion");
    expect(severeSion?.readiness.confidence_tier).toBe("FALLBACK");
    expect(severeSion?.readiness.ttdc.t_travel_seconds).toBeGreaterThan(
      sionAfter?.readiness.ttdc.t_travel_seconds ?? 0,
    );

    store.getState().setOfflineQueued(true);
    const offlineState = store.getState();
    expect(offlineState.hospitals[0]?.readiness.confidence_tier).toBe(
      "DEGRADED",
    );
    const queuedBefore = offlineState.queuedActionCount;
    store.getState().setFloodsActive(false);
    expect(store.getState().queuedActionCount).toBe(queuedBefore + 1);

    store.getState().setOfflineQueued(false);
    expect(store.getState().queuedActionCount).toBe(0);
  });

  it("enforces bed lock TTL expiration, confirmation, release, and atomic Rank #2 redirect", () => {
    const { store, advanceMs } = makeDeterministicStore();
    const initialLock = store.getState().bedLocks[0];
    expect(initialLock).toBeDefined();
    if (!initialLock) {
      return;
    }

    const initialHospitalId = initialLock.hospital_id;
    const alternate = store
      .getState()
      .hospitals.find(
        (h) =>
          h.staticData.id !== initialHospitalId &&
          (h.readiness.available_icu_beds ?? 0) > 0,
      );
    expect(alternate).toBeDefined();
    if (!alternate) {
      return;
    }

    // Redirecting to same hospital fails safely
    const sameRedirect = store
      .getState()
      .redirectBed(initialLock.bed_id, initialHospitalId);
    expect(sameRedirect.ok).toBe(false);

    // Valid redirect atomically releases old lock, locks alternate, updates incident & pre-alert
    const redirected = store
      .getState()
      .redirectBed(initialLock.bed_id, alternate.staticData.id, "Flood detour");
    expect(redirected.ok).toBe(true);
    const newLock = redirected.data;
    expect(newLock).toBeDefined();
    if (!newLock) {
      return;
    }

    expect(store.getState().selectedHospitalId).toBe(alternate.staticData.id);
    expect(store.getState().activeIncident.selectedHospitalId).toBe(
      alternate.staticData.id,
    );
    expect(
      store.getState().bedLocks.find((l) => l.bed_id === initialLock.bed_id)
        ?.state,
    ).toBe("RELEASED");
    expect(store.getState().preAlerts[0]?.hospitalId).toBe(
      alternate.staticData.id,
    );
    expect(store.getState().preAlerts[0]?.lockId).toBe(newLock.bed_id);

    // TTL expiration frees soft-locked bed after 15 minutes
    expect(store.getState().tickLocks()).toBe(0);
    advanceMs(BED_LOCK_TTL_MS + 1000);
    expect(store.getState().tickLocks()).toBe(1);
    const expiredLock = store
      .getState()
      .bedLocks.find((l) => l.bed_id === newLock.bed_id);
    expect(expiredLock?.state).toBe("EXPIRED");

    // Cannot confirm an expired lock directly
    const confirmExpired = store.getState().confirmBed(newLock.bed_id);
    expect(confirmExpired.ok).toBe(false);

    // Hold fresh bed and confirm -> release works
    const held = store.getState().holdBed(alternate.staticData.id);
    expect(held.ok).toBe(true);
    if (!held.data) {
      return;
    }
    const confirmed = store.getState().confirmBed(held.data.bed_id);
    expect(confirmed.ok).toBe(true);
    expect(confirmed.data?.state).toBe("CONFIRMED");
    const released = store.getState().releaseBed(held.data.bed_id);
    expect(released.ok).toBe(true);
    expect(released.data?.state).toBe("RELEASED");
  });

  it("falls back to a ready Rank #2 after simulated ICU contention and syncs redirect state", () => {
    const { store } = makeDeterministicStore();
    const initialHospital = store.getState().selectedHospitalId;
    const alert = store.getState().preAlerts[0];
    expect(alert).toBeDefined();
    if (!alert) {
      return;
    }
    const token = store.getState().createTrackToken(alert.alertId);
    expect(token.ok).toBe(true);
    if (!token.data) {
      return;
    }

    store.getState().setFloodsActive(true);
    expect(
      store
        .getState()
        .hospitals.some(
          (hospital) => hospital.readiness.ttdc.t_flood_penalty_seconds > 0,
        ),
    ).toBe(true);
    store.getState().setTrafficLevel("severe");
    store.getState().setOfflineQueued(true);
    const redirected = store.getState().simulateIcuContention();

    expect(redirected.ok).toBe(true);
    if (!redirected.data) {
      return;
    }
    const next = store.getState();
    expect(next.selectedHospitalId).toBe(redirected.data.hospital_id);
    expect(next.selectedHospitalId).not.toBe(initialHospital);
    expect(
      next.preAlerts.find((item) => item.alertId === alert.alertId)?.hospitalId,
    ).toBe(next.selectedHospitalId);
    expect(
      next.resolveTrackToken(token.data.token)?.destinationHospitalId,
    ).toBe(next.selectedHospitalId);
    expect(
      next.bedLockEvents.some((event) =>
        event.reason.includes("Simulation: assigned ICU full"),
      ),
    ).toBe(true);
    expect(next.queuedActionCount).toBeGreaterThan(0);
  });

  it("synchronizes pre-alerts, bay checklists, and blocks PII in summaries and triage commands", () => {
    const { store } = makeDeterministicStore();
    const targetHospital = store.getState().hospitals[0];
    expect(targetHospital).toBeDefined();
    if (!targetHospital) {
      return;
    }

    const piiBlocked = store.getState().sendPreAlert({
      hospitalId: targetHospital.staticData.id,
      scrubbedSummary: "Contact 9876543210 before arrival",
    });
    expect(piiBlocked.ok).toBe(false);

    const created = store.getState().sendPreAlert({
      hospitalId: targetHospital.staticData.id,
      scrubbedSummary: "Acute trauma transfer needing bay standby",
    });
    expect(created.ok).toBe(true);
    const alertId = created.data?.alertId;
    expect(alertId).toBeDefined();
    if (!alertId) {
      return;
    }

    store.getState().acknowledgePreAlert(alertId);
    expect(
      store.getState().preAlerts.find((a) => a.alertId === alertId)
        ?.acknowledged,
    ).toBe(true);

    const checklistKeys =
      store.getState().preAlerts.find((a) => a.alertId === alertId)
        ?.checklist ?? [];
    for (const item of checklistKeys) {
      store.getState().toggleBayChecklistItem(alertId, item.key);
    }
    expect(
      store.getState().preAlerts.find((a) => a.alertId === alertId)?.bayStatus,
    ).toBe("READY");

    const voicePii = store
      .getState()
      .submitVoiceTriage("Aadhaar 1234 5678 9012 hold bed");
    expect(voicePii.ok).toBe(false);

    const voiceOk = store
      .getState()
      .submitVoiceTriage("activate floods", "text");
    expect(voiceOk.ok).toBe(true);
    expect(voiceOk.data?.intent).toBe("ACTIVATE_FLOODS");
  });

  it("creates privacy-safe family track tokens with zero PII and respects expiry", () => {
    const { store, advanceMs } = makeDeterministicStore();
    const alert = store.getState().preAlerts[0];
    expect(alert).toBeDefined();
    if (!alert) {
      return;
    }

    const tokenResult = store.getState().createTrackToken(alert.alertId);
    expect(tokenResult.ok).toBe(true);
    const token = tokenResult.data;
    expect(token).toBeDefined();
    if (!token) {
      return;
    }

    const keys = Object.keys(token);
    expect(keys).not.toContain("patientName");
    expect(keys).not.toContain("phone");
    expect(keys).not.toContain("scrubbedSummary");
    expect(keys).not.toContain("chiefComplaint");

    // Token tracks live bay status updates
    store.getState().setBayStatus(alert.alertId, "READY");
    expect(store.getState().resolveTrackToken(token.token)?.bayStatus).toBe(
      "READY",
    );

    // Invalid token returns null safely
    expect(store.getState().resolveTrackToken("missing-token")).toBeNull();
    expect(store.getState().resolveTrackToken("   ")).toBeNull();

    // Expired token returns null
    advanceMs(TRACK_TOKEN_TTL_MS + 1000);
    expect(store.getState().resolveTrackToken(token.token)).toBeNull();
  });

  it("resets simulation state cleanly while preserving active session", () => {
    const { store } = makeDeterministicStore();
    store.getState().signIn({
      role: "PARAMEDIC",
      displayName: "Dr. A. Kulkarni",
    });
    store.getState().setFloodsActive(true);
    store.getState().setTrafficLevel("severe");

    store.getState().resetSimulation();
    const state = store.getState();
    expect(state.environment.floodsActive).toBe(false);
    expect(state.environment.trafficLevel).toBe("normal");
    expect(state.session?.role).toBe("PARAMEDIC");
    expect(state.mode).toBe("operations");
    expect(state.bedLocks.length).toBe(1);
    expect(state.preAlerts.length).toBe(1);
  });
});
