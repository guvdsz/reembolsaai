import { Controller, Post, UseInterceptors } from '@nestjs/common';
import { Roles } from '../common/decorators/roles.decorator.js';
import { FileInterceptor } from '@nestjs/platform-express';
import { Role } from '../prisma/generated/enums.js';

@Controller('reimbursements')
export class ReimbursementController {
  @Roles([Role.MANAGER])
  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    }),
  )
  async createReimbursement() {}
}
