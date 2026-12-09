import { z } from "zod";

export const getReimbursementsQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type GetReimbursementsQuery = z.infer<
  typeof getReimbursementsQuerySchema
>;
