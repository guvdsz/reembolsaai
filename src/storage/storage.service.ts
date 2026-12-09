import {
  Inject,
  Injectable,
  InternalServerErrorException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { SUPABASE_CLIENT } from "./providers/supabase.provider.js";

const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

@Injectable()
export class StorageService {
  private readonly bucket: string;

  constructor(
    @Inject(SUPABASE_CLIENT) private readonly supabase: SupabaseClient,
    config: ConfigService,
  ) {
    this.bucket = config.getOrThrow<string>("SUPABASE_BUCKET");
  }

  async uploadImage(file: Express.Multer.File, folder = "uploads") {
    const ext = EXT_BY_MIME[file.mimetype] ?? "bin";
    const path = `${folder}/${randomUUID()}.${ext}`;

    const { error } = await this.supabase.storage
      .from(this.bucket)
      .upload(path, file.buffer, {
        contentType: file.mimetype,
        upsert: false,
      });

    if (error) {
      throw new InternalServerErrorException(
        `Falha no upload: ${error.message}`,
      );
    }
    return { path };
  }

  getPublicUrl(path: string, width?: number, height?: number) {
    const { data } = this.supabase.storage
      .from(this.bucket)
      .getPublicUrl(
        path,
        width || height ? { transform: { width, height } } : undefined,
      );
    return data.publicUrl;
  }

  async getSignedUrl(path: string, expiresInSeconds = 3600) {
    const { data, error } = await this.supabase.storage
      .from(this.bucket)
      .createSignedUrl(path, expiresInSeconds);

    if (error) {
      throw new InternalServerErrorException(
        `Falha ao assinar URL: ${error.message}`,
      );
    }
    return data.signedUrl;
  }

  async downloadFile(path: string): Promise<Buffer> {
    const { data, error } = await this.supabase.storage
      .from(this.bucket)
      .download(path);

    if (error) {
      throw new InternalServerErrorException(
        `Falha ao baixar arquivo: ${error.message}`,
      );
    }

    if (!data) {
      throw new InternalServerErrorException(
        "Falha ao baixar arquivo: arquivo não encontrado",
      );
    }

    return Buffer.from(await data.arrayBuffer());
  }

  async remove(paths: string[]) {
    const { error } = await this.supabase.storage
      .from(this.bucket)
      .remove(paths);
    if (error) {
      throw new InternalServerErrorException(
        `Falha ao remover: ${error.message}`,
      );
    }
  }
}
