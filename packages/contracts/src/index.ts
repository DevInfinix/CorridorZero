import { z } from "zod";

export const HealthContractSchema = z.object({
  status: z.literal("ok"),
  service: z.string(),
  version: z.string(),
});
export type HealthContract = z.infer<typeof HealthContractSchema>;
