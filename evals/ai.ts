import { openai } from "@ai-sdk/openai";
import {
  generateText,
  NoObjectGeneratedError,
  Output,
  type LanguageModelUsage,
} from "ai";
import type { ReceiptExtraction } from "../src/llm/dto/receipt-extraction.dto.js";
import { receiptExtractionSchema } from "../src/llm/dto/receipt-extraction.dto.js";
import {
  receiptRecommendationSchema,
  type ReceiptRecommendation,
} from "../src/llm/dto/receipt-recommendation.dto.js";
import type { ReceiptBudgetContext } from "../src/llm/interfaces/receipt-budget-context.interface.js";
import { RECEIPT_EXTRACTION_MODEL_ID } from "../src/llm/llm.constants.js";
import { RECEIPT_EXTRACTION_PROMPT } from "../src/llm/prompts/receipt-extraction.prompt.js";
import { RECEIPT_RECOMMENDATION_PROMPT } from "../src/llm/prompts/receipt-recommendation.prompt.js";
import { applyReceiptRecommendationRules } from "../src/llm/receipt-recommendation-rules.js";
import type { CallMetric, CallResult } from "./types.js";

const model = openai(RECEIPT_EXTRACTION_MODEL_ID);

async function measureCall<T>(
  run: () => Promise<{ output: T; usage: LanguageModelUsage }>,
): Promise<CallResult<T>> {
  let usage: LanguageModelUsage | undefined;

  try {
    const result = await run();
    usage = result.usage;
    return {
      output: result.output,
      metric: makeMetric(usage),
    };
  } catch (error) {
    if (NoObjectGeneratedError.isInstance(error)) {
      usage = error.usage;
    }

    return {
      error:
        error instanceof Error
          ? `${error.name}: ${error.message}`
          : String(error),
      metric: makeMetric(usage),
    };
  }
}

function makeMetric(usage: LanguageModelUsage | undefined): CallMetric {
  return {
    inputTokens: usage?.inputTokens ?? null,
    outputTokens: usage?.outputTokens ?? null,
  };
}

export function extractReceipt(
  file: { data: Buffer; filename: string },
  timeoutMs: number,
): Promise<CallResult<ReceiptExtraction>> {
  return measureCall(() =>
    generateText({
      model,
      timeout: timeoutMs,
      output: Output.object({ schema: receiptExtractionSchema }),
      allowSystemInMessages: true,
      messages: [
        { role: "system", content: RECEIPT_EXTRACTION_PROMPT },
        {
          role: "user",
          content: [
            {
              type: "file",
              data: file.data,
              mediaType: "image/png",
              filename: file.filename,
            },
          ],
        },
      ],
    }),
  );
}

export async function recommendReceipt(
  receiptExtraction: ReceiptExtraction,
  budgetContext: ReceiptBudgetContext,
  timeoutMs: number,
): Promise<CallResult<ReceiptRecommendation>> {
  const result = await measureCall(() =>
    generateText({
      model,
      timeout: timeoutMs,
      output: Output.object({ schema: receiptRecommendationSchema }),
      allowSystemInMessages: true,
      messages: [
        { role: "system", content: RECEIPT_RECOMMENDATION_PROMPT },
        {
          role: "user",
          content: JSON.stringify({ receiptExtraction, budgetContext }),
        },
      ],
    }),
  );

  if (result.output === undefined) {
    return { error: result.error, metric: result.metric };
  }

  return {
    output: applyReceiptRecommendationRules(
      result.output,
      receiptExtraction,
      budgetContext,
    ),
    metric: result.metric,
  };
}
