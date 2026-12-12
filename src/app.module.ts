import { Module, StandardSchemaValidationPipe } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_FILTER, APP_PIPE } from "@nestjs/core";
import { z } from "zod";
import { AuthModule } from "./auth/auth.module.js";
import { ReimbursementModule } from "./reimbursement/reimbursement.module.js";
import { LlmModule } from "./llm/llm.module.js";
import { Problem, ProblemFilter } from "./common/filters/problem.filter.js";
import { StorageModule } from "./storage/storage.module.js";
import { CompanyModule } from "./company/company.module.js";
import { RateLimitModule } from "./rate-limit/rate-limit.module.js";
import "./common/zod-locale.js";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: z.object({
        NODE_ENV: z
          .enum(["development", "production", "test"])
          .default("development"),
        DATABASE_URL: z.string(),
        AI_GATEWAY_API_KEY: z.string().trim().min(1),
        AI_MODEL: z.string().trim().min(1),
        LLM_TIMEOUT_MS: z.coerce.number().int().positive(),
        EVAL_INPUT_PRICE_USD_PER_MILLION_TOKENS: z.coerce.number().positive(),
        EVAL_OUTPUT_PRICE_USD_PER_MILLION_TOKENS: z.coerce.number().positive(),
      }),
    }),
    AuthModule,
    RateLimitModule,
    ReimbursementModule,
    LlmModule,
    StorageModule,
    CompanyModule,
  ],
  controllers: [],
  providers: [
    { provide: APP_FILTER, useClass: ProblemFilter },
    {
      provide: APP_PIPE,
      useValue: new StandardSchemaValidationPipe({
        exceptionFactory: (issues) =>
          new Problem("validation", "Os dados enviados são inválidos.", {
            fields: issues.map((issue) => ({
              field: (issue.path ?? [])
                .map((s) => String(typeof s === "object" ? s.key : s))
                .join("."),
              message: issue.message,
            })),
          }),
      }),
    },
  ],
})
export class AppModule {}
