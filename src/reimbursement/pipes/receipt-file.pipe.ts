import { FileTypeValidator, ParseFilePipe } from '@nestjs/common';

export const RECEIPT_FILE_MAX_BYTES = 5 * 1024 * 1024;

export const RECEIPT_FILE_TYPES = /^(image\/(jpeg|png|webp)|application\/pdf)$/;

export const receiptFilePipe = new ParseFilePipe({
  validators: [
    new FileTypeValidator({
      fileType: RECEIPT_FILE_TYPES,
      overrideMimeType: true,
      errorMessage: 'The receipt must be a JPEG, PNG, WebP or PDF file',
    }),
  ],
});
