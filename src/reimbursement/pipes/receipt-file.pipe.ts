import { FileTypeValidator, ParseFilePipe } from "@nestjs/common";
import { Problem } from "../../common/filters/problem.filter.js";

export const RECEIPT_FILE_MAX_BYTES = 5 * 1024 * 1024;

export const RECEIPT_FILE_TYPES = /^(image\/(jpeg|png|webp)|application\/pdf)$/;

export const receiptFilePipe = new ParseFilePipe({
  validators: [
    new FileTypeValidator({
      fileType: RECEIPT_FILE_TYPES,
      overrideMimeType: true,
      errorMessage: "O comprovante deve ser um arquivo JPEG, PNG, WebP ou PDF.",
    }),
  ],

  exceptionFactory: (message) => {
    if (message === "File is required") {
      const detail = "O comprovante é obrigatório.";
      return new Problem("validation", detail, {
        fields: [{ field: "file", message: detail }],
      });
    }

    return new Problem("unsupported-type", message);
  },
});
