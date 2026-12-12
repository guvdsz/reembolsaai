import { z } from "zod";

export const createDecisionDtoSchema = z.strictObject({
  decision: z.enum(["APROVADO", "REJEITADO"]),
  comment: z.string().trim().max(1000).optional(),
});

export type CreateDecisionDto = z.infer<typeof createDecisionDtoSchema>;
