import { z } from "zod";

export const receiptRecommendationSchema = z.strictObject({
  recommendation: z.enum(["APPROVE", "REJECT", "REVIEW"]),
  reason: z.string().trim().min(1),
  category: z.enum(["MEALS", "TRANSPORT", "LODGING", "SUPPLIES", "OTHER"]),
});

export type ReceiptRecommendation = z.infer<
  typeof receiptRecommendationSchema
> & {
  model: string;
};
