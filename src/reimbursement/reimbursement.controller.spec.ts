import { Test, TestingModule } from "@nestjs/testing";
import { ReimbursementController } from "./reimbursement.controller.js";
import { ReimbursementService } from "./reimbursement.service.js";
import { StorageService } from "../storage/storage.service.js";

describe("ReimbursementController", () => {
  let controller: ReimbursementController;
  const storageService = {
    uploadImage: vi.fn(),
    downloadFile: vi.fn(),
  };
  const reimbursementService = {
    ensureReceiptIsNotDuplicate: vi.fn(),
    createReimbursement: vi.fn(),
    processReceipt: vi.fn(),
    getReimbursementForReprocessing: vi.fn(),
    claimReimbursementForReprocessing: vi.fn(),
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
      fileMime: "image/jpeg",
    });
    reimbursementService.processReceipt.mockResolvedValue({
      id: "reimbursement-id",
    });
    reimbursementService.getReimbursementForReprocessing.mockResolvedValue({
      filePath: "receipts/receipt.jpg",
    });
    reimbursementService.claimReimbursementForReprocessing.mockResolvedValue({
      id: "reimbursement-id",
      companyId: "company-id",
      filePath: "receipts/receipt.jpg",
      fileMime: "image/jpeg",
    });
    storageService.downloadFile.mockResolvedValue(Buffer.from("receipt"));

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ReimbursementController],
      providers: [
        { provide: StorageService, useValue: storageService },
        { provide: ReimbursementService, useValue: reimbursementService },
      ],
    }).compile();

    controller = module.get<ReimbursementController>(ReimbursementController);
  });

  it("delegates new receipt processing to the reimbursement service", async () => {
    const result = await controller.createReimbursement(
      receiptFile,
      "employee-id",
    );

    expect(result).toEqual({ id: "reimbursement-id" });
    expect(reimbursementService.processReceipt).toHaveBeenCalledWith(
      {
        id: "reimbursement-id",
        companyId: "company-id",
        fileMime: "image/jpeg",
      },
      {
        data: receiptFile.buffer,
        mediaType: "image/jpeg",
        filename: "receipt.jpg",
      },
    );
  });

  it("claims a reprocessable reimbursement before delegating its receipt", async () => {
    const file = Buffer.from("receipt");

    await controller.reprocessReimbursement("reimbursement-id", "employee-id");

    expect(
      reimbursementService.getReimbursementForReprocessing,
    ).toHaveBeenCalledWith({
      reimbursementId: "reimbursement-id",
      employeeId: "employee-id",
    });
    expect(storageService.downloadFile).toHaveBeenCalledWith(
      "receipts/receipt.jpg",
    );
    expect(
      reimbursementService.claimReimbursementForReprocessing,
    ).toHaveBeenCalledWith({
      reimbursementId: "reimbursement-id",
      employeeId: "employee-id",
    });
    expect(reimbursementService.processReceipt).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "reimbursement-id",
        fileMime: "image/jpeg",
      }),
      {
        data: file,
        mediaType: "image/jpeg",
        filename: "receipt.jpg",
      },
    );
  });
});
