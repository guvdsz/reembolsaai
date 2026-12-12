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
import {
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { CurrentUser } from "../common/decorators/current-user.decorator.js";
import { Roles } from "../common/decorators/roles.decorator.js";
import { Role } from "../prisma/generated/enums.js";
import { RECEIPT_RATE_LIMIT } from "../rate-limit/rate-limit.module.js";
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
  processedReimbursementSchema,
  reimbursementListSchema,
} from "./dto/reimbursement-response.openapi.js";
import {
  RECEIPT_FILE_MAX_BYTES,
  receiptFilePipe,
} from "./pipes/receipt-file.pipe.js";
import {
  ReimbursementService,
  type ReimbursementWithRecommendation,
} from "./reimbursement.service.js";
import { createHash } from "crypto";

@ApiTags("Reembolsos")
@Controller("reimbursements")
export class ReimbursementController {
  constructor(
    private readonly storageService: StorageService,
    private readonly reimbursementService: ReimbursementService,
  ) {}

  @ApiOperation({
    summary:
      "Lista os reembolsos com a recomendação mais recente da IA e o motivo.",
  })
  @ApiOkResponse({ schema: reimbursementListSchema })
  @Get()
  getReimbursements(
    @CurrentUser("id") userId: string,
    @Query({ schema: getReimbursementsQuerySchema })
    query: GetReimbursementsQuery,
  ) {
    return this.reimbursementService.getReimbursements({
      userId,
      page: query.page,
      pageSize: query.pageSize,
    });
  }

  @ApiOperation({
    summary:
      "Envia um comprovante e devolve o reembolso com a recomendação da IA e o motivo.",
  })
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      required: ["file"],
      properties: { file: { type: "string", format: "binary" } },
    },
  })
  @ApiCreatedResponse({ schema: processedReimbursementSchema })
  @Throttle({ default: RECEIPT_RATE_LIMIT })
  @Roles([Role.FUNCIONARIO])
  @Post()
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { fileSize: RECEIPT_FILE_MAX_BYTES, files: 1 },
    }),
  )
  async createReimbursement(
    @UploadedFile(receiptFilePipe) file: Express.Multer.File,
    @CurrentUser("id") employeeId: string,
  ): Promise<ReimbursementWithRecommendation> {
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

    return this.reimbursementService.processReceipt(reimbursement, {
      data: file.buffer,
      mediaType: file.mimetype,
      filename: file.originalname,
    });
  }

  @ApiOperation({
    summary: "Reprocessa um comprovante cujo processamento falhou.",
  })
  @ApiCreatedResponse({ schema: processedReimbursementSchema })
  @Throttle({ default: RECEIPT_RATE_LIMIT })
  @Roles([Role.FUNCIONARIO])
  @Post(":reimbursementId/reprocess")
  async reprocessReimbursement(
    @Param("reimbursementId") reimbursementId: string,
    @CurrentUser("id") employeeId: string,
  ) {
    const candidate =
      await this.reimbursementService.getReimbursementForReprocessing({
        reimbursementId,
        employeeId,
      });
    const file = await this.storageService.downloadFile(candidate.filePath);
    const reimbursement =
      await this.reimbursementService.claimReimbursementForReprocessing({
        reimbursementId,
        employeeId,
      });

    return this.reimbursementService.processReceipt(reimbursement, {
      data: file,
      mediaType: reimbursement.fileMime,
      filename: reimbursement.filePath.split("/").at(-1) ?? reimbursementId,
    });
  }

  @ApiOperation({ summary: "Registra a decisão final do gestor." })
  @Roles([Role.GERENTE])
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
