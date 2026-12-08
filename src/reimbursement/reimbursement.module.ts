import { Module } from "@nestjs/common";
import { LlmModule } from "../llm/llm.module.js";
import { PrismaModule } from "../prisma/prsima.module.js";
import { StorageModule } from "../storage/storage.module.js";
import { ReimbursementController } from "./reimbursement.controller.js";
import { ReimbursementService } from "./reimbursement.service.js";

@Module({
  controllers: [ReimbursementController],
  providers: [ReimbursementService],
  imports: [LlmModule, PrismaModule, StorageModule],
})
export class ReimbursementModule {}
