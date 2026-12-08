import { Injectable } from "@nestjs/common";
import { Problem } from "../common/filters/problem.filter.js";
import { Prisma } from "../prisma/generated/client.js";
import { ReimbursementStatus } from "../prisma/generated/enums.js";
import type { ReceiptExtraction } from "../llm/dto/receipt-extraction.dto.js";
import type { ReceiptRecommendation } from "../llm/dto/receipt-recommendation.dto.js";
import { PrismaService } from "../prisma/prisma.service.js";

@Injectable()
export class ReimbursementService {
  constructor(private readonly prisma: PrismaService) {}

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
      throw new Problem("not-found", "Employee not found");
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
          "This receipt has already been submitted for this company",
        );
      }
      throw error;
    }
  }

  async applyReceiptAnalysis(input: {
    reimbursementId: string;
    receiptExtraction: ReceiptExtraction;
    decision: ReceiptRecommendation;
  }) {
    return this.prisma.$transaction(async (transaction) => {
      const reimbursement = await transaction.reimbursement.findUnique({
        where: { id: input.reimbursementId },
        select: {
          amountCents: true,
          receiptDate: true,
          cnpj: true,
          category: true,
        },
      });

      if (!reimbursement) {
        throw new Problem("not-found", "Reimbursement not found");
      }

      const updateData: Prisma.ReimbursementUpdateInput = {
        processed: true,
        processedAt: new Date(),
        status: ReimbursementStatus.PENDING_APPROVAL,
      };
      const extractedAmount = input.receiptExtraction.totals.total;
      if (reimbursement.amountCents === null && extractedAmount !== null) {
        updateData.amountCents = Math.round(extractedAmount * 100);
      }

      const issuedAt = input.receiptExtraction.document.issuedAt;
      const receiptDate = issuedAt ? new Date(issuedAt) : null;
      if (
        reimbursement.receiptDate === null &&
        receiptDate &&
        !Number.isNaN(receiptDate.getTime())
      ) {
        updateData.receiptDate = receiptDate;
      }

      const issuerCnpj = input.receiptExtraction.issuer.cnpj;
      if (reimbursement.cnpj === null && issuerCnpj) {
        updateData.cnpj = issuerCnpj;
      }

      if (reimbursement.category === null) {
        updateData.category = input.decision.category;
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
          model: input.decision.model,
        },
      });

      return updatedReimbursement;
    });
  }
}
