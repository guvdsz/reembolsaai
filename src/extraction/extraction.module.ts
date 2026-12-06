import { Module } from '@nestjs/common';
import { ExtractionService } from './extraction.service.js';

@Module({
  providers: [ExtractionService]
})
export class ExtractionModule {}
