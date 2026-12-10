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

  const missingApprovalFields: string[] = [];
  const issuerCnpj = receiptExtraction.issuer.cnpj;
  if (!issuerCnpj?.trim()) {
    missingApprovalFields.push("issuer CNPJ");
  } else if (!isValidCnpj(issuerCnpj)) {
    missingApprovalFields.push("issuer CNPJ has invalid check digits");
  }

  const fiscalDocumentRequiresAccessKey = [
    "NF-e",
    "NFC-e",
    "CF-e SAT",
  ].includes(receiptExtraction.type);
  const accessKey = receiptExtraction.document.accessKey;
  if (fiscalDocumentRequiresAccessKey && !accessKey) {
    missingApprovalFields.push("fiscal access key is missing");
  } else if (accessKey && !isValidFiscalAccessKey(accessKey, issuerCnpj)) {
    missingApprovalFields.push(
      "fiscal access key is invalid or does not match the issuer CNPJ",
    );
  }
  if (receiptExtraction.totals.total === null) {
    missingApprovalFields.push("total amount");
  }
  if (!receiptExtraction.document.issuedAt?.trim()) {
    missingApprovalFields.push("issue date");
  }

  const mustReview =
    missingApprovalFields.length > 0 &&
    recommendation.recommendation === "APPROVE";
  const serverReason =
    exceededBudget && receiptAmountCents !== null
      ? `Automatic rejection: the ${exceededBudget.categoryCode} receipt amount (${formatReais(receiptAmountCents)}) exceeds the configured limit (${formatReais(exceededBudget.maxAmountCents)}), and exceeding it is not allowed.`
      : mustReview
        ? `Automatic review: approval is blocked because the receipt is missing ${missingApprovalFields.join(", ")}.`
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
