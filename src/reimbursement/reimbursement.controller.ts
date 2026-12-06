import {
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Roles } from '../common/decorators/roles.decorator.js';
import type { ReceiptExtraction } from '../llm/dto/receipt-extraction.dto.js';
import { LlmService } from '../llm/llm.service.js';
import { Role } from '../prisma/generated/enums.js';
import {
  RECEIPT_FILE_MAX_BYTES,
  receiptFilePipe,
} from './pipes/receipt-file.pipe.js';

@Controller('reimbursements')
export class ReimbursementController {
  constructor(private readonly llmService: LlmService) {}

  @Roles([Role.MANAGER])
  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: RECEIPT_FILE_MAX_BYTES, files: 1 },
    }),
  )
  async createReimbursement(
    @UploadedFile(receiptFilePipe) file: Express.Multer.File,
  ): Promise<ReceiptExtraction> {
    return this.llmService.extractReceipt({
      file: {
        data: file.buffer,
        mediaType: file.mimetype,
        filename: file.originalname,
      },
    });
  }
}
