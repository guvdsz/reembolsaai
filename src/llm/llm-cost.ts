// GPT-6 Luna standard long-context rates: $0.20/M input and $0.75/M output.
const INPUT_COST_CENTS_PER_MILLION_TOKENS = 20;
const OUTPUT_COST_CENTS_PER_MILLION_TOKENS = 75;

export function calculateLlmCallCostCents(
  inputTokens: number | null | undefined,
  outputTokens: number | null | undefined,
): number {
  if (inputTokens == null || outputTokens == null) {
    return 1;
  }

  return Math.ceil(
    (inputTokens * INPUT_COST_CENTS_PER_MILLION_TOKENS +
      outputTokens * OUTPUT_COST_CENTS_PER_MILLION_TOKENS) /
      1_000_000,
  );
}
