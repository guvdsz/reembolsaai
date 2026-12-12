import { Test, TestingModule } from "@nestjs/testing";
import { ConfigService } from "@nestjs/config";
import { LlmService } from "./llm.service.js";
import { PrismaService } from "../prisma/prisma.service.js";
import type { ReceiptExtraction } from "./dto/receipt-extraction.dto.js";

const mocks = vi.hoisted(() => ({
  generateText: vi.fn(),
  anthropic: vi.fn(() => (modelId: string) => ({ modelId })),
  isNoObjectGeneratedError: vi.fn(),
}));

const recommendationOutput = {
  recommendation: "APROVAR",
  reason: "O comprovante atende aos critérios para aprovação.",
  category: "REFEICOES",
};

const modelResult = (
  output: unknown,
  usage?: { inputTokens: number; outputTokens: number },
) => ({
  output,
  usage,
});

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

vi.mock("@ai-sdk/anthropic", () => ({
  createAnthropic: mocks.anthropic,
}));

describe("LlmService", () => {
  let service: LlmService;
  const prisma = {
    company: {
      findUnique: vi.fn(),
    },
    llmCall: {
      create: vi.fn(),
      aggregate: vi.fn(),
    },
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.stubEnv("AI_GATEWAY_API_KEY", "test-anthropic-api-key");
    mocks.isNoObjectGeneratedError.mockReturnValue(false);
    mocks.generateText.mockResolvedValue(modelResult(recommendationOutput));

    prisma.company.findUnique.mockResolvedValue({
      aiMonthlyBudgetCents: 100,
    });
    prisma.llmCall.create.mockResolvedValue({});
    prisma.llmCall.aggregate.mockResolvedValue({
      _sum: { costCents: 0 },
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LlmService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: ConfigService,
          useValue: {
            getOrThrow: vi.fn((key: string) => {
              const values: Record<string, number | string> = {
                LLM_TIMEOUT_MS: 30_000,
                AI_MODEL: "claude-sonnet-4-5",
                EVAL_INPUT_PRICE_USD_PER_MILLION_TOKENS: 0.4,
                EVAL_OUTPUT_PRICE_USD_PER_MILLION_TOKENS: 0.8,
              };
              return values[key];
            }),
          },
        },
      ],
    }).compile();

    service = module.get<LlmService>(LlmService);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("blocks a model call when the company has reached its monthly budget", async () => {
    prisma.llmCall.aggregate.mockResolvedValue({
      _sum: { costCents: 100 },
    });

    await expect(
      service.recommendReceipt({
        receiptExtraction: createReceiptExtraction(),
        budgetContext: { receiptAmountCents: 4200, categoryBudgets: [] },
        companyId: "company-id",
        reimbursementId: "reimbursement-id",
      }),
    ).rejects.toMatchObject({
      code: "ai-monthly-limit",
      message: "O limite mensal de gastos com IA desta empresa foi atingido.",
    });

    expect(mocks.generateText).not.toHaveBeenCalled();
    expect(prisma.llmCall.create).not.toHaveBeenCalled();
  });

  it("blocks receipt extraction when the company has reached its monthly budget", async () => {
    prisma.llmCall.aggregate.mockResolvedValue({
      _sum: { costCents: 100 },
    });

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
    ).rejects.toMatchObject({ code: "ai-monthly-limit" });

    expect(mocks.generateText).not.toHaveBeenCalled();
    expect(prisma.llmCall.create).not.toHaveBeenCalled();
  });

  it("records usage when extracted JSON does not match the receipt schema", async () => {
    const error = Object.assign(new Error("No object generated."), {
      usage: { inputTokens: 10, outputTokens: 5 },
    });
    mocks.isNoObjectGeneratedError.mockReturnValueOnce(true);
    mocks.generateText.mockRejectedValueOnce(error);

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

    expect(prisma.llmCall.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        success: false,
        inputTokens: 10,
        outputTokens: 5,
      }),
    });
  });

  it("counts usage only from the current UTC month", async () => {
    await service.recommendReceipt({
      receiptExtraction: createReceiptExtraction(),
      budgetContext: { receiptAmountCents: 4200, categoryBudgets: [] },
      companyId: "company-id",
      reimbursementId: "reimbursement-id",
    });

    const now = new Date();
    expect(prisma.llmCall.aggregate).toHaveBeenCalledWith({
      where: {
        companyId: "company-id",
        createdAt: {
          gte: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
          lt: new Date(
            Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1),
          ),
        },
      },
      _sum: { costCents: true },
    });
  });

  it("records the estimated usage cost rounded up to whole cents", async () => {
    mocks.generateText.mockResolvedValueOnce(
      modelResult(recommendationOutput, {
        inputTokens: 50_000,
        outputTokens: 50_000,
      }),
    );

    await service.recommendReceipt({
      receiptExtraction: createReceiptExtraction(),
      budgetContext: { receiptAmountCents: 4200, categoryBudgets: [] },
      companyId: "company-id",
      reimbursementId: "reimbursement-id",
    });

    expect(prisma.llmCall.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ costCents: 6 }),
    });
  });

  it("forces REVISAR when issuer CNPJ is missing and the model approves", async () => {
    const result = await service.recommendReceipt({
      receiptExtraction: createReceiptExtraction({ issuerCnpj: null }),
      budgetContext: { receiptAmountCents: 4200, categoryBudgets: [] },
      companyId: "company-id",
      reimbursementId: "reimbursement-id",
    });

    expect(result).toMatchObject({
      recommendation: "REVISAR",
      reason: expect.stringContaining("CNPJ do emissor não informado"),
    });
    expect(result.reason).toContain(
      "O comprovante atende aos critérios para aprovação.",
    );
  });

  it("forces REVISAR when issuer CNPJ check digits are invalid", async () => {
    const result = await service.recommendReceipt({
      receiptExtraction: createReceiptExtraction({
        issuerCnpj: "70.518.246/0001-65",
      }),
      budgetContext: { receiptAmountCents: 4200, categoryBudgets: [] },
      companyId: "company-id",
      reimbursementId: "reimbursement-id",
    });

    expect(result.recommendation).toBe("REVISAR");
    expect(result.reason).toContain(
      "CNPJ do emissor tem dígitos verificadores inválidos",
    );
  });

  it("forces REVISAR when a fiscal access key has an invalid check digit", async () => {
    const result = await service.recommendReceipt({
      receiptExtraction: createReceiptExtraction({
        type: "NFC-e",
        accessKey: "35260331840276000101590001845260482133177254",
      }),
      budgetContext: { receiptAmountCents: 4200, categoryBudgets: [] },
      companyId: "company-id",
      reimbursementId: "reimbursement-id",
    });

    expect(result.recommendation).toBe("REVISAR");
    expect(result.reason).toContain("chave de acesso fiscal inválida");
  });

  it("forces REVISAR when a fiscal access key is missing", async () => {
    const result = await service.recommendReceipt({
      receiptExtraction: createReceiptExtraction({ type: "NFC-e" }),
      budgetContext: { receiptAmountCents: 4200, categoryBudgets: [] },
      companyId: "company-id",
      reimbursementId: "reimbursement-id",
    });

    expect(result.recommendation).toBe("REVISAR");
    expect(result.reason).toContain("chave de acesso fiscal não informada");
  });

  it("keeps APROVAR when the fiscal CNPJ and access key are valid", async () => {
    const result = await service.recommendReceipt({
      receiptExtraction: createReceiptExtraction({
        type: "NFC-e",
        accessKey: "35260331840276000101590001845260482133177255",
      }),
      budgetContext: { receiptAmountCents: 4200, categoryBudgets: [] },
      companyId: "company-id",
      reimbursementId: "reimbursement-id",
    });

    expect(result.recommendation).toBe("APROVAR");
  });

  it("does not turn a model REJEITAR into REVISAR when approval fields are missing", async () => {
    mocks.generateText.mockResolvedValueOnce(
      modelResult({
        recommendation: "REJEITAR",
        reason: "O comprovante contém um item não reembolsável.",
        category: "REFEICOES",
      }),
    );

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

    expect(result.recommendation).toBe("REJEITAR");
    expect(result.reason).toContain(
      "O comprovante contém um item não reembolsável.",
    );
  });

  it.each([
    ["valor total", { total: null }, "valor total não informado"],
    ["data de emissão", { issuedAt: null }, "data de emissão não informada"],
  ])(
    "forces REVISAR when the %s is missing and the model approves",
    async (field, missingField, expectedReason) => {
      const result = await service.recommendReceipt({
        receiptExtraction: createReceiptExtraction(missingField),
        budgetContext: { receiptAmountCents: 4200, categoryBudgets: [] },
        companyId: "company-id",
        reimbursementId: "reimbursement-id",
      });

      expect(result.recommendation).toBe("REVISAR");
      expect(result.reason).toContain(expectedReason);
    },
  );

  it("uses the model recommendation when required receipt data is present", async () => {
    const result = await service.recommendReceipt({
      receiptExtraction: createReceiptExtraction(),
      budgetContext: { receiptAmountCents: 4200, categoryBudgets: [] },
      companyId: "company-id",
      reimbursementId: "reimbursement-id",
    });

    expect(result.recommendation).toBe("APROVAR");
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
    ).rejects.toMatchObject({
      code: "ai-failure",
      message: "A IA não conseguiu processar o comprovante de despesa.",
    });

    expect(mocks.generateText).toHaveBeenCalledWith(
      expect.objectContaining({
        model: { modelId: "claude-sonnet-4-5" },
        timeout: 30_000,
        output: expect.objectContaining({ schema: expect.any(Object) }),
      }),
    );
    expect(mocks.anthropic).toHaveBeenCalledWith({
      apiKey: "test-anthropic-api-key",
    });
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
    ).rejects.toMatchObject({
      code: "ai-failure",
      message: "A IA não conseguiu recomendar uma decisão para o reembolso.",
    });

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
            categoryCode: "REFEICOES",
            maxAmountCents: 5000,
            allowExceed: false,
          },
        ],
      },
      companyId: "company-id",
      reimbursementId: "reimbursement-id",
    });

    expect(result).toMatchObject({
      recommendation: "REJEITAR",
    });
    expect(result.reason).toContain("R$");
    expect(result.reason).toContain("75,00");
    expect(result.reason).toContain("50,00");
    expect(result.reason).toContain(
      "O comprovante atende aos critérios para aprovação.",
    );
  });

  it("keeps the model recommendation when exceeding the limit is allowed", async () => {
    const result = await service.recommendReceipt({
      receiptExtraction: createReceiptExtraction({ total: 75 }),
      budgetContext: {
        receiptAmountCents: 7500,
        categoryBudgets: [
          {
            categoryCode: "REFEICOES",
            maxAmountCents: 5000,
            allowExceed: true,
          },
        ],
      },
      companyId: "company-id",
      reimbursementId: "reimbursement-id",
    });

    expect(result.recommendation).toBe("APROVAR");
  });

  it("does not reject when the receipt amount is exactly at the limit", async () => {
    const result = await service.recommendReceipt({
      receiptExtraction: createReceiptExtraction({ total: 50 }),
      budgetContext: {
        receiptAmountCents: 5000,
        categoryBudgets: [
          {
            categoryCode: "REFEICOES",
            maxAmountCents: 5000,
            allowExceed: false,
          },
        ],
      },
      companyId: "company-id",
      reimbursementId: "reimbursement-id",
    });

    expect(result.recommendation).toBe("APROVAR");
  });
});
