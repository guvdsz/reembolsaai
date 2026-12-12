import type { ReceiptExtraction } from "./dto/receipt-extraction.dto.js";
import { type ReceiptRecommendation } from "./dto/receipt-recommendation.dto.js";
import type { ReceiptBudgetContext } from "./interfaces/receipt-budget-context.interface.js";
import {
  isValidCnpj,
  isValidFiscalAccessKey,
} from "./receipt-document-validation.js";

export function applyReceiptRecommendationRules(
  recommendation: ReceiptRecommendation,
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
    approvalBlockers.push("CNPJ do emissor não informado");
  } else if (!isValidCnpj(issuerCnpj)) {
    approvalBlockers.push(
      "CNPJ do emissor tem dígitos verificadores inválidos",
    );
  }

  const fiscalDocumentRequiresAccessKey = [
    "NF-e",
    "NFC-e",
    "CF-e SAT",
  ].includes(receiptExtraction.type);
  const accessKey = receiptExtraction.document.accessKey;
  if (fiscalDocumentRequiresAccessKey && !accessKey) {
    approvalBlockers.push("chave de acesso fiscal não informada");
  } else if (accessKey && !isValidFiscalAccessKey(accessKey, issuerCnpj)) {
    approvalBlockers.push(
      "chave de acesso fiscal inválida ou incompatível com o CNPJ do emissor",
    );
  }

  if (receiptExtraction.totals.total === null) {
    approvalBlockers.push("valor total não informado");
  }
  if (!receiptExtraction.document.issuedAt?.trim()) {
    approvalBlockers.push("data de emissão não informada");
  }

  const mustReview =
    approvalBlockers.length > 0 && recommendation.recommendation === "APROVAR";
  const serverReason =
    exceededBudget && receiptAmountCents !== null
      ? `Reprovação automática: o valor do comprovante da categoria ${exceededBudget.categoryCode} (${formatReais(receiptAmountCents)}) excede o limite configurado (${formatReais(exceededBudget.maxAmountCents)}), e não é permitido ultrapassá-lo.`
      : mustReview
        ? `Revisão automática: a aprovação está bloqueada porque há informações obrigatórias do comprovante ausentes ou inválidas: ${approvalBlockers.join(", ")}.`
        : null;

  return {
    ...recommendation,
    recommendation:
      exceededBudget !== undefined
        ? "REJEITAR"
        : mustReview
          ? "REVISAR"
          : recommendation.recommendation,
    reason: serverReason
      ? `${serverReason} Avaliação do modelo: ${recommendation.reason}`
      : recommendation.reason,
  };
}

function formatReais(amountCents: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(amountCents / 100);
}
