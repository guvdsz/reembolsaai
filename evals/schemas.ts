import { z } from "zod";
import { receiptExtractionSchema } from "../src/llm/dto/receipt-extraction.dto.js";
import { receiptRecommendationSchema } from "../src/llm/dto/receipt-recommendation.dto.js";

function replaceNullTextFields(
  value: unknown,
  fields: string[],
): unknown {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return value;
  }

  const record = { ...value } as Record<string, unknown>;
  for (const field of fields) {
    if (record[field] === null) {
      record[field] = "";
    }
  }
  return record;
}

function normalizeExpectedExtraction(value: unknown): unknown {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return value;
  }

  const extraction = value as Record<string, unknown>;
  const document = replaceNullTextFields(extraction.document, [
    "number",
    "series",
    "accessKey",
    "verificationCode",
    "issuedAt",
    "remarks",
  ]);
  const issuer = replaceNullTextFields(extraction.issuer, [
    "legalName",
    "tradeName",
    "cnpj",
    "stateRegistration",
    "municipalRegistration",
  ]);
  const issuerRecord =
    issuer !== null && typeof issuer === "object" && !Array.isArray(issuer)
      ? (issuer as Record<string, unknown>)
      : undefined;
  const normalizedIssuer = issuerRecord
    ? {
        ...issuerRecord,
        address: replaceNullTextFields(issuerRecord.address, [
          "street",
          "number",
          "district",
          "city",
          "state",
          "zipCode",
        ]),
      }
    : issuer;

  const recipient =
    extraction.recipient === null
      ? { name: "", taxId: "" }
      : replaceNullTextFields(extraction.recipient, ["name", "taxId"]);

  const items = Array.isArray(extraction.items)
    ? extraction.items.map((item) =>
        replaceNullTextFields(item, ["code", "ncm", "cfop", "unit"]),
      )
    : extraction.items;

  return {
    ...extraction,
    document,
    issuer: normalizedIssuer,
    recipient,
    items,
  };
}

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
      extraction: z.preprocess(
        normalizeExpectedExtraction,
        receiptExtractionSchema,
      ),
      recommendation: decisionSchema,
    }),
  }),
);

export type GroundTruthCase = z.infer<typeof groundTruthSchema>[number];
