import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { z } from 'zod';
import { AuthModule } from './auth/auth.module.js';
import { ExtractionModule } from './extraction/extraction.module.js';
import { ReimbursementModule } from './reimbursement/reimbursement.module.js';
import { LlmModule } from './llm/llm.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: z.object({
        NODE_ENV: z
          .enum(['development', 'production', 'test'])
          .default('development'),
        DATABASE_URL: z.string(),
      }),
    }),
    AuthModule,
    ExtractionModule,
    ReimbursementModule,
    LlmModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
