import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NoObjectGeneratedError, type LanguageModelUsage } from "ai";
import { Problem } from "../common/filters/problem.filter.js";
import { LlmCallType } from "../prisma/generated/enums.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { type ReceiptRecommendation } from "./dto/receipt-recommendation.dto.js";
import { type ReceiptExtraction } from "./dto/receipt-extraction.dto.js";
import type { ExtractReceiptInput } from "./interfaces/extract-receipt-input.interface.js";
import type { ReceiptBudgetContext } from "./interfaces/receipt-budget-context.interface.js";
import type { RecordLlmCallInput } from "./interfaces/record-llm-call-input.interface.js";
import { calculateLlmCallCostCents } from "./llm-cost.js";
import { applyReceiptRecommendationRules } from "./receipt-recommendation-rules.js";
import {
  generateReceiptExtraction,
  generateReceiptRecommendation,
} from "./receipt-ai.js";

@Injectable()
export class LlmService {
  private readonly logger = new Logger(LlmService.name);
  private readonly timeoutMs: number;
  private readonly modelId: string;
  private readonly inputPriceUsdPerMillionTokens: number;
  private readonly outputPriceUsdPerMillionTokens: number;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    this.timeoutMs = config.getOrThrow<number>("LLM_TIMEOUT_MS");
    this.modelId = config.getOrThrow<string>("AI_MODEL");
    this.inputPriceUsdPerMillionTokens = config.getOrThrow<number>(
      "EVAL_INPUT_PRICE_USD_PER_MILLION_TOKENS",
    );
    this.outputPriceUsdPerMillionTokens = config.getOrThrow<number>(
      "EVAL_OUTPUT_PRICE_USD_PER_MILLION_TOKENS",
    );
  }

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
    await this.assertCompanyAiBudget(companyId);

    const startedAt = performance.now();
    let usage: LanguageModelUsage | undefined;
    let success = false;

    try {
      const result = await generateReceiptExtraction(
        file,
        this.timeoutMs,
        this.modelId,
      );
      usage = result.usage;
      const output = result.output;
      success = true;
      return output;
    } catch (error) {
      if (NoObjectGeneratedError.isInstance(error)) {
        usage ??= error.usage;
      }
      this.logger.error("Falha na extração do comprovante.", error);
      throw new Problem(
        "ai-failure",
        "A IA não conseguiu processar o comprovante de despesa.",
        { reimbursement_id: reimbursementId },
      );
    } finally {
      await this.recordLlmCall({
        companyId,
        reimbursementId,
        type: LlmCallType.EXTRACAO,
        durationMs: Math.round(performance.now() - startedAt),
        success,
        inputTokens: usage?.inputTokens,
        outputTokens: usage?.outputTokens,
      });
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
    await this.assertCompanyAiBudget(companyId);

    const startedAt = performance.now();
    let usage: LanguageModelUsage | undefined;
    let success = false;
    try {
      const result = await generateReceiptRecommendation(
        receiptExtraction,
        budgetContext,
        this.timeoutMs,
        this.modelId,
      );

      usage = result.usage;
      success = true;

      return applyReceiptRecommendationRules(
        result.output,
        receiptExtraction,
        budgetContext,
      );
    } catch (error) {
      if (NoObjectGeneratedError.isInstance(error)) {
        usage ??= error.usage;
      }
      this.logger.error(
        "Falha ao gerar recomendação para o comprovante.",
        error,
      );
      throw new Problem(
        "ai-failure",
        "A IA não conseguiu recomendar uma decisão para o reembolso.",
        { reimbursement_id: reimbursementId },
      );
    } finally {
      await this.recordLlmCall({
        companyId,
        reimbursementId,
        type: LlmCallType.DECISAO,
        durationMs: Math.round(performance.now() - startedAt),
        success,
        inputTokens: usage?.inputTokens,
        outputTokens: usage?.outputTokens,
      });
    }
  }

  /** Stores call usage so it can be included in the monthly company budget. */
  async recordLlmCall(input: RecordLlmCallInput): Promise<void> {
    await this.prisma.llmCall.create({
      data: {
        companyId: input.companyId,
        reimbursementId: input.reimbursementId,
        type: input.type,
        durationMs: input.durationMs,
        success: input.success,
        inputTokens: input.inputTokens ?? null,
        outputTokens: input.outputTokens ?? null,
        costCents: calculateLlmCallCostCents(
          input.inputTokens,
          input.outputTokens,
          this.inputPriceUsdPerMillionTokens,
          this.outputPriceUsdPerMillionTokens,
        ),
      },
    });
  }

  private async assertCompanyAiBudget(companyId: string): Promise<void> {
    const now = new Date();
    const monthStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
    );
    const nextMonthStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1),
    );

    const [company, usage] = await Promise.all([
      this.prisma.company.findUnique({
        where: { id: companyId },
        select: { aiMonthlyBudgetCents: true },
      }),
      this.prisma.llmCall.aggregate({
        where: {
          companyId,
          createdAt: { gte: monthStart, lt: nextMonthStart },
        },
        _sum: { costCents: true },
      }),
    ]);

    if (!company) {
      throw new Problem("not-found", "Empresa não encontrada.");
    }

    const spentCents = usage._sum.costCents ?? 0;
    if (spentCents >= company.aiMonthlyBudgetCents) {
      throw new Problem(
        "ai-monthly-limit",
        "O limite mensal de gastos com IA desta empresa foi atingido.",
      );
    }
  }
}
