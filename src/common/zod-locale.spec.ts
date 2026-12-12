import { z } from "zod";
import "./zod-locale.js";

describe("Zod Brazilian Portuguese locale", () => {
  it("formats validation messages in pt-BR", () => {
    const result = z.email().safeParse("invalid");

    if (result.success) {
      throw new Error("Expected email validation to fail");
    }

    expect(result.error.issues[0]?.message).toBe(
      "Formato do endereço de e-mail inválido",
    );
  });
});
