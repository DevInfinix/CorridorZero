import { describe, expect, it } from "vitest";
import {
  CachedProviderResponseSchema,
  generateContractsJsonSchemas,
  ProviderQuotaStatusSchema,
} from "../../../../packages/contracts/src/index";

const validQuota = {
  provider: "tomtom",
  window: "DAY",
  limit: 2500,
  used: 120,
  remaining: 2380,
  reset_at: "2026-12-25T00:00:00Z",
  circuit_state: "CLOSED",
  cooldown_until: null,
  consecutive_errors: 0,
} as const;

describe("Cache and quota guard schemas", () => {
  it("accepts valid quota status and cached provider response", () => {
    expect(ProviderQuotaStatusSchema.safeParse(validQuota).success).toBe(true);
    expect(
      CachedProviderResponseSchema.safeParse({
        cache_key: "route:tomtom:19.00:72.84:19.04:72.86",
        provider: "tomtom",
        cache_tier: "CACHE_FRESH",
        confidence_tier: "CACHED",
        data_provenance: "PARTNER_LIVE",
        cached_at: "2026-12-24T06:30:00Z",
        expires_at: "2026-12-24T06:32:00Z",
        ttl_seconds: 120,
        coalesced_waiters: 2,
        stale: false,
        quota: validQuota,
      }).success,
    ).toBe(true);

    const schemas = generateContractsJsonSchemas();
    expect(Object.keys(schemas)).toContain("ProviderQuotaStatus");
    expect(Object.keys(schemas)).toContain("CachedProviderResponse");
  });

  it("rejects inconsistent quota counts, missing cooldown, and unknown fields", () => {
    expect(
      ProviderQuotaStatusSchema.safeParse({
        ...validQuota,
        remaining: 2000,
      }).success,
    ).toBe(false);

    expect(
      ProviderQuotaStatusSchema.safeParse({
        ...validQuota,
        circuit_state: "OPEN",
        cooldown_until: null,
      }).success,
    ).toBe(false);

    expect(
      ProviderQuotaStatusSchema.safeParse({
        ...validQuota,
        provider: "google_maps",
      }).success,
    ).toBe(false);

    expect(
      ProviderQuotaStatusSchema.safeParse({
        ...validQuota,
        extra_field: true,
      }).success,
    ).toBe(false);
  });

  it("rejects inverted timestamps and non-stale CACHE_STALE entries", () => {
    const base = {
      cache_key: "weather:open_meteo:19.04:72.86",
      provider: "open_meteo",
      cache_tier: "CACHE_STALE",
      confidence_tier: "DEGRADED",
      data_provenance: "PARTNER_LIVE",
      cached_at: "2026-12-24T06:30:00Z",
      expires_at: "2026-12-24T06:35:00Z",
      ttl_seconds: 300,
      stale: true,
      quota: null,
    };

    expect(CachedProviderResponseSchema.safeParse(base).success).toBe(true);
    expect(
      CachedProviderResponseSchema.safeParse({
        ...base,
        expires_at: "2026-12-24T06:29:00Z",
      }).success,
    ).toBe(false);
    expect(
      CachedProviderResponseSchema.safeParse({
        ...base,
        stale: false,
      }).success,
    ).toBe(false);
  });
});
