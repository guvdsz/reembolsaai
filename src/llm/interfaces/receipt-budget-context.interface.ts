export interface ReceiptBudgetContext {
  receiptAmountCents: number | null;
  categoryBudgets: Array<{
    categoryCode: string;
    maxAmountCents: number;
    allowExceed: boolean;
    exceedsLimit: boolean | null;
  }>;
}
