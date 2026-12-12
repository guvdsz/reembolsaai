import type { LlmCallType } from "../../prisma/generated/enums.js";

export interface RecordLlmCallInput {
  companyId: string;
  reimbursementId: string;
  type: LlmCallType;
  durationMs: number;
  success: boolean;
  inputTokens?: number | null;
  outputTokens?: number | null;
}
