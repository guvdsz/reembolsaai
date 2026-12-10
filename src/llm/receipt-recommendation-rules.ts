import type { ReceiptExtraction } from "./dto/receipt-extraction.dto.js";
import { type ReceiptRecommendation } from "./dto/receipt-recommendation.dto.js";
import type { ReceiptBudgetContext } from "./interfaces/receipt-budget-context.interface.js";
import { RECEIPT_EXTRACTION_MODEL_ID } from "./llm.constants.js";
import {
  isValidCnpj,
  isValidFiscalAccessKey,
} from "./receipt-document-validation.js";

export function applyReceiptRecommendationRules(
  recommendation: Omit<ReceiptRecommendation, "model">,
  receiptExtraction: ReceiptExtraction,
  budgetContext: ReceiptBudgetContext,
): ReceiptRecommendation {
  const receiptAmountCents = budgetContext.receiptAmountCents;
  const exceededBudget =
    receiptAmountCents === null
      ? undefined
      : budgetContext.categoryBudgets.find(
          (budget) =>
            budget.categoryCode === recommendation.category &&
            receiptAmountCents > budget.maxAmountCents &&
            !budget.allowExceed,
        );

  const approvalBlockers: string[] = [];
  const issuerCnpj = receiptExtraction.issuer.cnpj;
  if (!issuerCnpj?.trim()) {
    approvalBlockers.push("issuer CNPJ is missing");
  } else if (!isValidCnpj(issuerCnpj)) {
    approvalBlockers.push("issuer CNPJ has invalid check digits");
  }

  const fiscalDocumentRequiresAccessKey = [
    "NF-e",
    "NFC-e",
    "CF-e SAT",
  ].includes(receiptExtraction.type);
  const accessKey = receiptExtraction.document.accessKey;
  if (fiscalDocumentRequiresAccessKey && !accessKey) {
    approvalBlockers.push("fiscal access key is missing");
  } else if (accessKey && !isValidFiscalAccessKey(accessKey, issuerCnpj)) {
    approvalBlockers.push(
      "fiscal access key is invalid or does not match the issuer CNPJ",
    );
  }

  if (receiptExtraction.totals.total === null) {
    approvalBlockers.push("total amount is missing");
  }
  if (!receiptExtraction.document.issuedAt?.trim()) {
    approvalBlockers.push("issue date is missing");
  }

  const mustReview =
    approvalBlockers.length > 0 && recommendation.recommendation === "APPROVE";
  const serverReason =
    exceededBudget && receiptAmountCents !== null
      ? `Automatic rejection: the ${exceededBudget.categoryCode} receipt amount (${formatReais(receiptAmountCents)}) exceeds the configured limit (${formatReais(exceededBudget.maxAmountCents)}), and exceeding it is not allowed.`
      : mustReview
        ? `Automatic review: approval is blocked because required receipt information is missing or invalid: ${approvalBlockers.join(", ")}.`
        : null;

  return {
    ...recommendation,
    recommendation:
      exceededBudget !== undefined
        ? "REJECT"
        : mustReview
          ? "REVIEW"
          : recommendation.recommendation,
    reason: serverReason
      ? `${serverReason} Model assessment: ${recommendation.reason}`
      : recommendation.reason,
    model: RECEIPT_EXTRACTION_MODEL_ID,
  };
}

function formatReais(amountCents: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(amountCents / 100);
}
