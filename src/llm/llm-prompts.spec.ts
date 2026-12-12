import { receiptExtractionSchema } from "./dto/receipt-extraction.dto.js";
import { receiptRecommendationSchema } from "./dto/receipt-recommendation.dto.js";
import { RECEIPT_EXTRACTION_PROMPT } from "./prompts/receipt-extraction.prompt.js";
import { RECEIPT_RECOMMENDATION_PROMPT } from "./prompts/receipt-recommendation.prompt.js";

describe("LLM prompts", () => {
  it("requests extraction and explanations in Brazilian Portuguese", () => {
    expect(RECEIPT_EXTRACTION_PROMPT).toContain(
      "Extraia informações estruturadas",
    );
    expect(RECEIPT_RECOMMENDATION_PROMPT).toContain(
      "justificativa em português do Brasil",
    );
    expect(receiptRecommendationSchema.shape.reason.description).toContain(
      "português do Brasil",
    );
    expect(
      receiptExtractionSchema.shape.document.shape.accessKey.description,
    ).toContain("Transcreva exatamente");
  });
});
