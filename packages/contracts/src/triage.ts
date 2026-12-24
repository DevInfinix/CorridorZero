import { z } from "zod";
import { HospitalSpecialtySchema } from "./city-pack";
import { GeoJsonPointSchema } from "./geo";

/**
 * Regex guards enforcing DPDPA 2023 Sec 7(f) data minimization on free-text
 * clinical summaries. Rejects emails, 12-digit Aadhaar-like numbers, and
 * 10-digit Indian phone numbers before storage or downstream fan-out.
 */
const EMAIL_PATTERN = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/;
const AADHAAR_PATTERN = /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/;
const INDIAN_MOBILE_PATTERN = /(?:\+91[\s-]?)?[6-9]\d{9}\b/;

export function containsDisallowedPii(value: string): boolean {
  return (
    EMAIL_PATTERN.test(value) ||
    AADHAAR_PATTERN.test(value) ||
    INDIAN_MOBILE_PATTERN.test(value)
  );
}

export const AcuityLevelSchema = z.enum(["ESI_1", "ESI_2", "ESI_3", "ESI_4"]);
export type AcuityLevel = z.infer<typeof AcuityLevelSchema>;

export const AgeBandSchema = z.enum([
  "NEONATE",
  "PEDIATRIC",
  "ADULT",
  "GERIATRIC",
  "UNKNOWN",
]);
export type AgeBand = z.infer<typeof AgeBandSchema>;

export const ScrubbedTextSchema = z
  .string()
  .min(1)
  .max(500)
  .refine((text) => !containsDisallowedPii(text), {
    message:
      "Text must not contain raw PII (email, phone number, or Aadhaar-like 12-digit sequence)",
  });
export type ScrubbedText = z.infer<typeof ScrubbedTextSchema>;

/**
 * Strict DPDPA 2023 Sec 7(f) triage request: extra keys (such as patient_name,
 * phone, home_address, or aadhaar) are rejected outright.
 */
export const TriageRequestSchema = z.strictObject({
  transfer_id: z.string().min(1).max(64),
  city_id: z.string().min(1).max(64),
  acuity: AcuityLevelSchema,
  age_band: AgeBandSchema.default("UNKNOWN"),
  required_capabilities: z.array(HospitalSpecialtySchema).min(1),
  chief_complaint: ScrubbedTextSchema,
  origin: GeoJsonPointSchema,
  ambulance_unit_id: z.string().min(1).max(64).optional(),
  requested_at: z.iso.datetime(),
});
export type TriageRequest = z.infer<typeof TriageRequestSchema>;
