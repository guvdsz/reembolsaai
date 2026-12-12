import "dotenv/config";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { ReceiptExtraction } from "../src/llm/dto/receipt-extraction.dto.js";
import { extractReceipt, recommendReceipt } from "./ai.js";
import { groundTruthSchema, type GroundTruthCase } from "./schemas.js";
import type {
  CallKind,
  CallMetric,
  EvalTask,
  FieldComparison,
  FieldName,
  TaskResult,
} from "./types.js";

const repetitions = 3;
const defaultParallelCalls = 3;
const defaultMaxCostUsd = 5;
const tokenEstimate = {
  extraction: { input: 16_000, output: 4_000 },
  recommendation: { input: 6_500, output: 500 },
};

const rootDir = resolve(import.meta.dirname, "..");
const groundTruthPath = resolve(rootDir, "evals/data/ground-truth.json");
const examplesDir = resolve(rootDir, "evals/data/examples");
const resultsDir = resolve(rootDir, "eval-results");

function positiveNumberFromEnv(name: string, fallback?: number): number {
  const raw = process.env[name];
  const value =
    raw === undefined && fallback !== undefined ? fallback : Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} must be a positive number.`);
  }
  return value;
}

function integerFromEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  const value = raw === undefined ? fallback : Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive integer.`);
  }
  return value;
}

function redactSecrets(message: string): string {
  const apiKey = process.env.AI_GATEWAY_API_KEY;
  return apiKey ? message.replaceAll(apiKey, "[REDACTED]") : message;
}

async function loadGroundTruth(): Promise<GroundTruthCase[]> {
  const json = JSON.parse(await readFile(groundTruthPath, "utf8")) as unknown;
  const cases = groundTruthSchema.parse(json);
  if (cases.length === 0) {
    throw new Error("Ground truth contains no evaluation cases.");
  }

  for (const testCase of cases) {
    await readFile(resolve(examplesDir, `${testCase.id}.png`));
  }

  return cases;
}

function costFor(metric: CallMetric, inputPrice: number, outputPrice: number) {
  if (metric.inputTokens === null || metric.outputTokens === null) {
    return null;
  }

  return (
    (metric.inputTokens * inputPrice + metric.outputTokens * outputPrice) /
    1_000_000
  );
}

function estimateRunCost(
  caseCount: number,
  inputPrice: number,
  outputPrice: number,
): number {
  const callsPerKind = caseCount * repetitions;
  const estimateFor = (kind: "extraction" | "recommendation") => {
    const tokens = tokenEstimate[kind];
    return (
      (tokens.input * inputPrice + tokens.output * outputPrice) / 1_000_000
    );
  };

  return (
    callsPerKind *
    (estimateFor("extraction") + 2 * estimateFor("recommendation"))
  );
}

const extractionFields: FieldName[] = [
  "type",
  "total",
  "issuedAt",
  "issuerCnpj",
  "accessKey",
  "recipientTaxId",
  "itemCount",
  "nonReimbursableItemCount",
];

function normalizeDigits(
  value: string | number | null,
): string | number | null {
  return value === null ? null : String(value).replace(/\D/g, "");
}

function normalizeDate(value: string | number | null): string | number | null {
  return typeof value === "string" ? value.slice(0, 10) : value;
}

function compareField(
  field: FieldName,
  expected: string | number | null,
  actual: string | number | null,
  equal: (
    expected: string | number | null,
    actual: string | number | null,
  ) => boolean = (left, right) => left === right,
): FieldComparison {
  const status =
    expected === null && actual !== null
      ? "invented"
      : equal(expected, actual)
        ? "correct"
        : "wrong";
  return { field, expected, actual, status };
}

function countNonReimbursableItems(extraction: ReceiptExtraction): number {
  return extraction.items.filter((item) => item.isPotentiallyNonReimbursable)
    .length;
}

function compareExtraction(
  expected: ReceiptExtraction,
  actual: ReceiptExtraction,
): FieldComparison[] {
  return [
    compareField("type", expected.type, actual.type),
    compareField(
      "total",
      expected.totals.total,
      actual.totals.total,
      (left, right) =>
        left === null || right === null
          ? left === right
          : typeof left === "number" &&
            typeof right === "number" &&
            Math.abs(left - right) <= 0.0100000001,
    ),
    compareField(
      "issuedAt",
      expected.document.issuedAt,
      actual.document.issuedAt,
      (left, right) => normalizeDate(left) === normalizeDate(right),
    ),
    compareField(
      "issuerCnpj",
      expected.issuer.cnpj,
      actual.issuer.cnpj,
      (left, right) => normalizeDigits(left) === normalizeDigits(right),
    ),
    compareField(
      "accessKey",
      expected.document.accessKey,
      actual.document.accessKey,
      (left, right) => normalizeDigits(left) === normalizeDigits(right),
    ),
    compareField(
      "recipientTaxId",
      expected.recipient?.taxId ?? null,
      actual.recipient?.taxId ?? null,
      (left, right) => normalizeDigits(left) === normalizeDigits(right),
    ),
    compareField("itemCount", expected.items.length, actual.items.length),
    compareField(
      "nonReimbursableItemCount",
      countNonReimbursableItems(expected),
      countNonReimbursableItems(actual),
    ),
  ];
}

export function buildReport({
  cases,
  results,
  estimatedCostUsd,
  maxCostUsd,
  spendLimitReached,
}: {
  cases: GroundTruthCase[];
  results: TaskResult[];
  estimatedCostUsd: number;
  maxCostUsd: number;
  spendLimitReached: boolean;
}) {
  const casesById = new Map(cases.map((testCase) => [testCase.id, testCase]));
  const fieldCounts = new Map<
    FieldName,
    { correct: number; wrong: number; invented: number }
  >(
    extractionFields.map((field) => [
      field,
      { correct: 0, wrong: 0, invented: 0 },
    ]),
  );
  const expectedAgainstObtained = {
    APROVAR: { APROVAR: 0, REVISAR: 0, REJEITAR: 0 },
    REVISAR: { APROVAR: 0, REVISAR: 0, REJEITAR: 0 },
    REJEITAR: { APROVAR: 0, REVISAR: 0, REJEITAR: 0 },
  };
  const endToEndExpectedAgainstObtained = {
    APROVAR: { APROVAR: 0, REVISAR: 0, REJEITAR: 0 },
    REVISAR: { APROVAR: 0, REVISAR: 0, REJEITAR: 0 },
    REJEITAR: { APROVAR: 0, REVISAR: 0, REJEITAR: 0 },
  };
  let extractionSamples = 0;
  let comparedFields = 0;
  let correctFields = 0;
  let inventedValues = 0;
  let comparedRecommendations = 0;
  let correctRecommendations = 0;
  let falseApprovals = 0;
  let comparedEndToEndRecommendations = 0;
  let correctEndToEndRecommendations = 0;
  let endToEndFalseApprovals = 0;

  const evaluations = results.map((result) => {
    const testCase = casesById.get(result.caseId);
    if (!testCase) {
      throw new Error(`Unknown evaluation case: ${result.caseId}`);
    }

    let fieldComparisons: FieldComparison[] | null = null;
    let recommendationComparison: {
      expected: string;
      actual: string;
      correct: boolean;
    } | null = null;

    if (
      result.kind === "extraction" &&
      result.output &&
      "totals" in result.output
    ) {
      extractionSamples += 1;
      fieldComparisons = compareExtraction(
        testCase.expected.extraction,
        result.output,
      );
      for (const comparison of fieldComparisons) {
        const counts = fieldCounts.get(comparison.field);
        if (!counts) {
          throw new Error(`Missing extraction metric: ${comparison.field}`);
        }
        counts[comparison.status] += 1;
        comparedFields += 1;
        if (comparison.status === "correct") {
          correctFields += 1;
        }
        if (comparison.status === "invented") {
          inventedValues += 1;
        }
      }
    }

    if (
      (result.kind === "recommendation" ||
        result.kind === "endToEndRecommendation") &&
      result.output &&
      "recommendation" in result.output
    ) {
      const expected = testCase.expected.recommendation.recommendation;
      const actual = result.output.recommendation;
      const correct = actual === expected;
      if (result.kind === "recommendation") {
        comparedRecommendations += 1;
        expectedAgainstObtained[expected][actual] += 1;
        if (correct) {
          correctRecommendations += 1;
        }
        if (expected !== "APROVAR" && actual === "APROVAR") {
          falseApprovals += 1;
        }
      } else {
        comparedEndToEndRecommendations += 1;
        endToEndExpectedAgainstObtained[expected][actual] += 1;
        if (correct) {
          correctEndToEndRecommendations += 1;
        }
        if (expected !== "APROVAR" && actual === "APROVAR") {
          endToEndFalseApprovals += 1;
        }
      }
      recommendationComparison = { expected, actual, correct };
    }

    return {
      caseId: result.caseId,
      repetition: result.repetition,
      kind: result.kind,
      expected:
        result.kind === "extraction"
          ? testCase.expected.extraction
          : testCase.expected.recommendation,
      actual: result.output ?? null,
      fieldComparisons,
      recommendationComparison,
      error: result.error ?? null,
      costUsd: result.costUsd,
    };
  });

  const errors = results.filter((result) => result.error).length;
  const endToEndCallCount = results.filter(
    (result) => result.kind === "endToEndRecommendation",
  ).length;
  const endToEndAttempted = cases.length * repetitions;
  const measuredCostUsd = results.reduce(
    (total, result) => total + (result.costUsd ?? 0),
    0,
  );
  const extractionAccuracy =
    comparedFields === 0 ? 0 : (correctFields / comparedFields) * 100;
  const fields = Object.fromEntries(
    [...fieldCounts].map(([field, counts]) => {
      const compared = counts.correct + counts.wrong + counts.invented;
      return [
        field,
        {
          ...counts,
          compared,
          accuracyPercent:
            compared === 0 ? 0 : (counts.correct / compared) * 100,
        },
      ];
    }),
  );

  return {
    createdAt: new Date().toISOString(),
    summary: {
      calls: {
        expected: cases.length * repetitions * 3,
        completed: results.length,
        errors,
        notRun: cases.length * repetitions * 3 - results.length,
      },
      extraction: {
        successfulSamples: extractionSamples,
        attempted: cases.length * repetitions,
        comparedFields,
        correctFields,
        inventedValues,
        accuracyPercent: extractionAccuracy,
        fields,
      },
      recommendation: {
        correct: correctRecommendations,
        compared: comparedRecommendations,
        accuracyPercent:
          comparedRecommendations === 0
            ? 0
            : (correctRecommendations / comparedRecommendations) * 100,
        expectedAgainstObtained,
        falseApprovals,
      },
      endToEndRecommendation: {
        correct: correctEndToEndRecommendations,
        compared: comparedEndToEndRecommendations,
        expected: endToEndAttempted,
        notRun: endToEndAttempted - endToEndCallCount,
        errors: results.filter(
          (result) => result.kind === "endToEndRecommendation" && result.error,
        ).length,
        accuracyPercent:
          comparedEndToEndRecommendations === 0
            ? 0
            : (correctEndToEndRecommendations /
                comparedEndToEndRecommendations) *
              100,
        expectedAgainstObtained: endToEndExpectedAgainstObtained,
        falseApprovals: endToEndFalseApprovals,
      },
      cost: {
        estimatedUsd: estimatedCostUsd,
        measuredUsd: measuredCostUsd,
        maxUsd: maxCostUsd,
        spendLimitReached,
        callsWithUnknownUsage: results.filter(
          (result) => result.metric !== undefined && result.costUsd === null,
        ).length,
      },
    },
    evaluations,
  };
}

async function main(): Promise<void> {
  if (!process.env.AI_GATEWAY_API_KEY?.trim()) {
    throw new Error(
      "AI_GATEWAY_API_KEY is required to run the LLM evaluations.",
    );
  }
  const modelId = process.env.AI_MODEL?.trim();
  if (!modelId) {
    throw new Error("AI_MODEL is required to run the LLM evaluations.");
  }

  const inputPrice = positiveNumberFromEnv(
    "EVAL_INPUT_PRICE_USD_PER_MILLION_TOKENS",
  );
  const outputPrice = positiveNumberFromEnv(
    "EVAL_OUTPUT_PRICE_USD_PER_MILLION_TOKENS",
  );
  const maxCostUsd = positiveNumberFromEnv(
    "EVAL_MAX_COST_USD",
    defaultMaxCostUsd,
  );
  const parallelCalls = integerFromEnv(
    "EVAL_PARALLEL_CALLS",
    defaultParallelCalls,
  );
  if (parallelCalls > 4) {
    throw new Error("EVAL_PARALLEL_CALLS must not exceed 4.");
  }
  const timeoutMs = integerFromEnv("LLM_TIMEOUT_MS", 30_000);

  const cases = await loadGroundTruth();
  const estimatedCostUsd = estimateRunCost(
    cases.length,
    inputPrice,
    outputPrice,
  );
  if (estimatedCostUsd > maxCostUsd) {
    throw new Error(
      `Estimated run cost ($${estimatedCostUsd.toFixed(4)}) exceeds EVAL_MAX_COST_USD ($${maxCostUsd.toFixed(2)}); no calls were made.`,
    );
  }

  const tasks: EvalTask[] = [];
  for (const testCase of cases) {
    for (let repetition = 1; repetition <= repetitions; repetition += 1) {
      tasks.push({ testCase, repetition });
    }
  }

  const results: TaskResult[] = [];
  let spentUsd = 0;
  let nextTask = 0;
  let spendLimitReached = false;

  async function worker(): Promise<void> {
    while (nextTask < tasks.length && !spendLimitReached) {
      const task = tasks[nextTask];
      nextTask += 1;
      if (!task) {
        return;
      }

      async function runCall<T extends TaskResult["output"]>(
        kind: CallKind,
        run: () => Promise<{
          output?: T;
          error?: string;
          metric: CallMetric;
        }>,
      ): Promise<T | undefined> {
        if (spendLimitReached) {
          return undefined;
        }

        let output: T | undefined;
        let metric: CallMetric | undefined;
        let error: string | undefined;
        try {
          const result = await run();
          output = result.output;
          metric = result.metric;
          error = result.error;
        } catch (cause) {
          error =
            cause instanceof Error
              ? `${cause.name}: ${cause.message}`
              : String(cause);
        }

        if (error) {
          error = redactSecrets(error);
        } else if (output === undefined) {
          error = "AI call returned no output.";
        }

        const costUsd = metric
          ? costFor(metric, inputPrice, outputPrice)
          : null;
        if (costUsd !== null) {
          spentUsd += costUsd;
          if (spentUsd >= maxCostUsd) {
            spendLimitReached = true;
          }
        }

        results.push({
          caseId: task.testCase.id,
          repetition: task.repetition,
          kind,
          ...(output === undefined ? {} : { output }),
          ...(error === undefined ? {} : { error }),
          ...(metric === undefined ? {} : { metric }),
          costUsd,
        });
        console.log(
          `${task.testCase.id} run ${task.repetition} ${kind}: ${error ? `ERROR ${error}` : "done"}`,
        );
        return output;
      }

      const extraction = await runCall<ReceiptExtraction>(
        "extraction",
        async () => {
          const data = await readFile(
            resolve(examplesDir, `${task.testCase.id}.png`),
          );
          return extractReceipt(
            { data, filename: `${task.testCase.id}.png` },
            timeoutMs,
            modelId,
          );
        },
      );

      await runCall("recommendation", () =>
        recommendReceipt(
          task.testCase.expected.extraction,
          task.testCase.budgetContext,
          timeoutMs,
          modelId,
        ),
      );

      if (extraction !== undefined) {
        await runCall("endToEndRecommendation", () =>
          recommendReceipt(
            extraction,
            task.testCase.budgetContext,
            timeoutMs,
            modelId,
          ),
        );
      }
    }
  }

  await Promise.all(Array.from({ length: parallelCalls }, () => worker()));

  const report = buildReport({
    cases,
    results,
    estimatedCostUsd,
    maxCostUsd,
    spendLimitReached,
  });
  await mkdir(resultsDir, { recursive: true });
  const timestamp = new Date().toISOString().replaceAll(":", "-");
  const resultPath = resolve(resultsDir, `${timestamp}.json`);
  await writeFile(resultPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

  const accuracy = report.summary.recommendation.accuracyPercent;
  const endToEndAccuracy =
    report.summary.endToEndRecommendation.accuracyPercent;
  console.log(`Evaluation report saved to ${resultPath}`);
  console.log(
    `Extraction field accuracy: ${report.summary.extraction.accuracyPercent.toFixed(1)}% ` +
      `(${report.summary.extraction.inventedValues} invented values); ` +
      `recommendation accuracy: ${accuracy.toFixed(1)}% ` +
      `(${report.summary.recommendation.falseApprovals} false approvals); ` +
      `end-to-end recommendation accuracy: ${endToEndAccuracy.toFixed(1)}% ` +
      `(${report.summary.endToEndRecommendation.falseApprovals} false approvals); ` +
      `measured cost: $${report.summary.cost.measuredUsd.toFixed(4)}.`,
  );
  if (report.summary.calls.errors > 0 || spendLimitReached) {
    process.exitCode = 1;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  main().catch((error: unknown) => {
    const message =
      error instanceof Error
        ? `${error.name}: ${error.message}`
        : String(error);
    console.error(redactSecrets(message));
    process.exitCode = 1;
  });
}
