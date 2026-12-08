import { Test, TestingModule } from "@nestjs/testing";
import { ReimbursementStatus } from "../prisma/generated/enums.js";
import { PrismaService } from "../prisma/prisma.service.js";
import type { ReceiptExtraction } from "../llm/dto/receipt-extraction.dto.js";
import { Problem } from "../common/filters/problem.filter.js";
import { ReimbursementService } from "./reimbursement.service.js";

describe("ReimbursementService", () => {
  let service: ReimbursementService;
  const transaction = {
    user: {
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
    $transaction: vi.fn(
      async (callback: (tx: typeof transaction) => Promise<unknown>) =>
        callback(transaction),
    ),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    transaction.reimbursement.findUnique.mockResolvedValue({
      amountCents: null,
      receiptDate: null,
      cnpj: null,
      category: null,
      status: ReimbursementStatus.PENDING_APPROVAL,
      companyId: "company-id",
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
      }),
    });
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
    ).rejects.toMatchObject<Partial<Problem>>({
      code: "forbidden",
    });

    expect(transaction.reimbursement.updateMany).not.toHaveBeenCalled();
    expect(transaction.decision.create).not.toHaveBeenCalled();
  });
});
