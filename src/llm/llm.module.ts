import { Module } from "@nestjs/common";
import { PrismaModule } from "../prisma/prsima.module.js";
import { LlmService } from "./llm.service.js";

@Module({
  imports: [PrismaModule],
  providers: [LlmService],
  exports: [LlmService],
})
export class LlmModule {}
