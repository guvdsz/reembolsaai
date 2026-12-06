import { FileTypeValidator, ParseFilePipe } from '@nestjs/common';
import { Problem } from '../../common/filters/problem.filter.js';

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
  // The pipe reports a missing file and a wrong type through the same factory.
  exceptionFactory: (message) =>
    message === 'File is required'
      ? new Problem('validation', message, {
          fields: [{ field: 'file', message }],
        })
      : new Problem('unsupported-type', message),
});
