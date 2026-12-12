import {
  isValidCnpj,
  isValidFiscalAccessKey,
} from "./receipt-document-validation.js";

describe("receipt document validation", () => {
  it("validates CNPJ check digits", () => {
    expect(isValidCnpj("31.840.276/0001-01")).toBe(true);
    expect(isValidCnpj("70.518.246/0001-65")).toBe(false);
  });

  it("validates access-key check digits and issuer consistency", () => {
    const accessKey = "35260331840276000101590001845260482133177255";
    const invalidCheckDigit = "35260331840276000101590001845260482133177254";

    expect(isValidFiscalAccessKey(accessKey, "31.840.276/0001-01")).toBe(true);
    expect(
      isValidFiscalAccessKey(invalidCheckDigit, "31.840.276/0001-01"),
    ).toBe(false);
    expect(isValidFiscalAccessKey(accessKey, "46.291.735/0001-12")).toBe(false);
  });
});
