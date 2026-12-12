import { generateText, gateway, Output } from "ai";
import type { ReceiptExtraction } from "./dto/receipt-extraction.dto.js";
import { receiptExtractionSchema } from "./dto/receipt-extraction.dto.js";
import { receiptRecommendationSchema } from "./dto/receipt-recommendation.dto.js";
import type { ReceiptBudgetContext } from "./interfaces/receipt-budget-context.interface.js";
import type { ReceiptFile } from "./interfaces/receipt-file.interface.js";
import { RECEIPT_EXTRACTION_PROMPT } from "./prompts/receipt-extraction.prompt.js";
import { RECEIPT_RECOMMENDATION_PROMPT } from "./prompts/receipt-recommendation.prompt.js";

export function generateReceiptExtraction(
  file: ReceiptFile,
  timeoutMs: number,
  modelId: string,
) {
  return generateText({
    model: gateway(modelId),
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
            mediaType: file.mediaType,
            ...(file.filename === undefined ? {} : { filename: file.filename }),
          },
        ],
      },
    ],
  });
}

export function generateReceiptRecommendation(
  receiptExtraction: ReceiptExtraction,
  budgetContext: ReceiptBudgetContext,
  timeoutMs: number,
  modelId: string,
) {
  return generateText({
    model: gateway(modelId),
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
  });
}
