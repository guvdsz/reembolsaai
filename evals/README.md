# Receipt LLM evaluations

Run the paid evaluations manually with `npm run evals`. They are intentionally
separate from Vitest and CI. The standalone runner calls the AI SDK directly
with the configured OpenAI model; it does not start the Nest application or
write `LlmCall` records to a database.

The ground truth specifies a recommendation and budget context for every
receipt. Each run performs two independent measurements three times:

- Extraction sends the PNG to the real extraction prompt and schema.
- Recommendation sends the ground-truth extraction and budget context to the
  real recommendation prompt and server-side decision rules.

Configure these environment variables in `.env` or the shell before running:

| Variable                                   | Default  | Purpose                              |
| ------------------------------------------ | -------- | ------------------------------------ |
| `OPENAI_API_KEY`                           | Required | Provider authentication              |
| `LLM_TIMEOUT_MS`                           | `30000`  | Timeout for each AI SDK call         |
| `EVAL_INPUT_PRICE_USD_PER_MILLION_TOKENS`  | Required | Current model input price            |
| `EVAL_OUTPUT_PRICE_USD_PER_MILLION_TOKENS` | Required | Current model output price           |
| `EVAL_MAX_COST_USD`                        | `5`      | Maximum estimated and measured spend |
| `EVAL_PARALLEL_CALLS`                      | `3`      | Concurrent model calls (maximum `4`) |

Before any calls, the runner estimates the full run using conservative
per-call token assumptions in `run.ts` and exits if that estimate exceeds the
configured cap. It stops scheduling additional calls if measured spend reaches
the cap. A few already in-flight calls can still complete. Actual reported
token usage is used to calculate costs.

Reports are written to the ignored `eval-results/` directory. Each evaluation
contains the expected and actual output, any error, and its measured cost.
The summary shows generated extraction count, recommendation accuracy, failed
calls, and total cost. Extraction results are saved for direct comparison; the
runner does not assign a field-by-field extraction score.
