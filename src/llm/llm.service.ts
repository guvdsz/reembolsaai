import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  generateText,
  NoObjectGeneratedError,
  Output,
  type LanguageModel,
  type LanguageModelUsage,
} from "ai";
import { Problem } from "../common/filters/problem.filter.js";
import { LlmCallType } from "../prisma/generated/enums.js";
import { PrismaService } from "../prisma/prisma.service.js";
import {
  receiptRecommendationSchema,
  type ReceiptRecommendation,
} from "./dto/receipt-recommendation.dto.js";
import {
  receiptExtractionSchema,
  type ReceiptExtraction,
} from "./dto/receipt-extraction.dto.js";
import type { ExtractReceiptInput } from "./interfaces/extract-receipt-input.interface.js";
import type { ReceiptBudgetContext } from "./interfaces/receipt-budget-context.interface.js";
import type { RecordLlmCallInput } from "./interfaces/record-llm-call-input.interface.js";
import {
  RECEIPT_EXTRACTION_MODEL,
  RECEIPT_EXTRACTION_MODEL_ID,
} from "./llm.constants.js";
import { RECEIPT_EXTRACTION_PROMPT } from "./prompts/receipt-extraction.prompt.js";
import { RECEIPT_RECOMMENDATION_PROMPT } from "./prompts/receipt-recommendation.prompt.js";

@Injectable()
export class LlmService {
  private readonly logger = new Logger(LlmService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(RECEIPT_EXTRACTION_MODEL)
    private readonly extractionModel: LanguageModel,
  ) {}

  /**
   * Reads a receipt file and returns the data printed on it.
   *
   * When the reimbursement is given, every attempt is stored as an `LlmCall`,
   * successful or not. A failure of the model call is thrown to the caller
   * as an `ai-failure` problem (502) after it is recorded.
   */
  async extractReceipt({
    file,
    companyId,
    reimbursementId,
  }: ExtractReceiptInput): Promise<ReceiptExtraction> {
    const startedAt = performance.now();
    let usage: LanguageModelUsage | undefined;
    let success = false;

    try {
      const result = await generateText({
        model: this.extractionModel,
        output: Output.object({ schema: receiptExtractionSchema }),
        allowSystemInMessages: true,
        messages: [
          { role: "system", content: RECEIPT_EXTRACTION_PROMPT },
          {
            role: "user",
            content: [
              {
                type: "file",
                data: file.data,
                mediaType: file.mediaType,
                filename: file.filename,
              },
            ],
          },
        ],
      });
      usage = result.usage;
      const output = result.output;
      success = true;
      return output;
    } catch (error) {
      if (NoObjectGeneratedError.isInstance(error)) {
        usage ??= error.usage;
      }
      this.logger.error("Receipt extraction failed", error);
      throw new Problem(
        "ai-failure",
        "The AI could not process the expense.",
        reimbursementId ? { expense_id: reimbursementId } : {},
      );
    } finally {
      if (companyId && reimbursementId) {
        await this.recordLlmCall({
          companyId,
          reimbursementId,
          type: LlmCallType.EXTRACTION,
          durationMs: Math.round(performance.now() - startedAt),
          success,
          inputTokens: usage?.inputTokens,
          outputTokens: usage?.outputTokens,
        });
      }
    }
  }

  async recommendReceipt({
    receiptExtraction,
    budgetContext,
    companyId,
    reimbursementId,
  }: {
    receiptExtraction: ReceiptExtraction;
    budgetContext: ReceiptBudgetContext;
    companyId: string;
    reimbursementId: string;
  }): Promise<ReceiptRecommendation> {
    const startedAt = performance.now();
    let usage: LanguageModelUsage | undefined;
    let success = false;
    const missingReviewFields: string[] = [];
    if (!receiptExtraction.recipient?.taxId?.trim()) {
      missingReviewFields.push("recipient CPF/CNPJ");
    }
    if (receiptExtraction.totals.total === null) {
      missingReviewFields.push("total amount");
    }
    if (!receiptExtraction.document.issuedAt?.trim()) {
      missingReviewFields.push("issue date");
    }

    try {
      const result = await generateText({
        model: this.extractionModel,
        output: Output.object({ schema: receiptRecommendationSchema }),
        allowSystemInMessages: true,
        messages: [
          { role: "system", content: RECEIPT_RECOMMENDATION_PROMPT },
          {
            role: "user",
            content: JSON.stringify({ receiptExtraction, budgetContext }),
          },
        ],
      });
      usage = result.usage;
      success = true;
      const exceededBudget = budgetContext.categoryBudgets.find(
        (budget) =>
          budget.categoryCode === result.output.category &&
          budgetContext.receiptAmountCents !== null &&
          budgetContext.receiptAmountCents > budget.maxAmountCents &&
          !budget.allowExceed,
      );
      const mustReview = missingReviewFields.length > 0;

      return {
        ...result.output,
        recommendation:
          exceededBudget !== undefined
            ? "REJECT"
            : mustReview
              ? "REVIEW"
              : result.output.recommendation,
        reason: exceededBudget
          ? `The ${exceededBudget.categoryCode} receipt exceeds the category limit of ${exceededBudget.maxAmountCents} cents, and exceeding it is not allowed.`
          : mustReview
            ? `Review required because the receipt is missing ${missingReviewFields.join(", ")}.`
            : result.output.reason,
        model: RECEIPT_EXTRACTION_MODEL_ID,
      };
    } catch (error) {
      if (NoObjectGeneratedError.isInstance(error)) {
        usage ??= error.usage;
      }
      this.logger.error("Receipt recommendation failed", error);
      throw new Problem(
        "ai-failure",
        "The AI could not recommend a decision for the expense.",
        { expense_id: reimbursementId },
      );
    } finally {
      await this.recordLlmCall({
        companyId,
        reimbursementId,
        type: LlmCallType.DECISION,
        durationMs: Math.round(performance.now() - startedAt),
        success,
        inputTokens: usage?.inputTokens,
        outputTokens: usage?.outputTokens,
      });
    }
  }

  /**
   * Stores the metrics of one model call. It never throws: losing a metrics
   * row must not fail the request that made the call.
   */
  async recordLlmCall(input: RecordLlmCallInput): Promise<void> {
    try {
      await this.prisma.llmCall.create({
        data: {
          companyId: input.companyId,
          reimbursementId: input.reimbursementId,
          type: input.type,
          durationMs: input.durationMs,
          success: input.success,
          inputTokens: input.inputTokens ?? null,
          outputTokens: input.outputTokens ?? null,
        },
      });
    } catch (error) {
      this.logger.error(
        `Could not record the ${input.type} call of reimbursement ${input.reimbursementId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
