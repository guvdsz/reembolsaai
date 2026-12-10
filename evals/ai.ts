import { openai } from "@ai-sdk/openai";
import { NoObjectGeneratedError, type LanguageModelUsage } from "ai";
import type { ReceiptExtraction } from "../src/llm/dto/receipt-extraction.dto.js";
import type { ReceiptRecommendation } from "../src/llm/dto/receipt-recommendation.dto.js";
import type { ReceiptBudgetContext } from "../src/llm/interfaces/receipt-budget-context.interface.js";
import { RECEIPT_EXTRACTION_MODEL_ID } from "../src/llm/llm.constants.js";
import { applyReceiptRecommendationRules } from "../src/llm/receipt-recommendation-rules.js";
import {
  generateReceiptExtraction,
  generateReceiptRecommendation,
} from "../src/llm/receipt-ai.js";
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
    generateReceiptExtraction(
      model,
      { ...file, mediaType: "image/png" },
      timeoutMs,
    ),
  );
}

export async function recommendReceipt(
  receiptExtraction: ReceiptExtraction,
  budgetContext: ReceiptBudgetContext,
  timeoutMs: number,
): Promise<CallResult<ReceiptRecommendation>> {
  const result = await measureCall(() =>
    generateReceiptRecommendation(
      model,
      receiptExtraction,
      budgetContext,
      timeoutMs,
    ),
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
