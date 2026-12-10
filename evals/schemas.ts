import { z } from "zod";
import { receiptExtractionSchema } from "../src/llm/dto/receipt-extraction.dto.js";
import { receiptRecommendationSchema } from "../src/llm/dto/receipt-recommendation.dto.js";

export const decisionSchema = receiptRecommendationSchema.pick({
  recommendation: true,
  reason: true,
  category: true,
});

export const groundTruthSchema = z.array(
  z.object({
    id: z.string(),
    budgetContext: z.object({
      receiptAmountCents: z.number().int().nonnegative().nullable(),
      categoryBudgets: z.array(
        z.object({
          categoryCode: z.string(),
          maxAmountCents: z.number().int().nonnegative(),
          allowExceed: z.boolean(),
        }),
      ),
    }),
    expected: z.object({
      extraction: receiptExtractionSchema,
      recommendation: decisionSchema,
    }),
  }),
);

export type GroundTruthCase = z.infer<typeof groundTruthSchema>[number];
