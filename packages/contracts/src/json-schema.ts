import { z } from "zod";
import {
  CachedProviderResponseSchema,
  ProviderQuotaStatusSchema,
} from "./cache-quota";
import { CityPackSchema } from "./city-pack";
import {
  BedLockEventSchema,
  BedLockRequestSchema,
  BedLockSchema,
} from "./lock";
import { SseEventEnvelopeSchema } from "./pre-alert";
import { HospitalReadinessSchema } from "./readiness";
import { AmbulanceTelemetrySchema, CorridorStatusSchema } from "./telemetry";
import { TriageRequestSchema } from "./triage";

export function generateContractsJsonSchemas() {
  return {
    CityPack: z.toJSONSchema(CityPackSchema, { target: "draft-2020-12" }),
    TriageRequest: z.toJSONSchema(TriageRequestSchema, {
      target: "draft-2020-12",
    }),
    HospitalReadiness: z.toJSONSchema(HospitalReadinessSchema, {
      target: "draft-2020-12",
    }),
    BedLock: z.toJSONSchema(BedLockSchema, { target: "draft-2020-12" }),
    BedLockRequest: z.toJSONSchema(BedLockRequestSchema, {
      target: "draft-2020-12",
    }),
    BedLockEvent: z.toJSONSchema(BedLockEventSchema, {
      target: "draft-2020-12",
    }),
    SseEventEnvelope: z.toJSONSchema(SseEventEnvelopeSchema, {
      target: "draft-2020-12",
    }),
    AmbulanceTelemetry: z.toJSONSchema(AmbulanceTelemetrySchema, {
      target: "draft-2020-12",
    }),
    CorridorStatus: z.toJSONSchema(CorridorStatusSchema, {
      target: "draft-2020-12",
    }),
    ProviderQuotaStatus: z.toJSONSchema(ProviderQuotaStatusSchema, {
      target: "draft-2020-12",
    }),
    CachedProviderResponse: z.toJSONSchema(CachedProviderResponseSchema, {
      target: "draft-2020-12",
    }),
  };
}
