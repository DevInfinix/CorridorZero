import { describe, expect, it } from "vitest";
import { createOperationalStore } from "../../lib/operational-store";
import { createSimulationAdapter } from "../../lib/simulation-adapter";
import {
  buildFloodZonesGeoJson,
  buildHospitalsGeoJson,
  buildRouteSpline,
  executeVoiceCommand,
} from "./route-geometry";

function makeStore() {
  const adapter = createSimulationAdapter({
    nowMs: () => Date.parse("2026-12-24T06:00:00.000Z"),
  });
  return createOperationalStore(adapter);
}

describe("Live Route geometry and voice commands", () => {
  it("builds closed GeoJSON polygons for all 8 Mumbai flood zones and 24 hospitals", () => {
    const store = makeStore();
    const state = store.getState();

    const floods = buildFloodZonesGeoJson(state.cityMeta.floodZones);
    expect(floods.features).toHaveLength(8);
    for (const feature of floods.features) {
      const ring = feature.geometry.coordinates[0];
      expect(ring).toBeDefined();
      expect(ring?.at(0)).toEqual(ring?.at(-1));
    }

    const hospitals = buildHospitalsGeoJson(
      state.hospitals,
      state.selectedHospitalId,
      state.bedLocks,
    );
    expect(hospitals.features).toHaveLength(24);
    expect(
      hospitals.features.filter((f) => f.properties.status === "selected"),
    ).toHaveLength(1);
  });

  it("deflects route splines around active flood zones when detour is enabled", () => {
    const store = makeStore();
    const state = store.getState();
    const origin = state.activeIncident.originCoordinates;
    const kem = state.hospitals.find((h) => h.staticData.id === "kem-parel");
    expect(kem).toBeDefined();
    if (!kem) {
      return;
    }

    const direct = buildRouteSpline(
      origin,
      kem.staticData.location.coordinates,
      state.cityMeta.floodZones,
      true,
      false,
    );
    const detour = buildRouteSpline(
      origin,
      kem.staticData.location.coordinates,
      state.cityMeta.floodZones,
      true,
      true,
    );

    expect(direct.intersectsFloodZones.length).toBeGreaterThan(0);
    expect(detour.avoidsFloodZones.length).toBeGreaterThan(0);
    expect(detour.intersectsFloodZones).toHaveLength(0);
    expect(detour.distanceKm).toBeGreaterThanOrEqual(direct.distanceKm);
  });

  it("executes supported voice commands and blocks raw PII inputs", () => {
    const store = makeStore();

    const floodOn = executeVoiceCommand(
      "activate floods",
      "text",
      store.getState(),
    );
    expect(floodOn.ok).toBe(true);
    expect(store.getState().environment.floodsActive).toBe(true);

    const switchKem = executeVoiceCommand(
      "switch to KEM",
      "text",
      store.getState(),
    );
    expect(switchKem.ok).toBe(true);
    expect(store.getState().selectedHospitalId).toBe("kem-parel");

    const floodOff = executeVoiceCommand(
      "clear floods",
      "text",
      store.getState(),
    );
    expect(floodOff.ok).toBe(true);
    expect(store.getState().environment.floodsActive).toBe(false);

    const blocked = executeVoiceCommand(
      "call 9876543210 about 1234 5678 9012",
      "text",
      store.getState(),
    );
    expect(blocked.ok).toBe(false);
    expect(blocked.message).not.toContain("9876543210");
    expect(blocked.message).not.toContain("1234 5678 9012");
  });
});
