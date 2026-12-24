import { z } from "zod";

export const HealthContractSchema = z.object({
  status: z.literal("ok"),
  service: z.string(),
  version: z.string(),
});
export type HealthContract = z.infer<typeof HealthContractSchema>;

export * from "./geo";
export * from "./city-pack";
export * from "./triage";
export * from "./readiness";
export * from "./lock";
export * from "./pre-alert";
export * from "./cache-quota";
export * from "./telemetry";
export * from "./json-schema";
