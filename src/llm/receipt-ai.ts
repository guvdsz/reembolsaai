import { createAnthropic } from "@ai-sdk/anthropic";
import { generateText, Output, type LanguageModelUsage } from "ai";
import type { ReceiptExtraction } from "./dto/receipt-extraction.dto.js";
import { receiptExtractionSchema } from "./dto/receipt-extraction.dto.js";
import type { ReceiptRecommendation } from "./dto/receipt-recommendation.dto.js";
import { receiptRecommendationSchema } from "./dto/receipt-recommendation.dto.js";
import type { ReceiptBudgetContext } from "./interfaces/receipt-budget-context.interface.js";
import type { ReceiptFile } from "./interfaces/receipt-file.interface.js";
import { RECEIPT_EXTRACTION_PROMPT } from "./prompts/receipt-extraction.prompt.js";
import { RECEIPT_RECOMMENDATION_PROMPT } from "./prompts/receipt-recommendation.prompt.js";

type ReceiptAiResult<T> = {
  output: T;
  usage: LanguageModelUsage;
};

export function generateReceiptExtraction(
  file: ReceiptFile,
  timeoutMs: number,
  modelId: string,
): Promise<ReceiptAiResult<ReceiptExtraction>> {
  return generateText({
    model: createAnthropic({
      apiKey: process.env.AI_GATEWAY_API_KEY,
    })(modelId),
    timeout: timeoutMs,
    output: Output.object({ schema: receiptExtractionSchema }),
    allowSystemInMessages: true,
    reasoning: "high",
    messages: [
      { role: "system", content: RECEIPT_EXTRACTION_PROMPT },
      {
        role: "user",
        content: [
          {
            type: "file",
            data: file.data,
            mediaType: file.mediaType,
            ...(file.filename === undefined ? {} : { filename: file.filename }),
          },
        ],
      },
    ],
  }).then((result) => ({ output: result.output, usage: result.usage }));
}

export function generateReceiptRecommendation(
  receiptExtraction: ReceiptExtraction,
  budgetContext: ReceiptBudgetContext,
  timeoutMs: number,
  modelId: string,
): Promise<ReceiptAiResult<ReceiptRecommendation>> {
  return generateText({
    model: createAnthropic({
      apiKey: process.env.AI_GATEWAY_API_KEY,
    })(modelId),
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
  }).then((result) => ({ output: result.output, usage: result.usage }));
}
