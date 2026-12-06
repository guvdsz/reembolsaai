import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { LlmService } from '../llm/llm.service.js';
import { RECEIPT_FILE_MAX_BYTES } from './pipes/receipt-file.pipe.js';
import { ReimbursementController } from './reimbursement.controller.js';

// Smallest valid PNG: a 1x1 transparent pixel.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n');

describe('ReimbursementController', () => {
  let app: INestApplication;
  const extraction = { type: 'NFC-e', items: [] };
  const extractReceipt = vi.fn().mockResolvedValue(extraction);

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [ReimbursementController],
      providers: [{ provide: LlmService, useValue: { extractReceipt } }],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });

  afterAll(() => app.close());

  const upload = (content: Buffer, filename: string, contentType: string) =>
    request(app.getHttpServer())
      .post('/reimbursements')
      .attach('file', content, { filename, contentType });

  describe('POST /reimbursements', () => {
    it('returns what the model extracted from the file', async () => {
      await upload(PNG, 'receipt.png', 'image/png')
        .expect(201)
        .expect(extraction);
    });

    it('sends the file to the extraction with the type detected from its content', async () => {
      await upload(PNG, 'receipt.png', 'application/octet-stream');

      expect(extractReceipt).toHaveBeenLastCalledWith({
        file: {
          data: expect.any(Buffer),
          mediaType: 'image/png',
          filename: 'receipt.png',
        },
      });
    });

    it('accepts a PDF', async () => {
      await upload(PDF, 'receipt.pdf', 'application/pdf').expect(201);
    });

    it('rejects a request without a file', async () => {
      await request(app.getHttpServer()).post('/reimbursements').expect(400);
    });

    it('rejects a file whose content is not an accepted type, whatever it declares', async () => {
      await upload(Buffer.from('not an image'), 'receipt.png', 'image/png')
        .expect(400)
        .expect(({ body }) =>
          expect(body.message).toBe(
            'The receipt must be a JPEG, PNG, WebP or PDF file',
          ),
        );
    });

    it('rejects a file over the size limit', async () => {
      const big = Buffer.concat([PNG, Buffer.alloc(RECEIPT_FILE_MAX_BYTES)]);

      await upload(big, 'receipt.png', 'image/png').expect(413);
    });
  });
});
