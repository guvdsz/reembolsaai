import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service.js";
import type { ReceiptBudgetContext } from "../llm/interfaces/receipt-budget-context.interface.js";

@Injectable()
export class BudgetService {
  constructor(private readonly prisma: PrismaService) {}

  async getReceiptBudgetContext(
    companyId: string,
    receiptAmountCents: number | null,
  ): Promise<ReceiptBudgetContext> {
    const budgets = await this.prisma.budget.findMany({
      where: { companyId },
      select: {
        maxAmountCents: true,
        allowExceed: true,
        category: {
          select: { code: true },
        },
      },
    });

    return {
      receiptAmountCents,
      categoryBudgets: budgets.map((budget) => ({
        categoryCode: budget.category.code,
        maxAmountCents: budget.maxAmountCents,
        allowExceed: budget.allowExceed,
        exceedsLimit:
          receiptAmountCents === null
            ? null
            : receiptAmountCents > budget.maxAmountCents,
      })),
    };
  }
}
