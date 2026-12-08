import { Test, TestingModule } from "@nestjs/testing";
import { ReimbursementStatus, Role } from "../prisma/generated/enums.js";
import { PrismaService } from "../prisma/prisma.service.js";
import type { ReceiptExtraction } from "../llm/dto/receipt-extraction.dto.js";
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
    $transaction: vi.fn(
      async (callback: (tx: typeof transaction) => Promise<unknown>) =>
        callback(transaction),
    ),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    prisma.user.findUnique.mockResolvedValue({
      role: Role.MANAGER,
      companyId: "company-id",
    });
    prisma.reimbursement.findMany.mockResolvedValue([]);
    prisma.reimbursement.findFirst.mockResolvedValue(null);
    prisma.reimbursement.update.mockResolvedValue({});
    prisma.reimbursement.count.mockResolvedValue(0);
    transaction.reimbursement.findUnique.mockResolvedValue({
      amountCents: null,
      receiptDate: null,
      cnpj: null,
      categoryId: null,
      status: ReimbursementStatus.PENDING_APPROVAL,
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
      ],
    }).compile();

    service = module.get<ReimbursementService>(ReimbursementService);
  });

  it.each([
    ReimbursementStatus.EXTRACTION_ERROR,
    ReimbursementStatus.RECOMMENDATION_ERROR,
  ])("sets a failed AI processing status to %s", async (status) => {
    await service.markProcessingError(
      "reimbursement-id",
      ReimbursementStatus.SUBMITTED,
      status,
    );

    expect(prisma.reimbursement.update).toHaveBeenCalledWith({
      where: { id: "reimbursement-id" },
      data: { status },
    });
  });

  it("does not query when the reimbursement already has the target status", async () => {
    await service.markProcessingError(
      "reimbursement-id",
      ReimbursementStatus.EXTRACTION_ERROR,
      ReimbursementStatus.EXTRACTION_ERROR,
    );

    expect(prisma.reimbursement.update).not.toHaveBeenCalled();
  });

  it("marks the reimbursement processed and sends it for approval", async () => {
    await service.applyReceiptAnalysis({
      reimbursementId: "reimbursement-id",
      receiptExtraction: {
        totals: { total: null },
        document: { issuedAt: null },
        issuer: { cnpj: null },
      } as ReceiptExtraction,
      decision: {
        recommendation: "REJECT",
        reason: "The receipt is not reimbursable",
        category: "MEALS",
        model: "test-model",
      },
    });

    expect(transaction.reimbursement.update).toHaveBeenCalledWith({
      where: { id: "reimbursement-id" },
      data: expect.objectContaining({
        processed: true,
        processedAt: expect.any(Date),
        status: ReimbursementStatus.PENDING_APPROVAL,
        category: { connect: { id: "category-id" } },
      }),
    });
    expect(transaction.reimbursementCategory.findUnique).toHaveBeenCalledWith({
      where: { code: "MEALS" },
      select: { id: true },
    });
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
    ["APPROVED", ReimbursementStatus.APPROVED],
    ["REJECTED", ReimbursementStatus.REJECTED],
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
          status: ReimbursementStatus.PENDING_APPROVAL,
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

  it("lists reimbursements for a manager with offset pagination", async () => {
    prisma.reimbursement.findMany.mockResolvedValue([
      {
        id: "reimbursement-id",
        companyId: "company-id",
        employeeId: "employee-id",
        status: ReimbursementStatus.PENDING_APPROVAL,
        decision: { id: "decision-id" },
        proposals: [{ id: "proposal-id" }],
      },
    ]);
    prisma.reimbursement.count.mockResolvedValue(1);

    const result = await service.getReimbursements({
      userId: "manager-id",
      offset: 10,
      limit: 5,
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
          decisions: [{ id: "decision-id" }],
          proposals: [{ id: "proposal-id" }],
        },
      ],
      total: 1,
      page: 10,
      size: 5,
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
        decision: "APPROVED",
      }),
    ).rejects.toMatchObject({
      code: "forbidden",
    });

    expect(transaction.reimbursement.updateMany).not.toHaveBeenCalled();
    expect(transaction.decision.create).not.toHaveBeenCalled();
  });
});
