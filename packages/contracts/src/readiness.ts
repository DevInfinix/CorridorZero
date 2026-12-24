import { z } from "zod";
import { DataProvenanceSchema } from "./geo";

export const ConfidenceTierSchema = z.enum([
  "LIVE",
  "CACHED",
  "FALLBACK",
  "DEGRADED",
]);
export type ConfidenceTier = z.infer<typeof ConfidenceTierSchema>;

export const TtdcBreakdownSchema = z.strictObject({
  t_travel_seconds: z.number().int().min(0),
  t_flood_penalty_seconds: z.number().int().min(0),
  t_bay_prep_seconds: z.number().int().min(0),
  t_uncertainty_buffer_seconds: z.number().int().min(0),
  ttdc_total_seconds: z.number().int().min(0),
});
export type TtdcBreakdown = z.infer<typeof TtdcBreakdownSchema>;

export const HospitalReadinessSchema = z
  .strictObject({
    hospital_id: z.string().min(1),
    rank: z.number().int().min(1),
    eligible: z.boolean(),
    confidence_tier: ConfidenceTierSchema,
    data_provenance: DataProvenanceSchema,
    available_icu_beds: z.number().int().min(0).nullable(),
    ttdc: TtdcBreakdownSchema,
    intersecting_flood_zone_ids: z.array(z.string().min(1)),
    route_provider: z.string().min(1),
    computed_at: z.iso.datetime(),
    override_allowed: z.literal(true),
  })
  .refine(
    (entry) =>
      entry.ttdc.ttdc_total_seconds ===
      entry.ttdc.t_travel_seconds +
        entry.ttdc.t_flood_penalty_seconds +
        entry.ttdc.t_bay_prep_seconds +
        entry.ttdc.t_uncertainty_buffer_seconds,
    {
      message: "ttdc_total_seconds must equal the sum of all TTDC components",
      path: ["ttdc", "ttdc_total_seconds"],
    },
  );
export type HospitalReadiness = z.infer<typeof HospitalReadinessSchema>;
