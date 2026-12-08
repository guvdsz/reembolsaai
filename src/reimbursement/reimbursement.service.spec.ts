import { Test, TestingModule } from "@nestjs/testing";
import { ReimbursementStatus } from "../prisma/generated/enums.js";
import { PrismaService } from "../prisma/prisma.service.js";
import type { ReceiptExtraction } from "../llm/dto/receipt-extraction.dto.js";
import { ReimbursementService } from "./reimbursement.service.js";

describe("ReimbursementService", () => {
  let service: ReimbursementService;
  const transaction = {
    reimbursement: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    aiProposal: {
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
    });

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
});
