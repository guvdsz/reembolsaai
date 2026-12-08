import { Module } from "@nestjs/common";
import { supabaseProvider } from "./providers/supabase.provider.js";
import { StorageService } from "./storage.service.js";

@Module({
  controllers: [],
  providers: [supabaseProvider, StorageService],
  exports: [StorageService],
})
export class StorageModule {}
