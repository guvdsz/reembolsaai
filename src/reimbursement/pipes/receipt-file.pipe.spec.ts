import { Problem } from "../../common/filters/problem.filter.js";
import { receiptFilePipe } from "./receipt-file.pipe.js";

describe("receiptFilePipe", () => {
  it("reports a missing receipt in Portuguese", async () => {
    await expect(receiptFilePipe.transform(undefined)).rejects.toMatchObject({
      code: "validation",
      message: "O comprovante é obrigatório.",
      extra: {
        fields: [
          { field: "file", message: "O comprovante é obrigatório." },
        ],
      },
    } satisfies Partial<Problem>);
  });

  it("reports an unsupported receipt type in Portuguese", async () => {
    await expect(
      receiptFilePipe.transform(
        {
          buffer: Buffer.from("plain text"),
          mimetype: "text/plain",
        } as Express.Multer.File,
      ),
    ).rejects.toMatchObject({
      code: "unsupported-type",
      message: "O comprovante deve ser um arquivo JPEG, PNG, WebP ou PDF.",
    } satisfies Partial<Problem>);
  });
});
