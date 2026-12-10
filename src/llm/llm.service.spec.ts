import { Test, TestingModule } from "@nestjs/testing";
import { ConfigService } from "@nestjs/config";
import { LlmService } from "./llm.service.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { RECEIPT_EXTRACTION_MODEL } from "./llm.constants.js";
import type { ReceiptExtraction } from "./dto/receipt-extraction.dto.js";

const mocks = vi.hoisted(() => ({
  generateText: vi.fn(),
  isNoObjectGeneratedError: vi.fn(),
}));

const createReceiptExtraction = ({
  type = "NFS-e",
  taxId = "12345678901",
  total = 42,
  issuedAt = "2026-03-04",
  issuerCnpj = "31.840.276/0001-01",
  accessKey = null,
}: {
  type?: ReceiptExtraction["type"];
  taxId?: string | null;
  total?: number | null;
  issuedAt?: string | null;
  issuerCnpj?: string | null;
  accessKey?: string | null;
} = {}) =>
  ({
    type,
    recipient: { taxId },
    totals: { total },
    document: { issuedAt, accessKey },
    issuer: { cnpj: issuerCnpj },
  }) as ReceiptExtraction;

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
        {
          provide: ConfigService,
          useValue: { getOrThrow: vi.fn().mockReturnValue(30_000) },
        },
      ],
    }).compile();

    service = module.get<LlmService>(LlmService);
  });

  it("forces REVIEW when issuer CNPJ is missing and the model approves", async () => {
    const result = await service.recommendReceipt({
      receiptExtraction: createReceiptExtraction({ issuerCnpj: null }),
      budgetContext: { receiptAmountCents: 4200, categoryBudgets: [] },
      companyId: "company-id",
      reimbursementId: "reimbursement-id",
    });

    expect(result).toMatchObject({
      recommendation: "REVIEW",
      reason: expect.stringContaining("issuer CNPJ"),
    });
    expect(result.reason).toContain("The receipt meets the approval criteria.");
  });

  it("forces REVIEW when issuer CNPJ check digits are invalid", async () => {
    const result = await service.recommendReceipt({
      receiptExtraction: createReceiptExtraction({
        issuerCnpj: "70.518.246/0001-65",
      }),
      budgetContext: { receiptAmountCents: 4200, categoryBudgets: [] },
      companyId: "company-id",
      reimbursementId: "reimbursement-id",
    });

    expect(result.recommendation).toBe("REVIEW");
    expect(result.reason).toContain("issuer CNPJ has invalid check digits");
  });

  it("forces REVIEW when a fiscal access key has an invalid check digit", async () => {
    const result = await service.recommendReceipt({
      receiptExtraction: createReceiptExtraction({
        type: "NFC-e",
        accessKey: "35260331840276000101590001845260482133177254",
      }),
      budgetContext: { receiptAmountCents: 4200, categoryBudgets: [] },
      companyId: "company-id",
      reimbursementId: "reimbursement-id",
    });

    expect(result.recommendation).toBe("REVIEW");
    expect(result.reason).toContain("fiscal access key is invalid");
  });

  it("forces REVIEW when a fiscal access key is missing", async () => {
    const result = await service.recommendReceipt({
      receiptExtraction: createReceiptExtraction({ type: "NFC-e" }),
      budgetContext: { receiptAmountCents: 4200, categoryBudgets: [] },
      companyId: "company-id",
      reimbursementId: "reimbursement-id",
    });

    expect(result.recommendation).toBe("REVIEW");
    expect(result.reason).toContain("fiscal access key is missing");
  });

  it("keeps APPROVE when the fiscal CNPJ and access key are valid", async () => {
    const result = await service.recommendReceipt({
      receiptExtraction: createReceiptExtraction({
        type: "NFC-e",
        accessKey: "35260331840276000101590001845260482133177255",
      }),
      budgetContext: { receiptAmountCents: 4200, categoryBudgets: [] },
      companyId: "company-id",
      reimbursementId: "reimbursement-id",
    });

    expect(result.recommendation).toBe("APPROVE");
  });

  it("does not turn a model REJECT into REVIEW when approval fields are missing", async () => {
    mocks.generateText.mockResolvedValueOnce({
      output: {
        recommendation: "REJECT",
        reason: "The receipt contains a non-reimbursable item.",
        category: "MEALS",
      },
      usage: undefined,
    });

    const result = await service.recommendReceipt({
      receiptExtraction: createReceiptExtraction({
        issuerCnpj: null,
        total: null,
        issuedAt: null,
      }),
      budgetContext: { receiptAmountCents: 4200, categoryBudgets: [] },
      companyId: "company-id",
      reimbursementId: "reimbursement-id",
    });

    expect(result.recommendation).toBe("REJECT");
    expect(result.reason).toContain(
      "The receipt contains a non-reimbursable item.",
    );
  });

  it.each([
    ["total amount", { total: null }],
    ["issue date", { issuedAt: null }],
  ])(
    "forces REVIEW when the %s is missing and the model approves",
    async (field, missingField) => {
      const result = await service.recommendReceipt({
        receiptExtraction: createReceiptExtraction(missingField),
        budgetContext: { receiptAmountCents: 4200, categoryBudgets: [] },
        companyId: "company-id",
        reimbursementId: "reimbursement-id",
      });

      expect(result.recommendation).toBe("REVIEW");
      expect(result.reason).toContain(field);
    },
  );

  it("uses the model recommendation when required receipt data is present", async () => {
    const result = await service.recommendReceipt({
      receiptExtraction: createReceiptExtraction(),
      budgetContext: { receiptAmountCents: 4200, categoryBudgets: [] },
      companyId: "company-id",
      reimbursementId: "reimbursement-id",
    });

    expect(result.recommendation).toBe("APPROVE");
  });

  it("turns an extraction timeout into an ai-failure and records the failed call", async () => {
    mocks.generateText.mockRejectedValueOnce(
      new Error("The operation timed out"),
    );

    await expect(
      service.extractReceipt({
        file: {
          data: Buffer.from("receipt"),
          mediaType: "image/jpeg",
          filename: "receipt.jpg",
        },
        companyId: "company-id",
        reimbursementId: "reimbursement-id",
      }),
    ).rejects.toMatchObject({ code: "ai-failure" });

    expect(mocks.generateText).toHaveBeenCalledWith(
      expect.objectContaining({ timeout: 30_000 }),
    );
    expect(prisma.llmCall.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        success: false,
        reimbursementId: "reimbursement-id",
      }),
    });
  });

  it("turns a recommendation timeout into an ai-failure and records the failed call", async () => {
    mocks.generateText.mockRejectedValueOnce(
      new Error("The operation timed out"),
    );

    await expect(
      service.recommendReceipt({
        receiptExtraction: createReceiptExtraction(),
        budgetContext: { receiptAmountCents: 4200, categoryBudgets: [] },
        companyId: "company-id",
        reimbursementId: "reimbursement-id",
      }),
    ).rejects.toMatchObject({ code: "ai-failure" });

    expect(mocks.generateText).toHaveBeenCalledWith(
      expect.objectContaining({ timeout: 30_000 }),
    );
    expect(prisma.llmCall.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        success: false,
        reimbursementId: "reimbursement-id",
      }),
    });
  });

  it("automatically rejects an over-budget category when exceeding is disabled", async () => {
    const result = await service.recommendReceipt({
      receiptExtraction: createReceiptExtraction({ total: 75 }),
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
    });
    expect(result.reason).toContain("R$");
    expect(result.reason).toContain("75,00");
    expect(result.reason).toContain("50,00");
    expect(result.reason).toContain("The receipt meets the approval criteria.");
  });

  it("keeps the model recommendation when exceeding the limit is allowed", async () => {
    const result = await service.recommendReceipt({
      receiptExtraction: createReceiptExtraction({ total: 75 }),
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
      receiptExtraction: createReceiptExtraction({ total: 50 }),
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
