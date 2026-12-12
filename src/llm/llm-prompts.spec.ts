import { z } from "zod";
import { receiptExtractionSchema } from "./dto/receipt-extraction.dto.js";
import { receiptRecommendationSchema } from "./dto/receipt-recommendation.dto.js";
import { RECEIPT_EXTRACTION_PROMPT } from "./prompts/receipt-extraction.prompt.js";
import { RECEIPT_RECOMMENDATION_PROMPT } from "./prompts/receipt-recommendation.prompt.js";

function countUnionSchemas(schema: unknown): number {
  if (Array.isArray(schema)) {
    return schema.reduce(
      (count, item) => count + countUnionSchemas(item),
      0,
    );
  }
  if (schema === null || typeof schema !== "object") {
    return 0;
  }

  const record = schema as Record<string, unknown>;
  const hasUnion =
    Array.isArray(record.anyOf) ||
    Array.isArray(record.oneOf) ||
    (Array.isArray(record.type) && record.type.includes("null"));
  return (
    Number(hasUnion) +
    Object.values(record).reduce(
      (count, item) => count + countUnionSchemas(item),
      0,
    )
  );
}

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

  it("keeps the extraction output schema within Anthropic's union limit", () => {
    const modelSchema = z.toJSONSchema(receiptExtractionSchema, {
      io: "input",
    });

    expect(countUnionSchemas(modelSchema)).toBeLessThanOrEqual(16);
    expect(
      receiptExtractionSchema.shape.document.shape.accessKey.parse(""),
    ).toBeNull();
    expect(
      receiptExtractionSchema.shape.recipient.parse({
        name: "",
        taxId: "",
      }),
    ).toBeNull();
  });
});
