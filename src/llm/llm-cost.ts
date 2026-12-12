export function calculateLlmCallCostCents(
  inputTokens: number | null | undefined,
  outputTokens: number | null | undefined,
  inputPriceUsdPerMillionTokens: number,
  outputPriceUsdPerMillionTokens: number,
): number {
  if (inputTokens == null || outputTokens == null) {
    return 1;
  }

  return Math.ceil(
    (inputTokens * inputPriceUsdPerMillionTokens * 100 +
      outputTokens * outputPriceUsdPerMillionTokens * 100) /
      1_000_000,
  );
}
