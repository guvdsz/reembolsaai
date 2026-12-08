import { Test, TestingModule } from "@nestjs/testing";
import { ReimbursementStatus } from "../prisma/generated/enums.js";
import { BudgetService } from "./budget.service.js";
import { ReimbursementController } from "./reimbursement.controller.js";
import { ReimbursementService } from "./reimbursement.service.js";
import { LlmService } from "../llm/llm.service.js";
import type { ReceiptExtraction } from "../llm/dto/receipt-extraction.dto.js";
import { StorageService } from "../storage/storage.service.js";

describe("ReimbursementController", () => {
  let controller: ReimbursementController;
  const llmService = {
    extractReceipt: vi.fn(),
    recommendReceipt: vi.fn(),
  };
  const storageService = {
    uploadImage: vi.fn(),
  };
  const reimbursementService = {
    ensureReceiptIsNotDuplicate: vi.fn(),
    createReimbursement: vi.fn(),
    markProcessingError: vi.fn(),
    applyReceiptAnalysis: vi.fn(),
  };
  const budgetService = {
    getReceiptBudgetContext: vi.fn(),
  };

  const receiptFile = {
    buffer: Buffer.from("receipt"),
    mimetype: "image/jpeg",
    originalname: "receipt.jpg",
  } as Express.Multer.File;

  beforeEach(async () => {
    vi.clearAllMocks();
    storageService.uploadImage.mockResolvedValue({ path: "receipt-path" });
    reimbursementService.ensureReceiptIsNotDuplicate.mockResolvedValue(
      undefined,
    );
    reimbursementService.createReimbursement.mockResolvedValue({
      id: "reimbursement-id",
      companyId: "company-id",
      status: ReimbursementStatus.SUBMITTED,
    });
    reimbursementService.markProcessingError.mockResolvedValue(undefined);
    budgetService.getReceiptBudgetContext.mockResolvedValue({
      receiptAmountCents: null,
      categoryBudgets: [],
    });
    llmService.extractReceipt.mockResolvedValue({
      totals: { total: null },
      document: { issuedAt: null },
      issuer: { cnpj: null },
    } as ReceiptExtraction);

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ReimbursementController],
      providers: [
        { provide: LlmService, useValue: llmService },
        { provide: StorageService, useValue: storageService },
        { provide: ReimbursementService, useValue: reimbursementService },
        { provide: BudgetService, useValue: budgetService },
      ],
    }).compile();

    controller = module.get<ReimbursementController>(ReimbursementController);
  });

  it("marks extraction failures with the extraction error status", async () => {
    const error = new Error("Extraction failed");
    llmService.extractReceipt.mockRejectedValue(error);

    await expect(
      controller.createReimbursement(receiptFile, "employee-id"),
    ).rejects.toBe(error);

    expect(reimbursementService.markProcessingError).toHaveBeenCalledWith(
      "reimbursement-id",
      ReimbursementStatus.SUBMITTED,
      ReimbursementStatus.EXTRACTION_ERROR,
    );
    expect(llmService.recommendReceipt).not.toHaveBeenCalled();
  });

  it("marks recommendation failures with the recommendation error status", async () => {
    const error = new Error("Recommendation failed");
    llmService.recommendReceipt.mockRejectedValue(error);

    await expect(
      controller.createReimbursement(receiptFile, "employee-id"),
    ).rejects.toBe(error);

    expect(reimbursementService.markProcessingError).toHaveBeenCalledWith(
      "reimbursement-id",
      ReimbursementStatus.SUBMITTED,
      ReimbursementStatus.RECOMMENDATION_ERROR,
    );
    expect(reimbursementService.applyReceiptAnalysis).not.toHaveBeenCalled();
  });
});
