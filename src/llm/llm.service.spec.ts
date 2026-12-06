import { readFileSync } from 'node:fs';
import { Test } from '@nestjs/testing';
import { MockLanguageModelV4 } from 'ai/test';
import { PrismaService } from '../prisma/prisma.service.js';
import { RECEIPT_EXTRACTION_MODEL } from './llm.constants.js';
import { LlmService } from './llm.service.js';
import { RECEIPT_EXTRACTION_PROMPT } from './prompts/receipt-extraction.prompt.js';

const [{ id: _id, expected: _expected, ...receipt }] = JSON.parse(
  readFileSync(new URL('./data/ground-truth.json', import.meta.url), 'utf8'),
);

const usage = {
  inputTokens: {
    total: 1200,
    noCache: 1200,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: { total: 340, text: 340, reasoning: undefined },
};

const reply = (text: string) => async () => ({
  content: [{ type: 'text' as const, text }],
  finishReason: { unified: 'stop' as const, raw: undefined },
  usage,
  warnings: [],
});

const input = {
  file: { data: new Uint8Array([1, 2, 3]), mediaType: 'image/jpeg' },
  companyId: 'company-1',
  reimbursementId: 'reimbursement-1',
};

async function setup(doGenerate: MockLanguageModelV4['doGenerate']) {
  const model = new MockLanguageModelV4({ doGenerate });
  const create = vi.fn().mockResolvedValue({});
  const module = await Test.createTestingModule({
    providers: [
      LlmService,
      { provide: RECEIPT_EXTRACTION_MODEL, useValue: model },
      { provide: PrismaService, useValue: { llmCall: { create } } },
    ],
  }).compile();
  module.useLogger(false);
  return { service: module.get(LlmService), model, create };
}

describe('LlmService', () => {
  describe('extractReceipt', () => {
    it('returns the receipt the model extracted', async () => {
      const { service } = await setup(reply(JSON.stringify(receipt)));

      await expect(service.extractReceipt(input)).resolves.toEqual(receipt);
    });

    it('sends the prompt as a system message and the file as a user file part', async () => {
      const { service, model } = await setup(reply(JSON.stringify(receipt)));

      await service.extractReceipt(input);

      const { prompt, responseFormat } = model.doGenerateCalls[0];
      expect(prompt[0]).toMatchObject({
        role: 'system',
        content: RECEIPT_EXTRACTION_PROMPT,
      });
      expect(prompt[1]).toMatchObject({
        role: 'user',
        content: [{ type: 'file', mediaType: 'image/jpeg' }],
      });
      expect(responseFormat).toMatchObject({ type: 'json' });
    });

    it('records a successful call with its tokens and duration', async () => {
      const { service, create } = await setup(reply(JSON.stringify(receipt)));

      await service.extractReceipt(input);

      expect(create).toHaveBeenCalledExactlyOnceWith({
        data: {
          companyId: 'company-1',
          reimbursementId: 'reimbursement-1',
          type: 'EXTRACTION',
          success: true,
          inputTokens: 1200,
          outputTokens: 340,
          durationMs: expect.any(Number),
        },
      });
    });

    it('records a failed call and rethrows when the output does not match the schema', async () => {
      const { service, create } = await setup(reply('{"type":"NFC-e"}'));

      await expect(service.extractReceipt(input)).rejects.toThrow();

      expect(create).toHaveBeenCalledExactlyOnceWith({
        data: expect.objectContaining({
          success: false,
          inputTokens: 1200,
          outputTokens: 340,
        }),
      });
    });

    it('records a failed call without tokens when the provider fails', async () => {
      const { service, create } = await setup(async () => {
        throw new Error('provider down');
      });

      await expect(service.extractReceipt(input)).rejects.toThrow(
        'provider down',
      );

      expect(create).toHaveBeenCalledExactlyOnceWith({
        data: expect.objectContaining({
          success: false,
          inputTokens: null,
          outputTokens: null,
        }),
      });
    });

    it('does not record the call when no reimbursement is given', async () => {
      const { service, create } = await setup(reply(JSON.stringify(receipt)));

      await service.extractReceipt({ file: input.file });

      expect(create).not.toHaveBeenCalled();
    });

    it('still returns the receipt when the call cannot be recorded', async () => {
      const { service, create } = await setup(reply(JSON.stringify(receipt)));
      create.mockRejectedValue(new Error('database down'));

      await expect(service.extractReceipt(input)).resolves.toEqual(receipt);
    });
  });
});
