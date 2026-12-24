import { z } from "zod";
import { DataProvenanceSchema } from "./geo";
import { ConfidenceTierSchema } from "./readiness";

export const CacheTierSchema = z.enum([
  "LIVE",
  "CACHE_FRESH",
  "CACHE_STALE",
  "SINGLEFLIGHT",
  "DEGRADED",
]);
export type CacheTier = z.infer<typeof CacheTierSchema>;

export const QuotaWindowSchema = z.enum(["MINUTE", "DAY"]);
export type QuotaWindow = z.infer<typeof QuotaWindowSchema>;

export const ProviderNameSchema = z.enum([
  "tomtom",
  "ors",
  "valhalla",
  "open_meteo",
  "gemini",
]);
export type ProviderName = z.infer<typeof ProviderNameSchema>;

export const CircuitBreakerStateSchema = z.enum([
  "CLOSED",
  "OPEN",
  "HALF_OPEN",
]);
export type CircuitBreakerState = z.infer<typeof CircuitBreakerStateSchema>;

export const ProviderQuotaStatusSchema = z
  .strictObject({
    provider: ProviderNameSchema,
    window: QuotaWindowSchema,
    limit: z.number().int().min(1),
    used: z.number().int().min(0),
    remaining: z.number().int().min(0),
    reset_at: z.iso.datetime(),
    circuit_state: CircuitBreakerStateSchema,
    cooldown_until: z.iso.datetime().nullable(),
    consecutive_errors: z.number().int().min(0),
  })
  .superRefine((status, ctx) => {
    if (status.used + status.remaining !== status.limit) {
      ctx.addIssue({
        code: "custom",
        path: ["remaining"],
        message: "used + remaining must equal limit",
      });
    }
    if (status.circuit_state === "OPEN" && status.cooldown_until === null) {
      ctx.addIssue({
        code: "custom",
        path: ["cooldown_until"],
        message: "cooldown_until is required when circuit_state is OPEN",
      });
    }
  });
export type ProviderQuotaStatus = z.infer<typeof ProviderQuotaStatusSchema>;

export const CachedProviderResponseSchema = z
  .strictObject({
    cache_key: z.string().min(1).max(256),
    provider: ProviderNameSchema,
    cache_tier: CacheTierSchema,
    confidence_tier: ConfidenceTierSchema,
    data_provenance: DataProvenanceSchema,
    cached_at: z.iso.datetime(),
    expires_at: z.iso.datetime(),
    ttl_seconds: z.number().int().min(0),
    coalesced_waiters: z.number().int().min(0).default(0),
    stale: z.boolean(),
    quota: ProviderQuotaStatusSchema.nullable(),
  })
  .superRefine((entry, ctx) => {
    if (Date.parse(entry.expires_at) < Date.parse(entry.cached_at)) {
      ctx.addIssue({
        code: "custom",
        path: ["expires_at"],
        message: "expires_at must be greater than or equal to cached_at",
      });
    }
    if (entry.cache_tier === "CACHE_STALE" && !entry.stale) {
      ctx.addIssue({
        code: "custom",
        path: ["stale"],
        message: "stale must be true when cache_tier is CACHE_STALE",
      });
    }
  });
export type CachedProviderResponse = z.infer<
  typeof CachedProviderResponseSchema
>;
