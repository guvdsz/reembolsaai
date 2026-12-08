import type { ReceiptFile } from "./receipt-file.interface.js";

export interface ExtractReceiptInput {
  file: ReceiptFile;
  /**
   * Reimbursement the call belongs to. The call is stored as an `LlmCall` only
   * when both ids are given, because that row references both records.
   */
  companyId?: string;
  reimbursementId?: string;
}
