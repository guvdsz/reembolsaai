import type { ReceiptExtraction } from "../src/llm/dto/receipt-extraction.dto.js";
import type { ReceiptRecommendation } from "../src/llm/dto/receipt-recommendation.dto.js";
import type { GroundTruthCase } from "./schemas.js";

export type CallKind =
  "extraction" | "recommendation" | "endToEndRecommendation";

export type CallMetric = {
  inputTokens: number | null;
  outputTokens: number | null;
};

export type CallResult<T> = {
  output?: T;
  error?: string;
  metric: CallMetric;
};

export type TaskResult = {
  caseId: string;
  repetition: number;
  kind: CallKind;
  output?: ReceiptExtraction | ReceiptRecommendation;
  error?: string;
  metric?: CallMetric;
  costUsd: number | null;
};

export type EvalTask = {
  testCase: GroundTruthCase;
  repetition: number;
};

export type FieldName =
  | "type"
  | "total"
  | "issuedAt"
  | "issuerCnpj"
  | "accessKey"
  | "recipientTaxId"
  | "itemCount"
  | "nonReimbursableItemCount";

export type FieldComparison = {
  field: FieldName;
  expected: string | number | null;
  actual: string | number | null;
  status: "correct" | "wrong" | "invented";
};
