# Receipt LLM evaluations

Run the paid evaluations manually with `npm run evals`. They are intentionally
separate from Vitest and CI. The standalone runner calls the AI SDK directly
with the configured OpenAI model; it does not start the Nest application or
write `LlmCall` records to a database.

The ground truth specifies a recommendation and budget context for every
receipt. Each run performs three measurements three times:

- Extraction sends the PNG to the real extraction prompt and schema.
- Recommendation sends the ground-truth extraction and budget context to the
  real recommendation prompt and server-side decision rules. This isolates
  recommendation quality from extraction errors.
- End-to-end recommendation sends the extraction model's output and the same
  budget context through that recommendation flow. This captures the combined
  effect of extraction and recommendation on the final decision.

The original 15 cases remain a regression set for the deterministic check-digit
rules. The evaluation showed six false approvals because the model did not
validate check digits; moving that validation into code reduced false approvals
to zero on that set. This is a regression result, not evidence of performance on
unseen receipts. The corpus currently has 15 receipts; add 15 independently
sourced, authorized cases before reporting performance on unseen data. Image
variants of existing receipts should not be counted as independent cases.

Known validation limitations:

- `isValidCnpj` currently accepts numeric CNPJs only. Receita Federal says the
  first alphanumeric CNPJ was implemented on 31 July 2026; new registrations
  with alphanumeric CNPJs can therefore be sent to review until this validator
  is updated. See [Receita Federal's CNPJ Alfanumérico timeline](https://www.gov.br/receitafederal/pt-br/acesso-a-informacao/acoes-e-programas/programas-e-atividades/cnpj-alfanumerico).
- If an NFS-e extraction includes an access key, the current rule treats it as
  an NF-e/NFC-e/CF-e SAT 44-digit key. National NFS-e identifiers use a
  different format, so such receipts can be sent to review. The current eval
  has no case covering this.

The shared server-side rules downgrade an approval to review when required
fields are missing, the issuer CNPJ check digits are invalid, or a required
NF-e/NFC-e/CF-e SAT access key is missing, invalid, or inconsistent with the
issuer CNPJ.

Configure these environment variables in `.env` or the shell before running:

| Variable                                   | Default  | Purpose                                       |
| ------------------------------------------ | -------- | --------------------------------------------- |
| `AI_GATEWAY_API_KEY`                       | Required | Vercel AI Gateway authentication              |
| `AI_MODEL`                                 | Required | Gateway model ID, e.g. `openai/gpt-6-luna`    |
| `LLM_TIMEOUT_MS`                           | `30000`  | Timeout for each AI SDK call                  |
| `EVAL_INPUT_PRICE_USD_PER_MILLION_TOKENS`  | Required | Current model input price                     |
| `EVAL_OUTPUT_PRICE_USD_PER_MILLION_TOKENS` | Required | Current model output price                    |
| `EVAL_MAX_COST_USD`                        | `5`      | Maximum estimated and measured spend          |
| `EVAL_PARALLEL_CALLS`                      | `3`      | Concurrent model calls (maximum `4`)          |

The input and output prices are also used by the API to account for each
company's monthly AI budget. Keep them aligned with the model and provider
pricing configured for the API.

Before any calls, the runner estimates the full run using conservative
per-call token assumptions in `run.ts` and exits if that estimate exceeds the
configured cap. It stops scheduling additional calls if measured spend reaches
the cap. A few already in-flight calls can still complete. Actual reported
token usage is used to calculate costs.

Reports are written to the ignored `eval-results/` directory. Each evaluation
contains expected and actual outputs, field comparisons for extraction, both
recommendation decisions, any error, and measured cost. The summary includes
per-field accuracy, invented extraction values, separate recommendation and
end-to-end accuracy/confusion matrices/false approvals, calls not run, and
total cost. The cost estimate includes all three model calls per sample.
