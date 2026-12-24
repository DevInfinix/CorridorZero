import { describe, expect, it } from "vitest";
import { createOperationalStore } from "../../lib/operational-store";
import { createSimulationAdapter } from "../../lib/simulation-adapter";
import {
  computeTtdcBreakdown,
  filterHospitals,
  getDialablePhone,
} from "./hospital-utils";

function makeStore() {
  const adapter = createSimulationAdapter({
    nowMs: () => Date.parse("2026-12-24T06:00:00.000Z"),
  });
  return createOperationalStore(adapter);
}

describe("Hospitals readiness utils", () => {
  it("filters across specialty, ownership, and search queries on all 24 Mumbai hospitals", () => {
    const store = makeStore();
    const all = store.getState().hospitals;
    expect(all.length).toBe(24);

    const cardiac = filterHospitals(all, "cardiac", "");
    expect(cardiac.length).toBeGreaterThan(0);
    expect(
      cardiac.every(
        (h) =>
          h.staticData.specialties.includes("cardiac") ||
          h.staticData.specialties.includes("cath_lab"),
      ),
    ).toBe(true);

    const trauma = filterHospitals(all, "trauma", "");
    expect(trauma.length).toBeGreaterThan(0);
    expect(
      trauma.every((h) => h.staticData.specialties.includes("trauma")),
    ).toBe(true);

    const stroke = filterHospitals(all, "stroke", "");
    expect(stroke.length).toBeGreaterThan(0);
    expect(
      stroke.every((h) => h.staticData.specialties.includes("stroke")),
    ).toBe(true);

    const publicOnly = filterHospitals(all, "public", "");
    const privateOrTrust = filterHospitals(all, "private", "");
    expect(publicOnly.every((h) => h.staticData.ownership === "public")).toBe(
      true,
    );
    expect(
      privateOrTrust.every(
        (h) =>
          h.staticData.ownership === "private" ||
          h.staticData.ownership === "trust",
      ),
    ).toBe(true);
    expect(publicOnly.length + privateOrTrust.length).toBe(24);

    const parelMatches = filterHospitals(all, "all", "parel");
    expect(parelMatches.some((h) => h.staticData.id === "kem-parel")).toBe(
      true,
    );

    const icuSearch = filterHospitals(all, "icu", "bandra");
    expect(
      icuSearch.every((h) => (h.readiness.available_icu_beds ?? 0) > 0),
    ).toBe(true);
  });

  it("preserves exact TTDC breakdown sum equality across normal, traffic, and flood states", () => {
    const store = makeStore();

    for (const h of store.getState().hospitals) {
      const b = computeTtdcBreakdown(h);
      expect(
        b.baseDriveSeconds +
          b.trafficDeltaSeconds +
          b.floodPenaltySeconds +
          b.bayPrepSeconds +
          b.uncertaintySeconds,
      ).toBe(b.totalSeconds);
    }

    store.getState().setFloodsActive(true);
    store.getState().setTrafficLevel("severe");

    const floodedSion = store
      .getState()
      .hospitals.find((h) => h.staticData.id === "ltmg-sion");
    expect(floodedSion).toBeDefined();
    if (floodedSion) {
      const b = computeTtdcBreakdown(floodedSion);
      expect(b.trafficDeltaSeconds).toBeGreaterThan(0);
      expect(b.floodPenaltySeconds).toBeGreaterThan(0);
      expect(
        b.baseDriveSeconds +
          b.trafficDeltaSeconds +
          b.floodPenaltySeconds +
          b.bayPrepSeconds +
          b.uncertaintySeconds,
      ).toBe(b.totalSeconds);
    }
  });

  it("formats dialable phone links safely without creating broken tel URLs", () => {
    const store = makeStore();
    const all = store.getState().hospitals;

    for (const h of all) {
      const phone = getDialablePhone(h.staticData);
      if (phone) {
        expect(phone.href.startsWith("tel:+91")).toBe(true);
      } else {
        expect(h.staticData.phone_emergency).toBeNull();
        expect(h.staticData.phone_boardline).toBeNull();
      }
    }
  });
});
