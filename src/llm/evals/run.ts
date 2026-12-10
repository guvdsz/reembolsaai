import "dotenv/config";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { ConfigService } from "@nestjs/config";
import { Test, type TestingModule } from "@nestjs/testing";
import { openai } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";
import { z } from "zod";
import { PrismaService } from "../../prisma/prisma.service.js";
import {
  receiptExtractionSchema,
  type ReceiptExtraction,
} from "../dto/receipt-extraction.dto.js";
import {
  receiptRecommendationSchema,
  type ReceiptRecommendation,
} from "../dto/receipt-recommendation.dto.js";
import type { ReceiptBudgetContext } from "../interfaces/receipt-budget-context.interface.js";
import { LlmService } from "../llm.service.js";
import {
  RECEIPT_EXTRACTION_MODEL,
  RECEIPT_EXTRACTION_MODEL_ID,
} from "../llm.constants.js";
import { RECEIPT_EXTRACTION_PROMPT_VERSION } from "../prompts/receipt-extraction.prompt.js";
import { RECEIPT_RECOMMENDATION_PROMPT_VERSION } from "../prompts/receipt-recommendation.prompt.js";

const EVAL_RUNNER_VERSION = "receipt-evals-v1";
const REPETITIONS = 3;
const DEFAULT_PARALLEL_CALLS = 3;
const DEFAULT_MAX_COST_USD = 5;
const DEFAULT_TOKEN_ESTIMATES = {
  extraction: { input: 16_000, output: 4_000 },
  recommendation: { input: 6_500, output: 500 },
};

const decisionSchema = receiptRecommendationSchema.pick({
  recommendation: true,
  reason: true,
  category: true,
});
const groundTruthSchema = z.array(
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
      extraction: receiptExtractionSchema,
      recommendation: decisionSchema,
    }),
  }),
);

type GroundTruthCase = z.infer<typeof groundTruthSchema>[number];
type CallKind = "extraction" | "recommendation";
type CallMetric = {
  type: string;
  success: boolean;
  durationMs: number;
  inputTokens: number | null;
  outputTokens: number | null;
};
type TaskResult = {
  caseId: string;
  repetition: number;
  kind: CallKind;
  output?: ReceiptExtraction | ReceiptRecommendation;
  error?: string;
  metric?: CallMetric;
  costUsd: number | null;
};
type FieldName =
  "type" | "total" | "issuedAt" | "issuerCnpj" | "recipientTaxId" | "itemCount";
type FieldComparison = {
  field: FieldName;
  status: "correct" | "wrong" | "invented";
};

const rootDir = resolve(import.meta.dirname, "../../..");
const groundTruthPath = resolve(rootDir, "src/llm/data/ground-truth.json");
const examplesDir = resolve(rootDir, "src/llm/data/examples");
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

function callPriceUsd(kind: CallKind): number {
  const estimate = DEFAULT_TOKEN_ESTIMATES[kind];
  return (
    (estimate.input * inputPricePerMillion) / 1_000_000 +
    (estimate.output * outputPricePerMillion) / 1_000_000
  );
}

const inputPricePerMillion = positiveNumberFromEnv(
  "EVAL_INPUT_PRICE_USD_PER_MILLION_TOKENS",
);
const outputPricePerMillion = positiveNumberFromEnv(
  "EVAL_OUTPUT_PRICE_USD_PER_MILLION_TOKENS",
);
const maxCostUsd = positiveNumberFromEnv(
  "EVAL_MAX_COST_USD",
  DEFAULT_MAX_COST_USD,
);
const configuredParallelCalls = integerFromEnv(
  "EVAL_PARALLEL_CALLS",
  DEFAULT_PARALLEL_CALLS,
);
if (configuredParallelCalls > 4) {
  throw new Error("EVAL_PARALLEL_CALLS must not exceed 4.");
}

const timeoutMs = integerFromEnv("LLM_TIMEOUT_MS", 30_000);

function costFor(metric: CallMetric): number | null {
  if (metric.inputTokens === null || metric.outputTokens === null) {
    return null;
  }
  return (
    (metric.inputTokens * inputPricePerMillion +
      metric.outputTokens * outputPricePerMillion) /
    1_000_000
  );
}

function redactSecrets(message: string): string {
  const apiKey = process.env.OPENAI_API_KEY;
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

function estimateRunCostUsd(caseCount: number): number {
  const callsPerKind = caseCount * REPETITIONS;
  return (
    callsPerKind * (callPriceUsd("extraction") + callPriceUsd("recommendation"))
  );
}

function normalizeDigits(value: string | null): string | null {
  return value === null ? null : value.replace(/\D/g, "");
}

function normalizeDate(value: string | null): string | null {
  return value === null ? null : value.slice(0, 10);
}

function compareField(
  field: FieldName,
  expected: string | number | null,
  actual: string | number | null,
  normalize: (value: string | number | null) => string | number | null = (
    value,
  ) => value,
): FieldComparison {
  const status =
    expected === null && actual !== null
      ? "invented"
      : normalize(expected) === normalize(actual)
        ? "correct"
        : "wrong";
  return { field, status };
}

function compareMoney(
  expected: number | null,
  actual: number | null,
): FieldComparison {
  const status =
    expected === null && actual !== null
      ? "invented"
      : expected === null || actual === null
        ? expected === actual
          ? "correct"
          : "wrong"
        : Math.abs(expected - actual) <= 0.0100000001
          ? "correct"
          : "wrong";
  return { field: "total", status };
}

function compareExtraction(
  expected: ReceiptExtraction,
  actual: ReceiptExtraction,
): FieldComparison[] {
  return [
    compareField("type", expected.type, actual.type),
    compareMoney(expected.totals.total, actual.totals.total),
    compareField(
      "issuedAt",
      expected.document.issuedAt,
      actual.document.issuedAt,
      (value) => (typeof value === "string" ? normalizeDate(value) : value),
    ),
    compareField(
      "issuerCnpj",
      expected.issuer.cnpj,
      actual.issuer.cnpj,
      (value) => (typeof value === "string" ? normalizeDigits(value) : value),
    ),
    compareField(
      "recipientTaxId",
      expected.recipient?.taxId ?? null,
      actual.recipient?.taxId ?? null,
      (value) => (typeof value === "string" ? normalizeDigits(value) : value),
    ),
    compareField("itemCount", expected.items.length, actual.items.length),
  ];
}

function makeCallId(
  caseId: string,
  repetition: number,
  kind: CallKind,
): string {
  return `eval-${caseId}-${repetition}-${kind}`;
}

async function main(): Promise<void> {
  if (!process.env.OPENAI_API_KEY?.trim()) {
    throw new Error("OPENAI_API_KEY is required to run the LLM evaluations.");
  }

  const cases = await loadGroundTruth();
  const estimatedCostUsd = estimateRunCostUsd(cases.length);
  if (estimatedCostUsd > maxCostUsd) {
    throw new Error(
      `Estimated run cost ($${estimatedCostUsd.toFixed(4)}) exceeds EVAL_MAX_COST_USD ($${maxCostUsd.toFixed(2)}); no calls were made.`,
    );
  }

  const metricsByCallId = new Map<string, CallMetric>();
  const prismaMock = {
    llmCall: {
      create: async ({
        data,
      }: {
        data: {
          reimbursementId: string;
          type: string;
          success: boolean;
          durationMs: number;
          inputTokens: number | null;
          outputTokens: number | null;
        };
      }) => {
        metricsByCallId.set(data.reimbursementId, {
          type: data.type,
          success: data.success,
          durationMs: data.durationMs,
          inputTokens: data.inputTokens,
          outputTokens: data.outputTokens,
        });
        return {};
      },
    },
  };

  const module: TestingModule = await Test.createTestingModule({
    providers: [
      {
        provide: LlmService,
        useFactory: (
          prisma: PrismaService,
          extractionModel: LanguageModel,
          config: ConfigService,
        ) => new LlmService(prisma, extractionModel, config),
        inject: [PrismaService, RECEIPT_EXTRACTION_MODEL, ConfigService],
      },
      { provide: PrismaService, useValue: prismaMock },
      {
        provide: RECEIPT_EXTRACTION_MODEL,
        useValue: openai(RECEIPT_EXTRACTION_MODEL_ID),
      },
      {
        provide: ConfigService,
        useValue: new ConfigService({ LLM_TIMEOUT_MS: timeoutMs }),
      },
    ],
  }).compile();

  const service = module.get(LlmService);
  const tasks: Array<{
    testCase: GroundTruthCase;
    repetition: number;
    kind: CallKind;
  }> = [];
  for (const testCase of cases) {
    for (let repetition = 1; repetition <= REPETITIONS; repetition += 1) {
      tasks.push({ testCase, repetition, kind: "extraction" });
      tasks.push({ testCase, repetition, kind: "recommendation" });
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

      const callId = makeCallId(task.testCase.id, task.repetition, task.kind);
      let output: TaskResult["output"];
      let errorMessage: string | undefined;
      try {
        if (task.kind === "extraction") {
          const imageData = await readFile(
            resolve(examplesDir, `${task.testCase.id}.png`),
          );
          output = await service.extractReceipt({
            file: {
              data: imageData,
              mediaType: "image/png",
              filename: `${task.testCase.id}.png`,
            },
            companyId: "eval-company",
            reimbursementId: callId,
          });
        } else {
          output = await service.recommendReceipt({
            receiptExtraction: task.testCase.expected.extraction,
            budgetContext: task.testCase
              .budgetContext satisfies ReceiptBudgetContext,
            companyId: "eval-company",
            reimbursementId: callId,
          });
        }
      } catch (error) {
        errorMessage = redactSecrets(
          error instanceof Error
            ? `${error.name}: ${error.message}`
            : String(error),
        );
      }

      const metric = metricsByCallId.get(callId);
      if (!metric) {
        errorMessage ??= "LlmService returned without recording call metrics.";
      }
      const costUsd = metric ? costFor(metric) : null;
      if (costUsd !== null) {
        spentUsd += costUsd;
        if (spentUsd >= maxCostUsd) {
          spendLimitReached = true;
        }
      }

      results.push({
        caseId: task.testCase.id,
        repetition: task.repetition,
        kind: task.kind,
        ...(output === undefined ? {} : { output }),
        ...(errorMessage === undefined ? {} : { error: errorMessage }),
        ...(metric === undefined ? {} : { metric }),
        costUsd,
      });
      console.log(
        `${task.testCase.id} run ${task.repetition} ${task.kind}: ${errorMessage ? `ERROR ${errorMessage}` : "done"}`,
      );
    }
  }

  try {
    await Promise.all(
      Array.from({ length: configuredParallelCalls }, () => worker()),
    );
  } finally {
    await module.close();
  }

  const report = buildReport({
    cases,
    results,
    estimatedCostUsd,
    maxCostUsd,
    parallelCalls: configuredParallelCalls,
    spendLimitReached,
  });
  await mkdir(resultsDir, { recursive: true });
  const timestamp = new Date().toISOString().replaceAll(":", "-");
  const resultPath = resolve(
    resultsDir,
    `${timestamp}-${RECEIPT_EXTRACTION_MODEL_ID}.json`,
  );
  await writeFile(resultPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(`Evaluation report saved to ${resultPath}`);
  console.log(
    `Extraction accuracy: ${report.metrics.extraction.accuracy.toFixed(1)}%; ` +
      `recommendation accuracy: ${report.metrics.recommendation.accuracy.toFixed(1)}%; ` +
      `measured cost: $${report.metrics.cost.measuredUsd.toFixed(4)}.`,
  );
  if (report.errors.length > 0 || spendLimitReached) {
    process.exitCode = 1;
  }
}

function buildReport({
  cases,
  results,
  estimatedCostUsd,
  maxCostUsd: maximumCostUsd,
  parallelCalls,
  spendLimitReached,
}: {
  cases: GroundTruthCase[];
  results: TaskResult[];
  estimatedCostUsd: number;
  maxCostUsd: number;
  parallelCalls: number;
  spendLimitReached: boolean;
}) {
  const extractionFields = new Map<
    FieldName,
    { correct: number; wrong: number; invented: number }
  >(
    (
      [
        "type",
        "total",
        "issuedAt",
        "issuerCnpj",
        "recipientTaxId",
        "itemCount",
      ] as const
    ).map((field) => [field, { correct: 0, wrong: 0, invented: 0 }]),
  );
  const matrix = {
    APPROVE: { APPROVE: 0, REVIEW: 0, REJECT: 0 },
    REVIEW: { APPROVE: 0, REVIEW: 0, REJECT: 0 },
    REJECT: { APPROVE: 0, REVIEW: 0, REJECT: 0 },
  };
  let extractionSamples = 0;
  let extractionCorrectFields = 0;
  let extractionFieldCount = 0;
  let recommendationSamples = 0;
  let recommendationCorrect = 0;
  let falseApprovals = 0;
  let categoryCorrect = 0;
  let totalDurationMs = 0;
  let timedReceiptSamples = 0;
  let unknownCostCalls = 0;

  const resultsByCase = new Map<string, TaskResult[]>();
  for (const result of results) {
    const existing = resultsByCase.get(result.caseId) ?? [];
    existing.push(result);
    resultsByCase.set(result.caseId, existing);
    if (result.costUsd === null && result.metric) {
      unknownCostCalls += 1;
    }
  }

  const byCase = cases.map((testCase) => {
    const caseResults = resultsByCase.get(testCase.id) ?? [];
    const repetitions = Array.from({ length: REPETITIONS }, (_, index) => {
      const repetition = index + 1;
      const extraction = caseResults.find(
        (result) =>
          result.repetition === repetition && result.kind === "extraction",
      );
      const recommendation = caseResults.find(
        (result) =>
          result.repetition === repetition && result.kind === "recommendation",
      );
      let fieldComparisons: FieldComparison[] = [];
      let extractionCorrectCount: number | null = null;
      if (extraction?.output && "totals" in extraction.output) {
        fieldComparisons = compareExtraction(
          testCase.expected.extraction,
          extraction.output,
        );
        extractionSamples += 1;
        extractionCorrectCount = fieldComparisons.filter(
          (field) => field.status === "correct",
        ).length;
        for (const comparison of fieldComparisons) {
          const counts = extractionFields.get(comparison.field);
          if (!counts) {
            continue;
          }
          counts[comparison.status] += 1;
          extractionFieldCount += 1;
          if (comparison.status === "correct") {
            extractionCorrectFields += 1;
          }
        }
      }

      let recommendationCorrectForTrial: boolean | null = null;
      let recommendationResult: {
        expected: string;
        actual: string | null;
        expectedCategory: string;
        actualCategory: string | null;
      } | null = null;
      if (recommendation?.output && "recommendation" in recommendation.output) {
        const expectedDecision =
          testCase.expected.recommendation.recommendation;
        const actualDecision = recommendation.output.recommendation;
        const expectedCategory = testCase.expected.recommendation.category;
        const actualCategory = recommendation.output.category;
        matrix[expectedDecision][actualDecision] += 1;
        recommendationSamples += 1;
        recommendationCorrectForTrial = expectedDecision === actualDecision;
        if (recommendationCorrectForTrial) {
          recommendationCorrect += 1;
        }
        if (expectedDecision !== "APPROVE" && actualDecision === "APPROVE") {
          falseApprovals += 1;
        }
        if (expectedCategory === actualCategory) {
          categoryCorrect += 1;
        }
        recommendationResult = {
          expected: expectedDecision,
          actual: actualDecision,
          expectedCategory,
          actualCategory,
        };
      }

      if (extraction?.metric && recommendation?.metric) {
        totalDurationMs +=
          extraction.metric.durationMs + recommendation.metric.durationMs;
        timedReceiptSamples += 1;
      }

      return {
        repetition,
        extraction: {
          correctFields: extractionCorrectCount,
          comparedFields: fieldComparisons.length,
          fields: fieldComparisons,
          error: extraction?.error ?? null,
          durationMs: extraction?.metric?.durationMs ?? null,
          inputTokens: extraction?.metric?.inputTokens ?? null,
          outputTokens: extraction?.metric?.outputTokens ?? null,
          costUsd: extraction?.costUsd ?? null,
        },
        recommendation: {
          result: recommendationResult,
          correct: recommendationCorrectForTrial,
          error: recommendation?.error ?? null,
          durationMs: recommendation?.metric?.durationMs ?? null,
          inputTokens: recommendation?.metric?.inputTokens ?? null,
          outputTokens: recommendation?.metric?.outputTokens ?? null,
          costUsd: recommendation?.costUsd ?? null,
        },
      };
    });
    return { id: testCase.id, repetitions };
  });

  const errors = results
    .filter((result) => result.error)
    .map((result) => ({
      caseId: result.caseId,
      repetition: result.repetition,
      kind: result.kind,
      error: result.error,
    }));
  const measuredCallCosts = results.flatMap((result) =>
    result.costUsd === null ? [] : [result.costUsd],
  );
  const totalCallDurationMs = results.reduce(
    (total, result) => total + (result.metric?.durationMs ?? 0),
    0,
  );
  const callsWithDuration = results.filter(
    (result) => result.metric !== undefined,
  ).length;

  return {
    version: EVAL_RUNNER_VERSION,
    createdAt: new Date().toISOString(),
    model: RECEIPT_EXTRACTION_MODEL_ID,
    promptVersions: {
      extraction: RECEIPT_EXTRACTION_PROMPT_VERSION,
      recommendation: RECEIPT_RECOMMENDATION_PROMPT_VERSION,
    },
    setup: {
      repetitions: REPETITIONS,
      parallelCalls,
      expectedCalls: cases.length * REPETITIONS * 2,
      completedCalls: results.length,
      spendLimitReached,
    },
    costEstimate: {
      currency: "USD",
      inputPriceUsdPerMillionTokens: inputPricePerMillion,
      outputPriceUsdPerMillionTokens: outputPricePerMillion,
      tokenAssumptionsPerCall: DEFAULT_TOKEN_ESTIMATES,
      estimatedUsd: estimatedCostUsd,
      maxUsd: maximumCostUsd,
    },
    metrics: {
      extraction: {
        accuracy:
          extractionFieldCount === 0
            ? 0
            : (extractionCorrectFields / extractionFieldCount) * 100,
        successfulSamples: extractionSamples,
        fields: Object.fromEntries(
          [...extractionFields].map(([field, counts]) => [
            field,
            {
              ...counts,
              compared: counts.correct + counts.wrong + counts.invented,
              accuracy:
                counts.correct + counts.wrong + counts.invented === 0
                  ? 0
                  : (counts.correct /
                      (counts.correct + counts.wrong + counts.invented)) *
                    100,
            },
          ]),
        ),
      },
      recommendation: {
        accuracy:
          recommendationSamples === 0
            ? 0
            : (recommendationCorrect / recommendationSamples) * 100,
        correct: recommendationCorrect,
        compared: recommendationSamples,
        expectedAgainstObtained: matrix,
        falseApprovals,
        categoryAccuracy:
          recommendationSamples === 0
            ? 0
            : (categoryCorrect / recommendationSamples) * 100,
      },
      cost: {
        measuredUsd: measuredCallCosts.reduce((total, cost) => total + cost, 0),
        unknownUsageCalls: unknownCostCalls,
        averageCallDurationMs:
          callsWithDuration === 0 ? 0 : totalCallDurationMs / callsWithDuration,
        averageReceiptDurationMs:
          timedReceiptSamples === 0 ? 0 : totalDurationMs / timedReceiptSamples,
      },
    },
    byCase,
    errors,
  };
}

main().catch((error: unknown) => {
  const message =
    error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  console.error(redactSecrets(message));
  process.exitCode = 1;
});
