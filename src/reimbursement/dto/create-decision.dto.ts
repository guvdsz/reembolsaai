import { z } from "zod";

export const createDecisionDtoSchema = z.strictObject({
  decision: z.enum(["APPROVED", "REJECTED"]),
  comment: z.string().trim().max(1000).optional(),
});

export type CreateDecisionDto = z.infer<typeof createDecisionDtoSchema>;
