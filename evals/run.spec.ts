import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { RECEIPT_EXTRACTION_MODEL_ID } from "../src/llm/llm.constants.js";
import { groundTruthSchema } from "./schemas.js";
import { buildReport } from "./run.js";
import type { TaskResult } from "./types.js";

const cases = groundTruthSchema.parse(
  JSON.parse(
    readFileSync(new URL("./data/ground-truth.json", import.meta.url), "utf8"),
  ),
);

describe("buildReport end-to-end recommendation", () => {
  it("reports recommendation from extracted fields separately from ground truth", () => {
    const results: TaskResult[] = [
      {
        caseId: "nf-006",
        repetition: 1,
        kind: "recommendation",
        output: {
          recommendation: "APPROVE",
          reason: "Ground-truth extraction recommendation",
          category: "MEALS",
          model: RECEIPT_EXTRACTION_MODEL_ID,
        },
        costUsd: 0,
      },
      {
        caseId: "nf-006",
        repetition: 1,
        kind: "endToEndRecommendation",
        output: {
          recommendation: "REVIEW",
          reason: "Extracted fields failed validation",
          category: "MEALS",
          model: RECEIPT_EXTRACTION_MODEL_ID,
        },
        costUsd: 0,
      },
    ];

    const report = buildReport({
      cases,
      results,
      estimatedCostUsd: 0,
      maxCostUsd: 5,
      spendLimitReached: false,
    });

    expect(report.summary.recommendation.compared).toBe(1);
    expect(report.summary.recommendation.falseApprovals).toBe(1);
    expect(report.summary.endToEndRecommendation.compared).toBe(1);
    expect(report.summary.endToEndRecommendation.accuracyPercent).toBe(100);
    expect(report.summary.endToEndRecommendation.falseApprovals).toBe(0);
    expect(
      report.summary.endToEndRecommendation.expectedAgainstObtained.REVIEW
        .REVIEW,
    ).toBe(1);
  });
});
