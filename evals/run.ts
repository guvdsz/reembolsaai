import "dotenv/config";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { RECEIPT_EXTRACTION_MODEL_ID } from "../src/llm/llm.constants.js";
import { RECEIPT_EXTRACTION_PROMPT_VERSION } from "../src/llm/prompts/receipt-extraction.prompt.js";
import { RECEIPT_RECOMMENDATION_PROMPT_VERSION } from "../src/llm/prompts/receipt-recommendation.prompt.js";
import { extractReceipt, recommendReceipt } from "./ai.js";
import { groundTruthSchema, type GroundTruthCase } from "./schemas.js";
import type { CallKind, CallMetric, EvalTask, TaskResult } from "./types.js";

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
  const estimateFor = (kind: CallKind) => {
    const tokens = tokenEstimate[kind];
    return (
      (tokens.input * inputPrice + tokens.output * outputPrice) / 1_000_000
    );
  };

  return (
    callsPerKind * (estimateFor("extraction") + estimateFor("recommendation"))
  );
}

function buildReport({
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
  let generatedExtractions = 0;
  let comparedRecommendations = 0;
  let correctRecommendations = 0;

  const evaluations = results.map((result) => {
    const testCase = casesById.get(result.caseId);
    if (!testCase) {
      throw new Error(`Unknown evaluation case: ${result.caseId}`);
    }

    if (result.kind === "extraction" && result.output) {
      generatedExtractions += 1;
    }

    if (
      result.kind === "recommendation" &&
      result.output &&
      "recommendation" in result.output
    ) {
      comparedRecommendations += 1;
      if (
        result.output.recommendation ===
        testCase.expected.recommendation.recommendation
      ) {
        correctRecommendations += 1;
      }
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
      error: result.error ?? null,
      costUsd: result.costUsd,
    };
  });

  const errors = results.filter((result) => result.error).length;
  const measuredCostUsd = results.reduce(
    (total, result) => total + (result.costUsd ?? 0),
    0,
  );

  return {
    createdAt: new Date().toISOString(),
    model: RECEIPT_EXTRACTION_MODEL_ID,
    promptVersions: {
      extraction: RECEIPT_EXTRACTION_PROMPT_VERSION,
      recommendation: RECEIPT_RECOMMENDATION_PROMPT_VERSION,
    },
    summary: {
      calls: {
        expected: cases.length * repetitions * 2,
        completed: results.length,
        errors,
      },
      extraction: {
        generated: generatedExtractions,
        attempted: cases.length * repetitions,
      },
      recommendation: {
        correct: correctRecommendations,
        compared: comparedRecommendations,
        accuracyPercent:
          comparedRecommendations === 0
            ? null
            : (correctRecommendations / comparedRecommendations) * 100,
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
  if (!process.env.OPENAI_API_KEY?.trim()) {
    throw new Error("OPENAI_API_KEY is required to run the LLM evaluations.");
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
      tasks.push(
        { testCase, repetition, kind: "extraction" },
        { testCase, repetition, kind: "recommendation" },
      );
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

      let output: TaskResult["output"];
      let metric: CallMetric | undefined;
      let error: string | undefined;

      try {
        if (task.kind === "extraction") {
          const data = await readFile(
            resolve(examplesDir, `${task.testCase.id}.png`),
          );
          const result = await extractReceipt(
            { data, filename: `${task.testCase.id}.png` },
            timeoutMs,
          );
          output = result.output;
          metric = result.metric;
          error = result.error;
        } else {
          const result = await recommendReceipt(
            task.testCase.expected.extraction,
            task.testCase.budgetContext,
            timeoutMs,
          );
          output = result.output;
          metric = result.metric;
          error = result.error;
        }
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

      const costUsd = metric ? costFor(metric, inputPrice, outputPrice) : null;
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
        ...(error === undefined ? {} : { error }),
        ...(metric === undefined ? {} : { metric }),
        costUsd,
      });
      console.log(
        `${task.testCase.id} run ${task.repetition} ${task.kind}: ${error ? `ERROR ${error}` : "done"}`,
      );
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
  const resultPath = resolve(
    resultsDir,
    `${timestamp}-${RECEIPT_EXTRACTION_MODEL_ID}.json`,
  );
  await writeFile(resultPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

  const accuracy = report.summary.recommendation.accuracyPercent;
  console.log(`Evaluation report saved to ${resultPath}`);
  console.log(
    `Recommendation accuracy: ${accuracy === null ? "n/a" : `${accuracy.toFixed(1)}%`}; ` +
      `measured cost: $${report.summary.cost.measuredUsd.toFixed(4)}.`,
  );
  if (report.summary.calls.errors > 0 || spendLimitReached) {
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  const message =
    error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  console.error(redactSecrets(message));
  process.exitCode = 1;
});
