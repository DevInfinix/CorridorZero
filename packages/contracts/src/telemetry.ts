import { z } from "zod";
import { DataProvenanceSchema } from "./geo";

export const GpsFixQualitySchema = z.enum([
  "NO_FIX",
  "2D_GNSS",
  "3D_GNSS",
  "DGPS",
]);
export type GpsFixQuality = z.infer<typeof GpsFixQualitySchema>;

/**
 * ESP32-S3 ambulance edge telemetry packet (matches docs/architecture.md Sec 8).
 * Strict object rejects any patient identifier fields.
 */
export const AmbulanceTelemetrySchema = z.strictObject({
  device_id: z.string().min(1).max(64),
  transfer_id: z.string().min(1).max(64),
  seq: z.number().int().min(0),
  ts_utc: z.iso.datetime(),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  speed_kmh: z.number().min(0).max(250),
  heading_deg: z.number().min(0).max(360),
  siren_active: z.boolean(),
  battery_pct: z.number().min(0).max(100),
  gps_fix_quality: GpsFixQualitySchema,
});
export type AmbulanceTelemetry = z.infer<typeof AmbulanceTelemetrySchema>;

export const CorridorTrafficStatusSchema = z.enum([
  "CLEAR",
  "SLOW",
  "CONGESTED",
  "FLOODED",
  "CLOSED",
  "UNKNOWN",
]);
export type CorridorTrafficStatus = z.infer<typeof CorridorTrafficStatusSchema>;

export const CorridorStatusSchema = z.strictObject({
  corridor_id: z.string().min(1),
  status: CorridorTrafficStatusSchema,
  delay_seconds: z.number().int().min(0).nullable(),
  data_provenance: DataProvenanceSchema,
  observed_at: z.iso.datetime(),
});
export type CorridorStatus = z.infer<typeof CorridorStatusSchema>;
