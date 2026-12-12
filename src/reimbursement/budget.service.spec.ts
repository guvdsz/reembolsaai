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
        category: { code: "REFEICOES" },
      },
      {
        maxAmountCents: 10000,
        allowExceed: true,
        category: { code: "TRANSPORTE" },
      },
    ]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [BudgetService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<BudgetService>(BudgetService);
  });

  it("returns the company's category limits for the receipt context", async () => {
    const context = await service.getReceiptBudgetContext("company-id", 7500);

    expect(prisma.budget.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { companyId: "company-id" } }),
    );
    expect(context).toEqual({
      receiptAmountCents: 7500,
      categoryBudgets: [
        {
          categoryCode: "REFEICOES",
          maxAmountCents: 5000,
          allowExceed: false,
        },
        {
          categoryCode: "TRANSPORTE",
          maxAmountCents: 10000,
          allowExceed: true,
        },
      ],
    });
  });
});
