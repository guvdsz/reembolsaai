import { z } from 'zod';

export const receiptTypeSchema = z
  .enum(['NFC-e', 'CF-e SAT', 'NF-e', 'NFS-e', 'NON_FISCAL', 'CARD_SLIP'])
  .describe(
    'Kind of document. NFC-e: consumer electronic receipt (model 65). ' +
      'CF-e SAT: São Paulo consumer electronic receipt (model 59, "Cupom Fiscal Eletrônico - SAT"); it looks like an NFC-e and also has a 44-digit access key, and it is a valid tax document. ' +
      'NF-e: electronic invoice for goods (model 55, DANFE). ' +
      'NFS-e: electronic service invoice (hotels, parking, training). ' +
      'NON_FISCAL: any slip marked "SEM VALOR FISCAL" or that is not a tax document (pre-bill, order, quote). ' +
      'CARD_SLIP: card-machine payment slip only.',
  );

export const paymentMethodSchema = z
  .enum([
    'CREDIT_CARD',
    'DEBIT_CARD',
    'PIX',
    'CASH',
    'BOLETO',
    'MEAL_VOUCHER',
    'OTHER',
  ])
  .describe(
    'Payment method. MEAL_VOUCHER covers vale-refeição and vale-alimentação cards.',
  );

const money = (what: string) =>
  z.number().describe(`${what} In BRL as a decimal number, e.g. 63.14.`);

export const receiptDocumentSchema = z.strictObject({
  number: z
    .string()
    .nullable()
    .describe('Document number exactly as printed, e.g. "000.123.456".'),
  series: z.string().nullable().describe('Document series ("Série").'),
  accessKey: z
    .string()
    .nullable()
    .describe(
      '44-digit access key ("Chave de Acesso") of an NF-e, NFC-e or CF-e SAT, digits only, no spaces. Null when absent.',
    ),
  verificationCode: z
    .string()
    .nullable()
    .describe(
      'Verification code ("Código de Verificação") of an NFS-e. Null when absent.',
    ),
  issuedAt: z
    .string()
    .nullable()
    .describe(
      'Issue date and time in ISO 8601 with offset, e.g. "2026-03-04T12:47:19-03:00"; ' +
        'assume -03:00 when the document shows no time zone. ' +
        'If the document shows a date but no time, return the date only as YYYY-MM-DD and do not invent a time.',
    ),
  remarks: z
    .string()
    .nullable()
    .describe(
      'Notices printed on the document that affect its validity, e.g. "SEM VALOR FISCAL" or "VIA CLIENTE". Null when there are none.',
    ),
});

export const receiptAddressSchema = z.strictObject({
  street: z.string().nullable(),
  number: z.string().nullable(),
  district: z.string().nullable().describe('Neighbourhood ("Bairro").'),
  city: z.string().nullable(),
  state: z
    .string()
    .nullable()
    .describe('Two-letter state code (UF), e.g. "SP".'),
  zipCode: z.string().nullable().describe('CEP as printed, e.g. "05416-001".'),
});

export const receiptIssuerSchema = z
  .strictObject({
    legalName: z
      .string()
      .nullable()
      .describe('Registered name ("Razão Social").'),
    tradeName: z.string().nullable().describe('Trade name ("Nome Fantasia").'),
    cnpj: z
      .string()
      .nullable()
      .describe(
        'CNPJ of the issuer exactly as printed, e.g. "31.840.276/0001-01". Do not correct it.',
      ),
    stateRegistration: z
      .string()
      .nullable()
      .describe('State registration ("Inscrição Estadual").'),
    municipalRegistration: z
      .string()
      .nullable()
      .describe('Municipal registration ("Inscrição Municipal").'),
    address: receiptAddressSchema,
  })
  .describe('Who sold the goods or provided the service.');

export const receiptRecipientSchema = z
  .strictObject({
    name: z
      .string()
      .nullable()
      .describe('Name or registered name of the buyer.'),
    taxId: z
      .string()
      .nullable()
      .describe('CPF or CNPJ of the buyer exactly as printed.'),
  })
  .describe('Who bought ("Destinatário" / "Tomador").');

export const receiptItemSchema = z.strictObject({
  code: z
    .string()
    .nullable()
    .describe('Product code, or the service code for an NFS-e.'),
  description: z.string().describe('Item description exactly as printed.'),
  ncm: z.string().nullable().describe('NCM code, digits only.'),
  cfop: z.string().nullable().describe('CFOP code, digits only.'),
  quantity: z
    .number()
    .describe('Quantity; may be fractional (e.g. litres, kg).'),
  unit: z
    .string()
    .nullable()
    .describe('Unit as printed, e.g. "UN", "KG", "L".'),
  unitPrice: money('Price of one unit.'),
  totalPrice: money(
    'Line total as printed in the item row, before any discount or surcharge printed below it.',
  ),
  discount: z
    .number()
    .nullable()
    .describe(
      'Discount printed for this specific item, in BRL as a positive decimal number. Null when the item has none.',
    ),
  surcharge: z
    .number()
    .nullable()
    .describe(
      'Surcharge printed for this specific item, in BRL as a positive decimal number. Null when the item has none.',
    ),
  isPotentiallyNonReimbursable: z
    .boolean()
    .describe(
      'True when the item is alcohol, tobacco, or clearly a personal item (cosmetics, gifts, entertainment). False otherwise or when unsure.',
    ),
});

export const receiptTotalsSchema = z.strictObject({
  subtotal: money(
    'Sum of the items before discounts, surcharges and shipping.',
  ).nullable(),
  discount: money(
    'Total discounts of the document, item-level discounts included; 0 when none.',
  ),
  surcharge: money(
    'Total surcharges of the document such as a service fee, item-level surcharges included; 0 when none.',
  ),
  shipping: money('Shipping ("Frete"); 0 when none.'),
  total: money('Final amount of the document, exactly as printed.').nullable(),
});

export const receiptTaxesSchema = z
  .strictObject({
    icms: money('ICMS amount.').nullable(),
    ipi: money('IPI amount.').nullable(),
    iss: money('ISS amount (services).').nullable(),
    pis: money('PIS amount.').nullable(),
    cofins: money('COFINS amount.').nullable(),
    approximateTaxes: money(
      'Approximate total of taxes ("Valor Aproximado dos Tributos", Lei da Transparência).',
    ).nullable(),
  })
  .describe('Tax amounts. Null for any tax the document does not show.');

export const receiptPaymentSchema = z.strictObject({
  method: paymentMethodSchema.nullable(),
  amountPaid: money('Amount paid with this method.').nullable(),
  change: money(
    'Change returned ("Troco") for this payment; 0 when none.',
  ).nullable(),
});

export const receiptExtractionSchema = z.strictObject({
  type: receiptTypeSchema,
  document: receiptDocumentSchema,
  issuer: receiptIssuerSchema,
  recipient: receiptRecipientSchema
    .nullable()
    .describe('Null when the document does not identify the buyer.'),
  items: z
    .array(receiptItemSchema)
    .describe(
      'Line items in printed order. Empty when the document lists none.',
    ),
  totals: receiptTotalsSchema,
  taxes: receiptTaxesSchema,
  payments: z
    .array(receiptPaymentSchema)
    .describe(
      'One entry per payment method used, in printed order; a split bill has several. Empty when the document shows no payment.',
    ),
});

export type ReceiptType = z.infer<typeof receiptTypeSchema>;
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;
export type ReceiptPayment = z.infer<typeof receiptPaymentSchema>;
export type ReceiptItem = z.infer<typeof receiptItemSchema>;
export type ReceiptExtraction = z.infer<typeof receiptExtractionSchema>;
