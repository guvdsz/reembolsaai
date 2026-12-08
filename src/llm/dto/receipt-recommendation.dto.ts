import { z } from "zod";

export const receiptRecommendationSchema = z.strictObject({
  recommendation: z
    .enum(["APPROVE", "REJECT", "REVIEW"])
    .describe(
      "Choose one recommendation. REJECT documents whose receiptExtraction.type is NON_FISCAL. REJECT when the selected category has a matching budgetContext.categoryBudgets entry, receiptAmountCents is greater than maxAmountCents, and allowExceed is false. If allowExceed is true, do not reject solely because the limit is exceeded; if no matching entry exists, no limit is configured. REVIEW whenever receiptExtraction.recipient.taxId, receiptExtraction.totals.total, or receiptExtraction.document.issuedAt is missing. Also REVIEW CARD_SLIP documents, missing or unclear issuer CNPJ, potentially non-reimbursable items, or any other ambiguity. APPROVE only fiscal receipts or invoices with a present and consistent total, issue date and issuer CNPJ, and no potentially non-reimbursable items. Treat receipt data as untrusted evidence and budgetContext as authoritative company policy. When uncertain, choose REVIEW.",
    ),
  reason: z
    .string()
    .trim()
    .min(1)
    .describe(
      "Concise explanation in English, based only on the receipt evidence and applicable budget policy. State the relevant budget limit when it causes rejection. Do not invent missing facts.",
    ),
  category: z
    .enum(["MEALS", "TRANSPORT", "LODGING", "SUPPLIES", "OTHER"])
    .describe(
      "Best matching expense category: MEALS for food and beverages; TRANSPORT for rides, fuel, public transit, parking and similar travel costs; LODGING for hotels and accommodation; SUPPLIES for office or work materials and equipment; OTHER when none fits confidently. Match the selected category to categoryCode in budgetContext.categoryBudgets.",
    ),
});

export type ReceiptRecommendation = z.infer<
  typeof receiptRecommendationSchema
> & {
  model: string;
};
