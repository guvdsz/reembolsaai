import { Test, TestingModule } from "@nestjs/testing";
import { LlmService } from "./llm.service.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { RECEIPT_EXTRACTION_MODEL } from "./llm.constants.js";
import type { ReceiptExtraction } from "./dto/receipt-extraction.dto.js";

const mocks = vi.hoisted(() => ({
  generateText: vi.fn(),
  isNoObjectGeneratedError: vi.fn(),
}));

vi.mock("ai", () => ({
  generateText: mocks.generateText,
  NoObjectGeneratedError: { isInstance: mocks.isNoObjectGeneratedError },
  Output: { object: vi.fn((options) => options) },
}));

describe("LlmService", () => {
  let service: LlmService;
  const prisma = {
    llmCall: {
      create: vi.fn(),
    },
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    mocks.isNoObjectGeneratedError.mockReturnValue(false);
    mocks.generateText.mockResolvedValue({
      output: {
        recommendation: "APPROVE",
        reason: "The receipt meets the approval criteria.",
        category: "MEALS",
      },
      usage: undefined,
    });
    prisma.llmCall.create.mockResolvedValue({});

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LlmService,
        { provide: PrismaService, useValue: prisma },
        { provide: RECEIPT_EXTRACTION_MODEL, useValue: {} },
      ],
    }).compile();

    service = module.get<LlmService>(LlmService);
  });

  it.each([
    ["recipient CPF/CNPJ", "taxId"],
    ["total amount", "total"],
    ["issue date", "issuedAt"],
  ])(
    "forces REVIEW when the receipt is missing its %s",
    async (field, missingField) => {
      const result = await service.recommendReceipt({
        receiptExtraction: {
          recipient: {
            taxId: missingField === "taxId" ? null : "12345678901",
          },
          totals: { total: missingField === "total" ? null : 42 },
          document: {
            issuedAt: missingField === "issuedAt" ? null : "2026-03-04",
          },
        } as ReceiptExtraction,
        budgetContext: { receiptAmountCents: 4200, categoryBudgets: [] },
        companyId: "company-id",
        reimbursementId: "reimbursement-id",
      });

      expect(result).toMatchObject({
        recommendation: "REVIEW",
        reason: expect.stringContaining(field),
        category: "MEALS",
      });
    },
  );

  it("uses the model recommendation when required receipt data is present", async () => {
    const result = await service.recommendReceipt({
      receiptExtraction: {
        recipient: { taxId: "12345678901" },
        totals: { total: 42 },
        document: { issuedAt: "2026-03-04" },
      } as ReceiptExtraction,
      budgetContext: { receiptAmountCents: 4200, categoryBudgets: [] },
      companyId: "company-id",
      reimbursementId: "reimbursement-id",
    });

    expect(result.recommendation).toBe("APPROVE");
  });

  it("automatically rejects an over-budget category when exceeding is disabled", async () => {
    const result = await service.recommendReceipt({
      receiptExtraction: {
        recipient: { taxId: "12345678901" },
        totals: { total: 75 },
        document: { issuedAt: "2026-03-04" },
      } as ReceiptExtraction,
      budgetContext: {
        receiptAmountCents: 7500,
        categoryBudgets: [
          {
            categoryCode: "MEALS",
            maxAmountCents: 5000,
            allowExceed: false,
          },
        ],
      },
      companyId: "company-id",
      reimbursementId: "reimbursement-id",
    });

    expect(result).toMatchObject({
      recommendation: "REJECT",
      reason: expect.stringContaining("5000 cents"),
    });
  });

  it("keeps the model recommendation when exceeding the limit is allowed", async () => {
    const result = await service.recommendReceipt({
      receiptExtraction: {
        recipient: { taxId: "12345678901" },
        totals: { total: 75 },
        document: { issuedAt: "2026-03-04" },
      } as ReceiptExtraction,
      budgetContext: {
        receiptAmountCents: 7500,
        categoryBudgets: [
          {
            categoryCode: "MEALS",
            maxAmountCents: 5000,
            allowExceed: true,
          },
        ],
      },
      companyId: "company-id",
      reimbursementId: "reimbursement-id",
    });

    expect(result.recommendation).toBe("APPROVE");
  });

  it("does not reject when the receipt amount is exactly at the limit", async () => {
    const result = await service.recommendReceipt({
      receiptExtraction: {
        recipient: { taxId: "12345678901" },
        totals: { total: 50 },
        document: { issuedAt: "2026-03-04" },
      } as ReceiptExtraction,
      budgetContext: {
        receiptAmountCents: 5000,
        categoryBudgets: [
          {
            categoryCode: "MEALS",
            maxAmountCents: 5000,
            allowExceed: false,
          },
        ],
      },
      companyId: "company-id",
      reimbursementId: "reimbursement-id",
    });

    expect(result.recommendation).toBe("APPROVE");
  });
});
