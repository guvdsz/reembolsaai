import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { CurrentUser } from "../common/decorators/current-user.decorator.js";
import { Roles } from "../common/decorators/roles.decorator.js";
import { LlmService } from "../llm/llm.service.js";
import { Role } from "../prisma/generated/enums.js";
import { StorageService } from "../storage/storage.service.js";
import {
  createDecisionDtoSchema,
  type CreateDecisionDto,
} from "./dto/create-decision.dto.js";
import {
  getReimbursementsQuerySchema,
  type GetReimbursementsQuery,
} from "./dto/get-reimbursements.dto.js";
import {
  RECEIPT_FILE_MAX_BYTES,
  receiptFilePipe,
} from "./pipes/receipt-file.pipe.js";
import { BudgetService } from "./budget.service.js";
import { ReimbursementService } from "./reimbursement.service.js";
import { Reimbursement } from "../prisma/generated/client.js";
import { createHash } from "crypto";

@Controller("reimbursements")
export class ReimbursementController {
  constructor(
    private readonly llmService: LlmService,
    private readonly storageService: StorageService,
    private readonly reimbursementService: ReimbursementService,
    private readonly budgetService: BudgetService,
  ) {}

  @Get()
  getReimbursements(
    @CurrentUser("id") userId: string,
    @Query({ schema: getReimbursementsQuerySchema })
    query: GetReimbursementsQuery,
  ) {
    return this.reimbursementService.getReimbursements({
      userId,
      offset: query.offset,
      limit: query.limit,
    });
  }

  @Roles([Role.EMPLOYEE])
  @Post()
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { fileSize: RECEIPT_FILE_MAX_BYTES, files: 1 },
    }),
  )
  async createReimbursement(
    @UploadedFile(receiptFilePipe) file: Express.Multer.File,
    @CurrentUser("id") employeeId: string,
  ): Promise<Reimbursement> {
    const sha256 = createHash("sha256").update(file.buffer).digest("hex");

    await this.reimbursementService.ensureReceiptIsNotDuplicate(
      sha256,
      employeeId,
    );

    const storedFile = await this.storageService.uploadImage(file, "receipts");
    const reimbursement = await this.reimbursementService.createReimbursement({
      employeeId,
      filePath: storedFile.path,
      fileMime: file.mimetype,
      fileSha256: sha256,
    });

    const receiptExtraction = await this.llmService.extractReceipt({
      file: {
        data: file.buffer,
        mediaType: file.mimetype,
        filename: file.originalname,
      },
      companyId: reimbursement.companyId,
      reimbursementId: reimbursement.id,
    });

    const receiptAmountCents =
      receiptExtraction.totals.total === null
        ? null
        : Math.round(receiptExtraction.totals.total * 100);
    const budgetContext = await this.budgetService.getReceiptBudgetContext(
      reimbursement.companyId,
      receiptAmountCents,
    );

    const decision = await this.llmService.recommendReceipt({
      receiptExtraction,
      budgetContext,
      companyId: reimbursement.companyId,
      reimbursementId: reimbursement.id,
    });

    return await this.reimbursementService.applyReceiptAnalysis({
      reimbursementId: reimbursement.id,
      receiptExtraction,
      decision,
    });
  }

  @Roles([Role.MANAGER])
  @Post(":reimbursementId/decision")
  createDecision(
    @Param("reimbursementId") reimbursementId: string,
    @Body({ schema: createDecisionDtoSchema }) input: CreateDecisionDto,
    @CurrentUser("id") managerId: string,
  ) {
    return this.reimbursementService.createDecision({
      reimbursementId,
      managerId,
      ...input,
    });
  }
}
