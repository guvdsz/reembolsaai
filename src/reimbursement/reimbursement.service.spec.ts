import { Test, TestingModule } from "@nestjs/testing";
import { ConfigService } from "@nestjs/config";
import { Problem } from "../common/filters/problem.filter.js";
import { ReimbursementStatus, Role } from "../prisma/generated/enums.js";
import { PrismaService } from "../prisma/prisma.service.js";
import type { ReceiptExtraction } from "../llm/dto/receipt-extraction.dto.js";
import { LlmService } from "../llm/llm.service.js";
import { BudgetService } from "./budget.service.js";
import { ReimbursementService } from "./reimbursement.service.js";

describe("ReimbursementService", () => {
  let service: ReimbursementService;
  const transaction = {
    user: {
      findUnique: vi.fn(),
    },
    reimbursementCategory: {
      findUnique: vi.fn(),
    },
    reimbursement: {
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    aiProposal: {
      create: vi.fn(),
    },
    decision: {
      create: vi.fn(),
    },
  };
  const prisma = {
    user: {
      findUnique: vi.fn(),
    },
    reimbursement: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(
      async (callback: (tx: typeof transaction) => Promise<unknown>) =>
        callback(transaction),
    ),
  };
  const llmService = {
    extractReceipt: vi.fn(),
    recommendReceipt: vi.fn(),
  };
  const budgetService = {
    getReceiptBudgetContext: vi.fn(),
  };
  const configService = {
    getOrThrow: vi.fn().mockReturnValue(1_000),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    prisma.user.findUnique.mockResolvedValue({
      role: Role.GERENTE,
      companyId: "company-id",
    });
    prisma.reimbursement.findMany.mockResolvedValue([]);
    prisma.reimbursement.findFirst.mockResolvedValue(null);
    prisma.reimbursement.update.mockResolvedValue({});
    prisma.reimbursement.count.mockResolvedValue(0);
    prisma.$queryRaw.mockResolvedValue([]);
    llmService.extractReceipt.mockResolvedValue({
      totals: { total: null },
      document: { issuedAt: null },
      issuer: { cnpj: null },
    } as ReceiptExtraction);
    llmService.recommendReceipt.mockResolvedValue({
      recommendation: "APROVAR",
      reason: "The receipt meets the approval criteria.",
      category: "REFEICOES",
    });
    budgetService.getReceiptBudgetContext.mockResolvedValue({
      receiptAmountCents: null,
      categoryBudgets: [],
    });
    transaction.reimbursement.findUnique.mockResolvedValue({
      amountCents: null,
      receiptDate: null,
      cnpj: null,
      categoryId: null,
      status: ReimbursementStatus.PENDENTE_DE_APROVACAO,
      companyId: "company-id",
    });
    transaction.reimbursementCategory.findUnique.mockResolvedValue({
      id: "category-id",
    });
    transaction.user.findUnique.mockResolvedValue({
      companyId: "company-id",
    });
    transaction.reimbursement.findUniqueOrThrow.mockResolvedValue({});
    transaction.reimbursement.updateMany.mockResolvedValue({ count: 1 });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReimbursementService,
        { provide: PrismaService, useValue: prisma },
        { provide: LlmService, useValue: llmService },
        { provide: BudgetService, useValue: budgetService },
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();

    service = module.get<ReimbursementService>(ReimbursementService);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("does not reprocess a submitted reimbursement just before the stale timeout", async () => {
    const now = new Date("2026-03-04T12:00:00.000Z");
    vi.useFakeTimers();
    vi.setSystemTime(now);
    prisma.reimbursement.findFirst.mockResolvedValue({
      filePath: "receipts/receipt.jpg",
      status: ReimbursementStatus.ENVIADO,
      updatedAt: new Date(now.getTime() - 3_000 + 1),
    });

    await expect(
      service.getReimbursementForReprocessing({
        reimbursementId: "reimbursement-id",
        employeeId: "employee-id",
      }),
    ).rejects.toMatchObject({ code: "invalid-state" });
  });

  it("allows a submitted reimbursement just after the stale timeout", async () => {
    const now = new Date("2026-03-04T12:00:00.000Z");
    const reimbursement = {
      filePath: "receipts/receipt.jpg",
      status: ReimbursementStatus.ENVIADO,
      updatedAt: new Date(now.getTime() - 3_000 - 1),
    };
    vi.useFakeTimers();
    vi.setSystemTime(now);
    prisma.reimbursement.findFirst.mockResolvedValue(reimbursement);

    await expect(
      service.getReimbursementForReprocessing({
        reimbursementId: "reimbursement-id",
        employeeId: "employee-id",
      }),
    ).resolves.toBe(reimbursement);
  });

  it.each([
    ReimbursementStatus.ERRO_DE_EXTRACAO,
    ReimbursementStatus.ERRO_DE_RECOMENDACAO,
  ])("allows reprocessing from %s regardless of its age", async (status) => {
    prisma.reimbursement.findFirst.mockResolvedValue({
      filePath: "receipts/receipt.jpg",
      status,
      updatedAt: new Date("2020-01-01T00:00:00.000Z"),
    });

    await expect(
      service.getReimbursementForReprocessing({
        reimbursementId: "reimbursement-id",
        employeeId: "employee-id",
      }),
    ).resolves.toMatchObject({ status });
  });

  it.each([
    ReimbursementStatus.ERRO_DE_EXTRACAO,
    ReimbursementStatus.ERRO_DE_RECOMENDACAO,
  ])("sets a failed AI processing status to %s", async (status) => {
    await service.markProcessingError("reimbursement-id", status);

    expect(prisma.reimbursement.update).toHaveBeenCalledWith({
      where: { id: "reimbursement-id" },
      data: { status },
    });
  });

  it("marks extraction errors when the AI timeout becomes an ai-failure", async () => {
    const error = new Problem(
      "ai-failure",
      "The AI could not process the expense.",
    );
    llmService.extractReceipt.mockRejectedValue(error);

    await expect(
      service.processReceipt(
        { id: "reimbursement-id", companyId: "company-id" },
        {
          data: Buffer.from("receipt"),
          mediaType: "image/jpeg",
          filename: "receipt.jpg",
        },
      ),
    ).rejects.toBe(error);

    expect(prisma.reimbursement.update).toHaveBeenCalledWith({
      where: { id: "reimbursement-id" },
      data: { status: ReimbursementStatus.ERRO_DE_EXTRACAO },
    });
  });

  it("marks recommendation errors when the AI times out", async () => {
    const error = new Problem(
      "ai-failure",
      "The AI could not recommend a decision for the expense.",
    );
    llmService.recommendReceipt.mockRejectedValue(error);

    await expect(
      service.processReceipt(
        { id: "reimbursement-id", companyId: "company-id" },
        {
          data: Buffer.from("receipt"),
          mediaType: "image/jpeg",
          filename: "receipt.jpg",
        },
      ),
    ).rejects.toBe(error);

    expect(prisma.reimbursement.update).toHaveBeenCalledWith({
      where: { id: "reimbursement-id" },
      data: { status: ReimbursementStatus.ERRO_DE_RECOMENDACAO },
    });
  });

  it("marks a matching receipt for review before asking the AI for a recommendation", async () => {
    const receiptExtraction = {
      totals: { total: 123.45 },
      document: { issuedAt: "2026-03-04T12:47:19-03:00" },
      issuer: { cnpj: "31.840.276/0001-01" },
    } as ReceiptExtraction;
    llmService.extractReceipt.mockResolvedValue(receiptExtraction);
    prisma.$queryRaw.mockResolvedValue([
      {
        id: "existing-reimbursement-id",
        categoryId: "existing-category-id",
      },
    ]);

    await service.processReceipt(
      { id: "reimbursement-id", companyId: "company-id" },
      {
        data: Buffer.from("receipt"),
        mediaType: "image/jpeg",
        filename: "receipt.jpg",
      },
    );

    expect(llmService.recommendReceipt).not.toHaveBeenCalled();
    expect(transaction.aiProposal.create).toHaveBeenCalledWith({
      data: {
        reimbursementId: "reimbursement-id",
        recommendation: "REVISAR",
        reason:
          "Possível duplicidade do reembolso existing-reimbursement-id, com o mesmo CNPJ do emissor, data de emissão e valor total. Compare os comprovantes para verificar se são duplicados.",
      },
    });
    expect(transaction.reimbursementCategory.findUnique).not.toHaveBeenCalled();
    expect(transaction.reimbursement.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          category: { connect: { id: "existing-category-id" } },
        }),
      }),
    );
  });

  it("leaves the category unset when the matching reimbursement has none", async () => {
    llmService.extractReceipt.mockResolvedValue({
      totals: { total: 123.45 },
      document: { issuedAt: "2026-03-04T12:47:19-03:00" },
      issuer: { cnpj: "31.840.276/0001-01" },
    } as ReceiptExtraction);
    prisma.$queryRaw.mockResolvedValue([
      { id: "existing-reimbursement-id", categoryId: null },
    ]);

    await service.processReceipt(
      { id: "reimbursement-id", companyId: "company-id" },
      {
        data: Buffer.from("receipt"),
        mediaType: "image/jpeg",
        filename: "receipt.jpg",
      },
    );

    expect(transaction.reimbursementCategory.findUnique).not.toHaveBeenCalled();
    expect(
      transaction.reimbursement.update.mock.calls[0][0].data,
    ).not.toHaveProperty("category");
  });

  it("uses the AI recommendation when no duplicate receipt is found", async () => {
    llmService.extractReceipt.mockResolvedValue({
      totals: { total: 123.45 },
      document: { issuedAt: "2026-03-04T12:47:19-03:00" },
      issuer: { cnpj: "31.840.276/0001-01" },
    } as ReceiptExtraction);

    await service.processReceipt(
      { id: "reimbursement-id", companyId: "company-id" },
      {
        data: Buffer.from("receipt"),
        mediaType: "image/jpeg",
        filename: "receipt.jpg",
      },
    );

    expect(prisma.$queryRaw).toHaveBeenCalledOnce();
    expect(llmService.recommendReceipt).toHaveBeenCalledOnce();
  });

  it.each(["2026-04-15", "2026-04-15T10:00:00-03:00"])(
    "checks the same local-day range for issue date %s",
    async (issuedAt) => {
      llmService.extractReceipt.mockResolvedValue({
        totals: { total: 123.45 },
        document: { issuedAt },
        issuer: { cnpj: "31.840.276/0001-01" },
      } as ReceiptExtraction);

      await service.processReceipt(
        { id: "reimbursement-id", companyId: "company-id" },
        {
          data: Buffer.from("receipt"),
          mediaType: "image/jpeg",
          filename: "receipt.jpg",
        },
      );

      const query = prisma.$queryRaw.mock.calls[0][0];
      expect(query.values).toContain("2026-04-15 03:00:00.000");
      expect(query.values).toContain("2026-04-16 03:00:00.000");
      expect(query.values).toContain("31840276000101");
      expect(query.sql).not.toContain("regexp_replace");
    },
  );

  it.each([
    ["CNPJ", { cnpj: null }],
    ["issue date", { issuedAt: null }],
    ["total amount", { total: null }],
  ])(
    "skips duplicate detection when the receipt is missing its %s",
    async (_missingField, missingValue) => {
      const receiptExtraction = {
        totals: { total: 123.45 },
        document: { issuedAt: "2026-03-04T12:47:19-03:00" },
        issuer: { cnpj: "31.840.276/0001-01" },
      } as ReceiptExtraction;

      if ("cnpj" in missingValue) {
        receiptExtraction.issuer.cnpj = missingValue.cnpj;
      }
      if ("issuedAt" in missingValue) {
        receiptExtraction.document.issuedAt = missingValue.issuedAt;
      }
      if ("total" in missingValue) {
        receiptExtraction.totals.total = missingValue.total;
      }

      llmService.extractReceipt.mockResolvedValue(receiptExtraction);

      await service.processReceipt(
        { id: "reimbursement-id", companyId: "company-id" },
        {
          data: Buffer.from("receipt"),
          mediaType: "image/jpeg",
          filename: "receipt.jpg",
        },
      );

      expect(prisma.$queryRaw).not.toHaveBeenCalled();
      expect(llmService.recommendReceipt).toHaveBeenCalledOnce();
    },
  );

  it("marks the reimbursement processed and sends it for approval", async () => {
    const result = await service.applyReceiptAnalysis({
      reimbursementId: "reimbursement-id",
      receiptExtraction: {
        totals: { total: null },
        document: { issuedAt: null },
        issuer: { cnpj: null },
      } as ReceiptExtraction,
      decision: {
        recommendation: "REJEITAR",
        reason: "The receipt is not reimbursable",
        category: "REFEICOES",
      },
    });

    expect(transaction.reimbursement.update).toHaveBeenCalledWith({
      where: { id: "reimbursement-id" },
      data: expect.objectContaining({
        processed: true,
        processedAt: expect.any(Date),
        status: ReimbursementStatus.PENDENTE_DE_APROVACAO,
        category: { connect: { id: "category-id" } },
      }),
    });
    expect(transaction.reimbursementCategory.findUnique).toHaveBeenCalledWith({
      where: { code: "REFEICOES" },
      select: { id: true },
    });
    expect(result).toMatchObject({
      recommendation: "REJEITAR",
      reason: "The receipt is not reimbursable",
    });
  });

  it("stores date-only receipts at midnight in the Brazil timezone", async () => {
    await service.applyReceiptAnalysis({
      reimbursementId: "reimbursement-id",
      receiptExtraction: {
        totals: { total: null },
        document: { issuedAt: "2026-04-15" },
        issuer: { cnpj: "31.840.276/0001-01" },
      } as ReceiptExtraction,
      decision: {
        recommendation: "APROVAR",
        reason: "The receipt meets the approval criteria.",
        category: "REFEICOES",
      },
    });

    expect(transaction.reimbursement.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          receiptDate: new Date("2026-04-15T03:00:00.000Z"),
          cnpj: "31840276000101",
        }),
      }),
    );
  });

  it("allows a receipt when its hash is not already used by the user's company", async () => {
    prisma.user.findUnique.mockResolvedValue({ companyId: "company-id" });
    prisma.reimbursement.findFirst.mockResolvedValue(null);

    await expect(
      service.ensureReceiptIsNotDuplicate("file-hash", "employee-id"),
    ).resolves.toBeUndefined();

    expect(prisma.reimbursement.findFirst).toHaveBeenCalledWith({
      where: { companyId: "company-id", fileSha256: "file-hash" },
      select: { id: true },
    });
  });

  it("returns a duplicate-file problem when the hash already exists in the company", async () => {
    prisma.user.findUnique.mockResolvedValue({ companyId: "company-id" });
    prisma.reimbursement.findFirst.mockResolvedValue({ id: "existing-id" });

    await expect(
      service.ensureReceiptIsNotDuplicate("file-hash", "employee-id"),
    ).rejects.toMatchObject({ code: "duplicate-file" });
  });

  it.each([
    ["APROVADO", ReimbursementStatus.APROVADO],
    ["REJEITADO", ReimbursementStatus.REJEITADO],
  ] as const)(
    "saves the manager's %s decision and updates the reimbursement status",
    async (decision, status) => {
      await service.createDecision({
        reimbursementId: "reimbursement-id",
        managerId: "manager-id",
        decision,
        comment: "Not eligible",
      });

      expect(transaction.reimbursement.updateMany).toHaveBeenCalledWith({
        where: {
          id: "reimbursement-id",
          status: ReimbursementStatus.PENDENTE_DE_APROVACAO,
        },
        data: { status },
      });
      expect(transaction.decision.create).toHaveBeenCalledWith({
        data: {
          reimbursementId: "reimbursement-id",
          managerId: "manager-id",
          decision,
          comment: "Not eligible",
        },
      });
    },
  );

  it("lists reimbursements for a manager with page pagination", async () => {
    prisma.reimbursement.findMany.mockResolvedValue([
      {
        id: "reimbursement-id",
        companyId: "company-id",
        employeeId: "employee-id",
        status: ReimbursementStatus.PENDENTE_DE_APROVACAO,
        decision: { id: "decision-id" },
        proposals: [
          {
            id: "proposal-id",
            recommendation: "REVISAR",
            reason: "Possible duplicate",
            createdAt: new Date("2026-12-12T12:00:00Z"),
          },
        ],
      },
      {
        id: "unprocessed-id",
        companyId: "company-id",
        employeeId: "employee-id",
        status: ReimbursementStatus.ERRO_DE_EXTRACAO,
        decision: null,
        proposals: [],
      },
    ]);
    prisma.reimbursement.count.mockResolvedValue(1);

    const result = await service.getReimbursements({
      userId: "manager-id",
      page: 3,
      pageSize: 5,
    });

    expect(prisma.reimbursement.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { companyId: "company-id" },
        skip: 10,
        take: 5,
      }),
    );
    expect(result).toMatchObject({
      items: [
        {
          id: "reimbursement-id",
          recommendation: "REVISAR",
          reason: "Possible duplicate",
          decisions: [{ id: "decision-id" }],
          proposals: [
            {
              id: "proposal-id",
              recommendation: "REVISAR",
              reason: "Possible duplicate",
            },
          ],
        },
        {
          id: "unprocessed-id",
          recommendation: null,
          reason: null,
          proposals: [],
        },
      ],
      total: 1,
      page: 3,
      pageSize: 5,
    });
  });

  it("forbids a manager from a different company", async () => {
    transaction.user.findUnique.mockResolvedValue({
      companyId: "different-company-id",
    });

    await expect(
      service.createDecision({
        reimbursementId: "reimbursement-id",
        managerId: "manager-id",
        decision: "APROVADO",
      }),
    ).rejects.toMatchObject({
      code: "forbidden",
      message: "O gerente não pertence à empresa do reembolso.",
    });

    expect(transaction.reimbursement.updateMany).not.toHaveBeenCalled();
    expect(transaction.decision.create).not.toHaveBeenCalled();
  });
});
