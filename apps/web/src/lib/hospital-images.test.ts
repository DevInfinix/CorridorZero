import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearHospitalImageCache,
  DEFAULT_FALLBACK_IMAGE,
  getErSlotImage,
  getHospitalImage,
  resolveHospitalImage,
} from "./hospital-images";

afterEach(() => {
  clearHospitalImageCache();
  vi.restoreAllMocks();
});

describe("hospital-images", () => {
  it("returns local Stitch image paths for mapped hospitals and ER slots", () => {
    expect(getHospitalImage("kem-parel")).toBe("/stitch/hospital-kem.jpg");
    expect(getHospitalImage("ltmg-sion")).toBe("/stitch/hospital-sion.jpg");
    expect(getHospitalImage("lilavati-bandra")).toBe(
      "/stitch/hospital-lilavati.jpg",
    );
    expect(getErSlotImage("amb108")).toBe("/stitch/er-amb108.jpg");
    expect(getErSlotImage("amb204")).toBe("/stitch/er-amb204.jpg");
    expect(getErSlotImage("amb089")).toBe("/stitch/er-amb089.jpg");
    expect(getErSlotImage("unknown")).toBe(DEFAULT_FALLBACK_IMAGE);
  });

  it("fetches and caches Wikimedia pageimages for unmapped hospitals", async () => {
    const remoteUrl = "https://upload.wikimedia.org/wikipedia/commons/test.jpg";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          query: {
            pages: {
              "1": { index: 1, thumbnail: { source: remoteUrl } },
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const first = await resolveHospitalImage({
      id: "nair-mumbai-central",
      name: "BYL Nair Hospital",
      city: "Mumbai",
    });
    const second = await resolveHospitalImage({
      id: "nair-mumbai-central",
      name: "BYL Nair Hospital",
      city: "Mumbai",
    });

    expect(first).toBe(remoteUrl);
    expect(second).toBe(remoteUrl);
    expect(getHospitalImage("nair-mumbai-central")).toBe(remoteUrl);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("falls back cleanly when fetch fails", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
    const url = await resolveHospitalImage({
      id: "unmapped-hospital",
      name: "Unknown Clinic",
    });
    expect(url).toBe(DEFAULT_FALLBACK_IMAGE);
  });
});
