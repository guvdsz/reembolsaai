import type { ReceiptFile } from "./receipt-file.interface.js";

export interface ExtractReceiptInput {
  file: ReceiptFile;
  companyId?: string;
  reimbursementId?: string;
}
