import { z } from "zod";
import { TtdcBreakdownSchema } from "./readiness";

export const BedLockStateSchema = z.enum([
  "AVAILABLE",
  "SOFT_LOCKED",
  "CONFIRMED",
  "RELEASED",
  "EXPIRED",
]);
export type BedLockState = z.infer<typeof BedLockStateSchema>;

export const BED_LOCK_TRANSITIONS: Readonly<
  Record<BedLockState, ReadonlyArray<BedLockState>>
> = {
  AVAILABLE: ["SOFT_LOCKED"],
  SOFT_LOCKED: ["CONFIRMED", "RELEASED", "EXPIRED"],
  CONFIRMED: ["RELEASED"],
  RELEASED: ["AVAILABLE"],
  EXPIRED: ["AVAILABLE", "SOFT_LOCKED"],
};

export function isValidBedLockTransition(
  from: BedLockState,
  to: BedLockState,
): boolean {
  return BED_LOCK_TRANSITIONS[from].includes(to);
}

export const BedClassSchema = z.enum([
  "ICU_GENERAL",
  "ICU_CARDIAC",
  "ICU_NEURO",
  "ICU_PEDIATRIC",
  "ICU_TRAUMA",
  "BURNS_UNIT",
]);
export type BedClass = z.infer<typeof BedClassSchema>;

export const ActorRoleSchema = z.enum([
  "PARAMEDIC",
  "DISPATCHER",
  "REFERRING_DOCTOR",
  "ER_DOCTOR",
  "SYSTEM",
]);
export type ActorRole = z.infer<typeof ActorRoleSchema>;

export const BedLockSchema = z.strictObject({
  bed_id: z.string().min(1),
  hospital_id: z.string().min(1),
  bed_class: BedClassSchema,
  state: BedLockStateSchema,
  locked_by_transfer_id: z.string().min(1).nullable(),
  lock_expires_at: z.iso.datetime().nullable(),
  version: z.number().int().min(1),
});
export type BedLock = z.infer<typeof BedLockSchema>;

export const BedLockRequestSchema = z.strictObject({
  transfer_id: z.string().min(1),
  hospital_id: z.string().min(1),
  bed_class: BedClassSchema,
  allow_fallback: z.boolean().default(false),
  idempotency_key: z.string().min(8).max(128),
});
export type BedLockRequest = z.infer<typeof BedLockRequestSchema>;

export const BedLockConflictFallbackSchema = z.strictObject({
  reason: z.literal("CAPACITY_CLAIMED_CONCURRENTLY"),
  requested_hospital_id: z.string().min(1),
  fallback_hospital_id: z.string().min(1).nullable(),
  fallback_ttdc: TtdcBreakdownSchema.nullable(),
});
export type BedLockConflictFallback = z.infer<
  typeof BedLockConflictFallbackSchema
>;

export const BedLockEventSchema = z
  .strictObject({
    event_id: z.string().min(1),
    bed_id: z.string().min(1),
    transfer_id: z.string().min(1),
    from_state: BedLockStateSchema,
    to_state: BedLockStateSchema,
    actor_role: ActorRoleSchema,
    reason: z.string().min(1).max(240),
    created_at: z.iso.datetime(),
  })
  .refine((ev) => isValidBedLockTransition(ev.from_state, ev.to_state), {
    message: "Invalid bed lock state transition",
  });
export type BedLockEvent = z.infer<typeof BedLockEventSchema>;
