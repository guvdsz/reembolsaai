import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Problem } from "../common/filters/problem.filter.js";
import { Prisma } from "../prisma/generated/client.js";
import {
  DecisionType,
  ReimbursementStatus,
  type Recommendation,
} from "../prisma/generated/enums.js";
import { LlmService } from "../llm/llm.service.js";
import type { ReceiptExtraction } from "../llm/dto/receipt-extraction.dto.js";
import type { ReceiptRecommendation } from "../llm/dto/receipt-recommendation.dto.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { Role } from "../prisma/generated/enums.js";
import { BudgetService } from "./budget.service.js";
import type { Reimbursement } from "../prisma/generated/client.js";

export type ReimbursementWithRecommendation = Reimbursement & {
  recommendation: Recommendation;
  reason: string;
};

type ReceiptAnalysisDecision = Omit<ReceiptRecommendation, "category"> & {
  category?: ReceiptRecommendation["category"];
  categoryId?: string;
};

@Injectable()
export class ReimbursementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly llmService: LlmService,
    private readonly budgetService: BudgetService,
    config: ConfigService,
  ) {
    this.reprocessingStaleAfterMs =
      config.getOrThrow<number>("LLM_TIMEOUT_MS") * 3;
  }

  private readonly reprocessingStaleAfterMs: number;

  async markProcessingError(
    reimbursementId: string,
    status:
      | typeof ReimbursementStatus.ERRO_DE_EXTRACAO
      | typeof ReimbursementStatus.ERRO_DE_RECOMENDACAO,
  ) {
    await this.prisma.reimbursement.update({
      where: { id: reimbursementId },
      data: { status },
    });
  }

  async claimReimbursementForReprocessing(input: {
    reimbursementId: string;
    employeeId: string;
  }) {
    return this.prisma.$transaction(async (transaction) => {
      const [reimbursement] = await transaction.$queryRaw<
        Array<{
          id: string;
          companyId: string;
          filePath: string;
          fileMime: string;
          status: ReimbursementStatus;
          updatedAt: Date;
        }>
      >(Prisma.sql`
        SELECT id, "companyId", "filePath", "fileMime", status, "updatedAt"
        FROM "Reimbursement"
        WHERE id = ${input.reimbursementId}
          AND "employeeId" = ${input.employeeId}
        FOR UPDATE
      `);

      if (!reimbursement) {
        throw new Problem("not-found", "Reembolso não encontrado.");
      }

      if (
        !this.isReprocessable(reimbursement.status, reimbursement.updatedAt)
      ) {
        throw new Problem(
          "invalid-state",
          "Este reembolso não pode ser reprocessado neste momento.",
        );
      }

      await transaction.reimbursement.update({
        where: { id: reimbursement.id },
        data: {
          status: ReimbursementStatus.ENVIADO,
        },
      });

      return reimbursement;
    });
  }

  async getReimbursementForReprocessing(input: {
    reimbursementId: string;
    employeeId: string;
  }) {
    const reimbursement = await this.prisma.reimbursement.findFirst({
      where: {
        id: input.reimbursementId,
        employeeId: input.employeeId,
      },
      select: {
        filePath: true,
        status: true,
        updatedAt: true,
      },
    });

    if (!reimbursement) {
      throw new Problem("not-found", "Reembolso não encontrado.");
    }

    if (!this.isReprocessable(reimbursement.status, reimbursement.updatedAt)) {
      throw new Problem(
        "invalid-state",
        "Este reembolso não pode ser reprocessado neste momento.",
      );
    }

    return reimbursement;
  }

  private isReprocessable(status: ReimbursementStatus, updatedAt: Date) {
    return (
      status === ReimbursementStatus.ERRO_DE_EXTRACAO ||
      status === ReimbursementStatus.ERRO_DE_RECOMENDACAO ||
      (status === ReimbursementStatus.ENVIADO &&
        updatedAt.getTime() < Date.now() - this.reprocessingStaleAfterMs)
    );
  }

  async processReceipt(
    reimbursement: Pick<Reimbursement, "id" | "companyId">,
    file: { data: Buffer; mediaType: string; filename: string },
  ): Promise<ReimbursementWithRecommendation> {
    let receiptExtraction: ReceiptExtraction;

    try {
      receiptExtraction = await this.llmService.extractReceipt({
        file,
        companyId: reimbursement.companyId,
        reimbursementId: reimbursement.id,
      });
    } catch (error) {
      await this.markProcessingError(
        reimbursement.id,
        ReimbursementStatus.ERRO_DE_EXTRACAO,
      );
      throw error;
    }

    try {
      const duplicateReimbursement = await this.findDuplicateReceipt({
        reimbursementId: reimbursement.id,
        companyId: reimbursement.companyId,
        receiptExtraction,
      });
      if (duplicateReimbursement) {
        return await this.applyReceiptAnalysis({
          reimbursementId: reimbursement.id,
          receiptExtraction,
          decision: {
            recommendation: "REVISAR",
            reason: `Possível duplicidade do reembolso ${duplicateReimbursement.id}, com o mesmo CNPJ do emissor, data de emissão e valor total. Compare os comprovantes para verificar se são duplicados.`,
            categoryId: duplicateReimbursement.categoryId ?? undefined,
          },
        });
      }

      const receiptAmountCents =
        receiptExtraction.totals.total === null
          ? null
          : Math.round(receiptExtraction.totals.total * 100);
      const budgetContext = await this.budgetService.getReceiptBudgetContext(
        reimbursement.companyId,
        receiptAmountCents,
      );
      const decision = await this.llmService.recommendReceipt({
        receiptExtraction,
        budgetContext,
        companyId: reimbursement.companyId,
        reimbursementId: reimbursement.id,
      });

      return await this.applyReceiptAnalysis({
        reimbursementId: reimbursement.id,
        receiptExtraction,
        decision,
      });
    } catch (error) {
      await this.markProcessingError(
        reimbursement.id,
        ReimbursementStatus.ERRO_DE_RECOMENDACAO,
      );
      throw error;
    }
  }

  private async findDuplicateReceipt(input: {
    reimbursementId: string;
    companyId: string;
    receiptExtraction: ReceiptExtraction;
  }) {
    const issuerCnpj = input.receiptExtraction.issuer.cnpj?.trim();
    const issuedAt = input.receiptExtraction.document.issuedAt?.trim();
    const total = input.receiptExtraction.totals.total;

    if (!issuerCnpj || !issuedAt || total === null || !Number.isFinite(total)) {
      return null;
    }

    const cnpj = issuerCnpj.replace(/\D/g, "");
    const receiptDateRange = this.getReceiptDateRange(issuedAt);
    if (!cnpj || !receiptDateRange) {
      return null;
    }

    const existing = await this.prisma.$queryRaw<
      Array<{ id: string; categoryId: string | null }>
    >(
      Prisma.sql`
        SELECT reimbursement.id, reimbursement."categoryId"
        FROM "Reimbursement" AS reimbursement
        WHERE reimbursement."companyId" = ${input.companyId}
          AND reimbursement.id <> ${input.reimbursementId}
          AND reimbursement."amountCents" = ${Math.round(total * 100)}
          AND reimbursement."receiptDate" >= CAST(
            ${this.formatTimestampWithoutTimezone(receiptDateRange.start)}
            AS timestamp without time zone
          )
          AND reimbursement."receiptDate" < CAST(
            ${this.formatTimestampWithoutTimezone(receiptDateRange.end)}
              AS timestamp without time zone
          )
          AND reimbursement.cnpj = ${cnpj}
        ORDER BY reimbursement."createdAt" ASC
        LIMIT 1
      `,
    );

    return existing[0] ?? null;
  }

  private formatTimestampWithoutTimezone(date: Date) {
    return date.toISOString().replace("T", " ").replace("Z", "");
  }

  private getReceiptDateRange(issuedAt: string) {
    const datePart = /^(\d{4})-(\d{2})-(\d{2})/.exec(issuedAt);
    if (!datePart || Number.isNaN(new Date(issuedAt).getTime())) {
      return null;
    }

    const [, year, month, day] = datePart;
    const dateYear = Number(year);
    const dateMonth = Number(month);
    const dateDay = Number(day);
    const utcDateStart = Date.UTC(dateYear, dateMonth - 1, dateDay);
    const parsedDate = new Date(utcDateStart);
    if (
      parsedDate.getUTCFullYear() !== dateYear ||
      parsedDate.getUTCMonth() !== dateMonth - 1 ||
      parsedDate.getUTCDate() !== dateDay
    ) {
      return null;
    }

    const start = new Date(utcDateStart + 3 * 60 * 60_000);

    return {
      start,
      end: new Date(start.getTime() + 86_400_000),
    };
  }

  async getReimbursements(input: {
    userId: string;
    page: number;
    pageSize: number;
  }) {
    const user = await this.prisma.user.findUnique({
      where: { id: input.userId },
      select: { role: true, companyId: true },
    });

    if (!user) {
      throw new Problem("unauthenticated", "Usuário não encontrado.");
    }

    const where =
      user.role === Role.GERENTE
        ? { companyId: user.companyId }
        : { companyId: user.companyId, employeeId: input.userId };

    const [reimbursements, total] = await Promise.all([
      this.prisma.reimbursement.findMany({
        where,
        skip: (input.page - 1) * input.pageSize,
        take: input.pageSize,
        orderBy: { createdAt: "desc" },
        include: {
          decision: {
            select: { id: true },
          },
          proposals: {
            select: {
              id: true,
              recommendation: true,
              reason: true,
              createdAt: true,
            },
            orderBy: { createdAt: "desc" },
          },
        },
      }),
      this.prisma.reimbursement.count({ where }),
    ]);

    return {
      items: reimbursements.map((reimbursement) => {
        const { decision, proposals, ...item } = reimbursement;
        const latestProposal = proposals[0];
        return {
          ...item,
          recommendation: latestProposal?.recommendation ?? null,
          reason: latestProposal?.reason ?? null,
          decisions: decision ? [{ id: decision.id }] : [],
          proposals,
        };
      }),
      total,
      page: input.page,
      pageSize: input.pageSize,
    };
  }

  async createReimbursement(input: {
    employeeId: string;
    filePath: string;
    fileMime: string;
    fileSha256: string;
  }) {
    const employee = await this.prisma.user.findUnique({
      where: { id: input.employeeId },
      select: { companyId: true },
    });

    if (!employee) {
      throw new Problem("not-found", "Funcionário não encontrado.");
    }

    try {
      return await this.prisma.reimbursement.create({
        data: {
          filePath: input.filePath,
          fileMime: input.fileMime,
          fileSha256: input.fileSha256,
          employee: { connect: { id: input.employeeId } },
          company: { connect: { id: employee.companyId } },
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new Problem(
          "duplicate-file",
          "Este comprovante já foi enviado para esta empresa.",
        );
      }
      throw error;
    }
  }

  async ensureReceiptIsNotDuplicate(fileSha256: string, userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { companyId: true },
    });

    if (!user) {
      throw new Problem("not-found", "Funcionário não encontrado.");
    }

    const existingReimbursement = await this.prisma.reimbursement.findFirst({
      where: {
        companyId: user.companyId,
        fileSha256,
      },
      select: { id: true },
    });

    if (existingReimbursement) {
      throw new Problem(
        "duplicate-file",
        "Este comprovante já foi enviado para esta empresa.",
      );
    }
  }

  async applyReceiptAnalysis(input: {
    reimbursementId: string;
    receiptExtraction: ReceiptExtraction;
    decision: ReceiptAnalysisDecision;
  }): Promise<ReimbursementWithRecommendation> {
    return this.prisma.$transaction(async (transaction) => {
      const reimbursement = await transaction.reimbursement.findUnique({
        where: { id: input.reimbursementId },
        select: {
          amountCents: true,
          receiptDate: true,
          cnpj: true,
          categoryId: true,
        },
      });

      if (!reimbursement) {
        throw new Problem("not-found", "Reembolso não encontrado.");
      }

      const updateData: Prisma.ReimbursementUpdateInput = {
        processed: true,
        processedAt: new Date(),
        status: ReimbursementStatus.PENDENTE_DE_APROVACAO,
      };
      const extractedAmount = input.receiptExtraction.totals.total;
      if (reimbursement.amountCents === null && extractedAmount !== null) {
        updateData.amountCents = Math.round(extractedAmount * 100);
      }

      const issuedAt = input.receiptExtraction.document.issuedAt;
      const receiptDate =
        issuedAt && /^\d{4}-\d{2}-\d{2}$/.test(issuedAt)
          ? (this.getReceiptDateRange(issuedAt)?.start ?? null)
          : issuedAt
            ? new Date(issuedAt)
            : null;
      if (
        reimbursement.receiptDate === null &&
        receiptDate &&
        !Number.isNaN(receiptDate.getTime())
      ) {
        updateData.receiptDate = receiptDate;
      }

      const issuerCnpj = input.receiptExtraction.issuer.cnpj?.replace(
        /\D/g,
        "",
      );
      if (reimbursement.cnpj === null && issuerCnpj) {
        updateData.cnpj = issuerCnpj;
      }

      if (reimbursement.categoryId === null) {
        if (input.decision.categoryId) {
          updateData.category = {
            connect: { id: input.decision.categoryId },
          };
        } else if (input.decision.category) {
          const category = await transaction.reimbursementCategory.findUnique({
            where: { code: input.decision.category },
            select: { id: true },
          });

          if (!category) {
            throw new Problem(
              "not-found",
              "Categoria de reembolso não encontrada.",
            );
          }

          updateData.category = { connect: { id: category.id } };
        }
      }

      const updatedReimbursement = await transaction.reimbursement.update({
        where: { id: input.reimbursementId },
        data: updateData,
      });

      await transaction.aiProposal.create({
        data: {
          reimbursementId: input.reimbursementId,
          recommendation: input.decision.recommendation,
          reason: input.decision.reason,
        },
      });

      return {
        ...updatedReimbursement,
        recommendation: input.decision.recommendation,
        reason: input.decision.reason,
      };
    });
  }

  async createDecision(input: {
    reimbursementId: string;
    managerId: string;
    decision: DecisionType;
    comment?: string;
  }) {
    return this.prisma.$transaction(async (transaction) => {
      const reimbursement = await transaction.reimbursement.findUnique({
        where: { id: input.reimbursementId },
        select: { status: true, companyId: true },
      });

      if (!reimbursement) {
        throw new Problem("not-found", "Reembolso não encontrado.");
      }

      const manager = await transaction.user.findUnique({
        where: { id: input.managerId },
        select: { companyId: true },
      });

      if (!manager || manager.companyId !== reimbursement.companyId) {
        throw new Problem(
          "forbidden",
          "O gerente não pertence à empresa do reembolso.",
        );
      }

      if (reimbursement.status !== ReimbursementStatus.PENDENTE_DE_APROVACAO) {
        throw new Problem(
          "invalid-state",
          "O reembolso não está aguardando aprovação.",
        );
      }

      const status =
        input.decision === DecisionType.APROVADO
          ? ReimbursementStatus.APROVADO
          : ReimbursementStatus.REJEITADO;
      const updated = await transaction.reimbursement.updateMany({
        where: {
          id: input.reimbursementId,
          status: ReimbursementStatus.PENDENTE_DE_APROVACAO,
        },
        data: { status },
      });

      if (updated.count === 0) {
        throw new Problem(
          "invalid-state",
          "O reembolso não está aguardando aprovação.",
        );
      }

      await transaction.decision.create({
        data: {
          reimbursementId: input.reimbursementId,
          managerId: input.managerId,
          decision: input.decision,
          comment: input.comment,
        },
      });

      return transaction.reimbursement.findUniqueOrThrow({
        where: { id: input.reimbursementId },
      });
    });
  }
}
