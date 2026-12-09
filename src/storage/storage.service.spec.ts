import { Test, TestingModule } from "@nestjs/testing";
import { ConfigService } from "@nestjs/config";
import { SUPABASE_CLIENT } from "./providers/supabase.provider.js";
import { StorageService } from "./storage.service.js";

describe("StorageService", () => {
  let service: StorageService;
  const bucket = {
    upload: vi.fn(),
  };
  const supabase = {
    storage: {
      from: vi.fn().mockReturnValue(bucket),
    },
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    bucket.upload.mockResolvedValue({ error: null });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StorageService,
        { provide: SUPABASE_CLIENT, useValue: supabase },
        {
          provide: ConfigService,
          useValue: { getOrThrow: vi.fn().mockReturnValue("receipts") },
        },
      ],
    }).compile();

    service = module.get<StorageService>(StorageService);
  });

  it("should be defined", () => {
    expect(service).toBeDefined();
  });

  it("uploads a receipt to the configured bucket", async () => {
    const file = {
      buffer: Buffer.from("receipt"),
      mimetype: "image/jpeg",
    } as Express.Multer.File;

    const result = await service.uploadImage(file, "receipts");

    expect(supabase.storage.from).toHaveBeenCalledWith("receipts");
    expect(bucket.upload).toHaveBeenCalledWith(
      expect.stringMatching(/^receipts\/.+\.jpg$/),
      file.buffer,
      { contentType: "image/jpeg", upsert: false },
    );
    expect(result.path).toMatch(/^receipts\/.+\.jpg$/);
  });
});
