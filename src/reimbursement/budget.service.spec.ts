import { Test, TestingModule } from "@nestjs/testing";
import { PrismaService } from "../prisma/prisma.service.js";
import { BudgetService } from "./budget.service.js";

describe("BudgetService", () => {
  let service: BudgetService;
  const prisma = {
    budget: {
      findMany: vi.fn(),
    },
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    prisma.budget.findMany.mockResolvedValue([
      {
        maxAmountCents: 5000,
        allowExceed: false,
        category: { code: "MEALS" },
      },
      {
        maxAmountCents: 10000,
        allowExceed: true,
        category: { code: "TRANSPORT" },
      },
    ]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BudgetService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<BudgetService>(BudgetService);
  });

  it("calculates whether the receipt exceeds each category's company limit", async () => {
    const context = await service.getReceiptBudgetContext("company-id", 7500);

    expect(prisma.budget.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { companyId: "company-id" } }),
    );
    expect(context).toEqual({
      receiptAmountCents: 7500,
      categoryBudgets: [
        {
          categoryCode: "MEALS",
          maxAmountCents: 5000,
          allowExceed: false,
          exceedsLimit: true,
        },
        {
          categoryCode: "TRANSPORT",
          maxAmountCents: 10000,
          allowExceed: true,
          exceedsLimit: false,
        },
      ],
    });
  });

  it("leaves the limit check unknown when the receipt amount is missing", async () => {
    const context = await service.getReceiptBudgetContext("company-id", null);

    expect(
      context.categoryBudgets.map((budget) => budget.exceedsLimit),
    ).toEqual([null, null]);
  });

  it("does not mark a receipt at the maximum as exceeding the limit", async () => {
    const context = await service.getReceiptBudgetContext("company-id", 5000);

    expect(context.categoryBudgets[0]?.exceedsLimit).toBe(false);
  });
});
