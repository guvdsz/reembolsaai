import { Module } from '@nestjs/common';
import { LlmModule } from '../llm/llm.module.js';
import { ReimbursementController } from './reimbursement.controller.js';
import { ReimbursementService } from './reimbursement.service.js';

@Module({
  controllers: [ReimbursementController],
  providers: [ReimbursementService],
  imports: [LlmModule],
})
export class ReimbursementModule {}
