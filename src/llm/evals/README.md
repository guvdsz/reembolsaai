# Receipt LLM evaluations

Run the paid evaluations manually with `npm run evals`. They are intentionally
separate from Vitest and CI. The runner uses `LlmService` in a Nest testing
module, the configured OpenAI model, and a no-op Prisma provider; it does not
write `LlmCall` records to a database.

The ground truth specifies a recommendation and budget context for every
receipt. Each run performs two independent measurements three times:

- Extraction sends the PNG to the real extraction prompt and schema.
- Recommendation sends the ground-truth extraction and budget context to the
  real recommendation prompt and server-side decision rules.

Configure these environment variables in `.env` or the shell before running:

| Variable | Default | Purpose |
| --- | --- | --- |
| `OPENAI_API_KEY` | Required | Provider authentication |
| `LLM_TIMEOUT_MS` | `30000` | Timeout used by `LlmService` |
| `EVAL_INPUT_PRICE_USD_PER_MILLION_TOKENS` | Required | Current model input price |
| `EVAL_OUTPUT_PRICE_USD_PER_MILLION_TOKENS` | Required | Current model output price |
| `EVAL_MAX_COST_USD` | `5` | Maximum estimated and measured spend |
| `EVAL_PARALLEL_CALLS` | `3` | Concurrent model calls (maximum `4`) |

Before any calls, the runner estimates the full run using conservative
per-call token assumptions in `run.ts` and exits if that estimate exceeds the
configured cap. It stops scheduling additional calls if measured spend reaches
the cap. A few already in-flight calls can still complete. Actual reported
token usage is used to calculate costs.

Reports are written to the ignored `eval-results/` directory, with timestamp,
model, runner version, and both prompt versions. The report includes per-field
extraction matches and hallucinations, recommendation accuracy and confusion
matrix (including false approvals), token use, latency, and cost.
