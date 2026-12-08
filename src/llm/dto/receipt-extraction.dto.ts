import { z } from "zod";

export const receiptTypeSchema = z
  .enum(["NFC-e", "CF-e SAT", "NF-e", "NFS-e", "NON_FISCAL", "CARD_SLIP"])
  .describe(
    "Kind of document. NFC-e: consumer electronic receipt (model 65). " +
      'CF-e SAT: São Paulo consumer electronic receipt (model 59, "Cupom Fiscal Eletrônico - SAT"); it looks like an NFC-e and also has a 44-digit access key, and it is a valid tax document. ' +
      "NF-e: electronic invoice for goods (model 55, DANFE). " +
      "NFS-e: electronic service invoice (hotels, parking, training). " +
      'NON_FISCAL: any slip marked "SEM VALOR FISCAL" or that is not a tax document (pre-bill, order, quote). ' +
      "CARD_SLIP: card-machine payment slip only.",
  );

export const paymentMethodSchema = z
  .enum([
    "CREDIT_CARD",
    "DEBIT_CARD",
    "PIX",
    "CASH",
    "BOLETO",
    "MEAL_VOUCHER",
    "OTHER",
  ])
  .describe(
    "Payment method. MEAL_VOUCHER covers vale-refeição and vale-alimentação cards.",
  );

const money = (what: string) =>
  z
    .number()
    .describe(
      `${what} In BRL as a decimal number (for example, printed "1.283,70" is 1283.70). Copy the printed amount; do not recalculate or correct it.`,
    );

export const receiptDocumentSchema = z.strictObject({
  number: z
    .string()
    .nullable()
    .describe(
      'Document number exactly as printed, e.g. "000.123.456". Null when absent or unreadable.',
    ),
  series: z
    .string()
    .nullable()
    .describe(
      'Document series ("Série") exactly as printed. Null when absent.',
    ),
  accessKey: z
    .string()
    .nullable()
    .describe(
      '44-digit access key ("Chave de Acesso") of an NF-e, NFC-e or CF-e SAT, digits only, no spaces. Transcribe as printed without correcting it. Null when absent or unreadable.',
    ),
  verificationCode: z
    .string()
    .nullable()
    .describe(
      'Verification code ("Código de Verificação") of an NFS-e, exactly as printed. Null when absent or unreadable.',
    ),
  issuedAt: z
    .string()
    .nullable()
    .describe(
      'Issue date and time in ISO 8601 with offset, e.g. "2026-03-04T12:47:19-03:00"; ' +
        "assume -03:00 when the document shows no time zone. " +
        "If the document shows a date but no time, return the date only as YYYY-MM-DD and do not invent a time.",
    ),
  remarks: z
    .string()
    .nullable()
    .describe(
      'Notices printed on the document that affect its validity, e.g. "SEM VALOR FISCAL" or "VIA CLIENTE". Transcribe exactly. Null when there are none or they are unreadable.',
    ),
});

export const receiptAddressSchema = z.strictObject({
  street: z
    .string()
    .nullable()
    .describe(
      "Street name exactly as printed. Null when absent or unreadable.",
    ),
  number: z
    .string()
    .nullable()
    .describe("Address number exactly as printed. Null when absent."),
  district: z
    .string()
    .nullable()
    .describe('Neighbourhood ("Bairro") exactly as printed. Null when absent.'),
  city: z
    .string()
    .nullable()
    .describe("City exactly as printed. Null when absent or unreadable."),
  state: z
    .string()
    .nullable()
    .describe(
      'Two-letter Brazilian state code (UF), e.g. "SP". Null when absent.',
    ),
  zipCode: z
    .string()
    .nullable()
    .describe('CEP exactly as printed, e.g. "05416-001". Null when absent.'),
});

export const receiptIssuerSchema = z
  .strictObject({
    legalName: z
      .string()
      .nullable()
      .describe(
        'Issuer registered name ("Razão Social") exactly as printed. Null when absent or unreadable.',
      ),
    tradeName: z
      .string()
      .nullable()
      .describe(
        'Issuer trade name ("Nome Fantasia") exactly as printed. Null when absent.',
      ),
    cnpj: z
      .string()
      .nullable()
      .describe(
        'CNPJ of the issuer exactly as printed, e.g. "31.840.276/0001-01". Do not correct it.',
      ),
    stateRegistration: z
      .string()
      .nullable()
      .describe(
        'State registration ("Inscrição Estadual") exactly as printed. Null when absent.',
      ),
    municipalRegistration: z
      .string()
      .nullable()
      .describe(
        'Municipal registration ("Inscrição Municipal") exactly as printed. Null when absent.',
      ),
    address: receiptAddressSchema,
  })
  .describe("Who sold the goods or provided the service.");

export const receiptRecipientSchema = z
  .strictObject({
    name: z
      .string()
      .nullable()
      .describe(
        "Buyer name or registered name exactly as printed. Null when absent.",
      ),
    taxId: z
      .string()
      .nullable()
      .describe(
        "Buyer CPF or CNPJ exactly as printed; do not correct it. Null when absent or unreadable.",
      ),
  })
  .describe('Who bought ("Destinatário" / "Tomador").');

export const receiptItemSchema = z.strictObject({
  code: z
    .string()
    .nullable()
    .describe(
      "Product code, or the service code for an NFS-e, exactly as printed. Null when absent.",
    ),
  description: z
    .string()
    .describe("Item description exactly as printed; do not summarize."),
  ncm: z
    .string()
    .nullable()
    .describe("NCM code exactly as printed, digits only. Null when absent."),
  cfop: z
    .string()
    .nullable()
    .describe("CFOP code exactly as printed, digits only. Null when absent."),
  quantity: z
    .number()
    .describe(
      "Quantity as printed; may be fractional (e.g. litres, kg). Do not infer a quantity.",
    ),
  unit: z
    .string()
    .nullable()
    .describe(
      'Unit exactly as printed, e.g. "UN", "KG", "L". Null when absent.',
    ),
  unitPrice: money("Price of one unit."),
  totalPrice: money(
    "Line total in the item row, before any separately printed discount or surcharge.",
  ),
  discount: z
    .number()
    .nullable()
    .describe(
      "Discount printed for this specific item, in BRL as a positive decimal number. Null when the item has none.",
    ),
  surcharge: z
    .number()
    .nullable()
    .describe(
      "Surcharge printed for this specific item, in BRL as a positive decimal number. Null when the item has none.",
    ),
  isPotentiallyNonReimbursable: z
    .boolean()
    .describe(
      "True when the item is alcohol, tobacco, or clearly a personal item (cosmetics, gifts, entertainment). False otherwise or when unsure.",
    ),
});

export const receiptTotalsSchema = z.strictObject({
  subtotal: money(
    "Subtotal before discounts, surcharges and shipping, exactly as printed. Null when absent or unreadable.",
  ).nullable(),
  discount: money(
    "Total document discounts, including item-level discounts; use 0 when the document shows no discount.",
  ),
  surcharge: money(
    "Total document surcharges such as a service fee, including item-level surcharges; use 0 when none is shown.",
  ),
  shipping: money(
    'Shipping ("Frete") amount; use 0 when no shipping is shown.',
  ),
  total: money(
    "Final amount of the document exactly as printed. Null when absent or unreadable.",
  ).nullable(),
});

export const receiptTaxesSchema = z
  .strictObject({
    icms: money("ICMS amount.").nullable(),
    ipi: money("IPI amount.").nullable(),
    iss: money("ISS amount (services).").nullable(),
    pis: money("PIS amount.").nullable(),
    cofins: money("COFINS amount.").nullable(),
    approximateTaxes: money(
      'Approximate total of taxes ("Valor Aproximado dos Tributos", Lei da Transparência).',
    ).nullable(),
  })
  .describe("Tax amounts. Null for any tax the document does not show.");

export const receiptPaymentSchema = z.strictObject({
  method: paymentMethodSchema
    .nullable()
    .describe("Payment method used. Null when it is not shown."),
  amountPaid: money("Amount paid with this method, exactly as printed.")
    .nullable()
    .describe("Null when the amount paid is not shown."),
  change: money(
    'Change returned ("Troco") for this payment; use 0 when no change is due.',
  )
    .nullable()
    .describe("Null when payment information is absent."),
});

export const receiptExtractionSchema = z.strictObject({
  type: receiptTypeSchema,
  document: receiptDocumentSchema,
  issuer: receiptIssuerSchema,
  recipient: receiptRecipientSchema
    .nullable()
    .describe("Null when the document does not identify the buyer."),
  items: z
    .array(receiptItemSchema)
    .describe(
      "Line items in printed order. Empty when the document lists none or is not an itemized receipt.",
    ),
  totals: receiptTotalsSchema,
  taxes: receiptTaxesSchema,
  payments: z
    .array(receiptPaymentSchema)
    .describe(
      "One entry per payment method used, in printed order; a split bill has several. Empty when the document shows no payment.",
    ),
});

export type ReceiptType = z.infer<typeof receiptTypeSchema>;
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;
export type ReceiptPayment = z.infer<typeof receiptPaymentSchema>;
export type ReceiptItem = z.infer<typeof receiptItemSchema>;
export type ReceiptExtraction = z.infer<typeof receiptExtractionSchema>;
