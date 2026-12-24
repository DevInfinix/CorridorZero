import { z } from "zod";
import { HospitalSpecialtySchema } from "./city-pack";
import { BedLockStateSchema } from "./lock";
import { ConfidenceTierSchema } from "./readiness";
import { AcuityLevelSchema, ScrubbedTextSchema } from "./triage";

export const BayPrepStatusSchema = z.enum(["PENDING", "PREPARING", "READY"]);
export type BayPrepStatus = z.infer<typeof BayPrepStatusSchema>;

export const PreAlertPayloadSchema = z.strictObject({
  transfer_id: z.string().min(1),
  acuity: AcuityLevelSchema,
  required_capability: HospitalSpecialtySchema,
  eta_seconds: z.number().int().min(0),
  lock_expires_at: z.iso.datetime(),
  scrubbed_summary: ScrubbedTextSchema,
});
export type PreAlertPayload = z.infer<typeof PreAlertPayloadSchema>;

export const RouteEtaUpdatedPayloadSchema = z.strictObject({
  transfer_id: z.string().min(1),
  eta_seconds: z.number().int().min(0),
  flood_delay_seconds: z.number().int().min(0),
  confidence_tier: ConfidenceTierSchema,
});
export type RouteEtaUpdatedPayload = z.infer<
  typeof RouteEtaUpdatedPayloadSchema
>;

export const BayPrepChangedPayloadSchema = z.strictObject({
  transfer_id: z.string().min(1),
  bay_status: BayPrepStatusSchema,
  updated_at: z.iso.datetime(),
});
export type BayPrepChangedPayload = z.infer<typeof BayPrepChangedPayloadSchema>;

export const LockStateChangedPayloadSchema = z.strictObject({
  transfer_id: z.string().min(1),
  bed_id: z.string().min(1),
  state: BedLockStateSchema,
  reason: z.string().min(1).max(240),
});
export type LockStateChangedPayload = z.infer<
  typeof LockStateChangedPayloadSchema
>;

export const HeartbeatPayloadSchema = z.strictObject({
  server_time: z.iso.datetime(),
});
export type HeartbeatPayload = z.infer<typeof HeartbeatPayloadSchema>;

const SseEnvelopeBase = {
  id: z.string().min(1),
  hospital_id: z.string().min(1),
  emitted_at: z.iso.datetime(),
};

export const SseEventEnvelopeSchema = z.discriminatedUnion("event", [
  z.strictObject({
    ...SseEnvelopeBase,
    event: z.literal("pre_alert.created"),
    data: PreAlertPayloadSchema,
  }),
  z.strictObject({
    ...SseEnvelopeBase,
    event: z.literal("route.eta_updated"),
    data: RouteEtaUpdatedPayloadSchema,
  }),
  z.strictObject({
    ...SseEnvelopeBase,
    event: z.literal("bay.prep_changed"),
    data: BayPrepChangedPayloadSchema,
  }),
  z.strictObject({
    ...SseEnvelopeBase,
    event: z.literal("lock.state_changed"),
    data: LockStateChangedPayloadSchema,
  }),
  z.strictObject({
    ...SseEnvelopeBase,
    event: z.literal("heartbeat"),
    data: HeartbeatPayloadSchema,
  }),
]);
export type SseEventEnvelope = z.infer<typeof SseEventEnvelopeSchema>;
