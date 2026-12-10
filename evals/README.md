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

The shared server-side rules downgrade an approval to review when required
fields are missing, the issuer CNPJ check digits are invalid, or a required
NF-e/NFC-e/CF-e SAT access key is missing, invalid, or inconsistent with the
issuer CNPJ.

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
contains expected and actual outputs, field comparisons for extraction, the
recommendation decision, any error, and measured cost. The summary includes
per-field accuracy, invented extraction values, recommendation accuracy and
confusion matrix, false approvals, and total cost.
