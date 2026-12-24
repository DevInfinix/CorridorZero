import { describe, expect, it } from "vitest";
import { createOperationalStore } from "../../lib/operational-store";
import { createSimulationAdapter } from "../../lib/simulation-adapter";
import {
  ALLOWED_FAMILY_VIEW_KEYS,
  deriveBackupHospitals,
  projectFamilyEtaView,
} from "./er-helpers";

function makeStore() {
  const nowMs = Date.parse("2026-12-24T06:00:00.000Z");
  const adapter = createSimulationAdapter({ nowMs: () => nowMs });
  return createOperationalStore(adapter);
}

describe("ER portal helpers & privacy-safe Family ETA projection", () => {
  it("projects Family ETA view with strictly allowed non-PII fields", () => {
    const store = makeStore();
    const state = store.getState();
    const alert = state.preAlerts[0];
    expect(alert).toBeDefined();
    if (!alert) {
      return;
    }

    const tokenRes = store.getState().createTrackToken(alert.alertId);
    expect(tokenRes.ok).toBe(true);
    const record = tokenRes.data;
    expect(record).toBeDefined();
    if (!record) {
      return;
    }

    const hospital = state.hospitals.find(
      (h) => h.staticData.id === record.destinationHospitalId,
    );
    const view = projectFamilyEtaView(
      record,
      hospital,
      state.activeIncident.ambulanceUnitId,
    );

    const keys = Object.keys(view).sort();
    const expected = [...ALLOWED_FAMILY_VIEW_KEYS].sort();
    expect(keys).toEqual(expected);

    for (const forbidden of [
      "patientName",
      "phone",
      "aadhaar",
      "address",
      "destinationAddress",
      "scrubbedSummary",
      "chiefComplaint",
      "transcript",
      "vitals",
    ]) {
      expect(keys).not.toContain(forbidden);
    }

    const serialized = JSON.stringify(view);
    expect(serialized).not.toContain(alert.scrubbedSummary);
    expect(serialized).not.toContain(record.destinationAddress);
    if (hospital?.staticData.phone_emergency) {
      expect(serialized).not.toContain(hospital.staticData.phone_emergency);
    }
    expect(view.dataProvenance).toBe("SIMULATION");
  });

  it("redirects bed lock to a distinct backup hospital and syncs checklist status", () => {
    const store = makeStore();
    const initial = store.getState();
    const lock = initial.bedLocks[0];
    const alert = initial.preAlerts[0];
    expect(lock).toBeDefined();
    expect(alert).toBeDefined();
    if (!lock || !alert) {
      return;
    }

    for (const item of alert.checklist) {
      if (!item.completed) {
        store.getState().toggleBayChecklistItem(alert.alertId, item.key);
      }
    }
    expect(
      store.getState().preAlerts.find((a) => a.alertId === alert.alertId)
        ?.bayStatus,
    ).toBe("READY");

    const backups = deriveBackupHospitals(initial.hospitals, lock.hospital_id);
    expect(backups.length).toBeGreaterThan(0);
    const backup = backups[0];
    expect(backup).toBeDefined();
    if (!backup) {
      return;
    }

    const redirected = store
      .getState()
      .redirectBed(lock.bed_id, backup.staticData.id, "ICU Occupied");
    expect(redirected.ok).toBe(true);

    const after = store.getState();
    expect(after.selectedHospitalId).toBe(backup.staticData.id);
    expect(after.preAlerts[0]?.hospitalId).toBe(backup.staticData.id);
    expect(after.bedLocks.find((l) => l.bed_id === lock.bed_id)?.state).toBe(
      "RELEASED",
    );
    expect(after.bedLockEvents[0]?.to_state).toBe("SOFT_LOCKED");
    expect(after.bedLockEvents[0]?.reason).toBe("ICU Occupied");
  });
});
