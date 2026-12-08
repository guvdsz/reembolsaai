import { openai } from "@ai-sdk/openai";
import { Module } from "@nestjs/common";
import { PrismaModule } from "../prisma/prsima.module.js";
import {
  RECEIPT_EXTRACTION_MODEL,
  RECEIPT_EXTRACTION_MODEL_ID,
} from "./llm.constants.js";
import { LlmService } from "./llm.service.js";

@Module({
  imports: [PrismaModule],
  providers: [
    LlmService,
    {
      provide: RECEIPT_EXTRACTION_MODEL,
      useFactory: () => openai(RECEIPT_EXTRACTION_MODEL_ID),
    },
  ],
  exports: [LlmService],
})
export class LlmModule {}
