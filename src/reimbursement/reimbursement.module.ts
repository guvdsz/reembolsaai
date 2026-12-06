import { Module } from '@nestjs/common';
import { ReimbursementController } from './reimbursement.controller.js';
import { ReimbursementService } from './reimbursement.service.js';

@Module({
  controllers: [ReimbursementController],
  providers: [ReimbursementService],
  imports: [],
})
export class ReimbursementModule {}
