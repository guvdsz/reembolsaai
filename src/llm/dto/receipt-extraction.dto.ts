import { z } from "zod";

export const receiptTypeSchema = z
  .enum([
    "NFC-e",
    "CF-e SAT",
    "NF-e",
    "NFS-e",
    "NAO_FISCAL",
    "COMPROVANTE_CARTAO",
  ])
  .describe(
    "Tipo de documento. NFC-e: nota fiscal de consumidor eletrônica (modelo 65). " +
      'CF-e SAT: cupom fiscal eletrônico do estado de São Paulo (modelo 59, "Cupom Fiscal Eletrônico - SAT"); é semelhante a uma NFC-e, também possui chave de acesso de 44 dígitos e é um documento fiscal válido. ' +
      "NF-e: nota fiscal eletrônica de produtos (modelo 55, DANFE). " +
      "NFS-e: nota fiscal eletrônica de serviços (hotéis, estacionamento, treinamento). " +
      'NAO_FISCAL: comprovante marcado como "SEM VALOR FISCAL" ou outro documento que não seja fiscal nem comprovante de cartão (pré-conta, pedido, orçamento). ' +
      'COMPROVANTE_CARTAO: comprovante de pagamento emitido pela máquina de cartão, reconhecível por marcas como "VIA CLIENTE", número do cartão mascarado ou código de autorização, sem os itens da compra. ' +
      "Quando o documento for um comprovante de cartão, use COMPROVANTE_CARTAO, e não NAO_FISCAL, mesmo que ele não tenha valor fiscal.",
  );

export const paymentMethodSchema = z
  .enum([
    "CARTAO_CREDITO",
    "CARTAO_DEBITO",
    "PIX",
    "DINHEIRO",
    "BOLETO",
    "VALE_REFEICAO_ALIMENTACAO",
    "OUTRO",
  ])
  .describe(
    "Forma de pagamento. VALE_REFEICAO_ALIMENTACAO inclui cartões de vale-refeição e vale-alimentação.",
  );

const money = (what: string) =>
  z
    .number()
    .describe(
      `${what} Em reais (BRL), como número decimal (por exemplo, o valor impresso "1.283,70" corresponde a 1283.70). Copie o valor impresso; não recalcule nem corrija.`,
    );

const nullableText = (description: string) =>
  z
    .string()
    .transform((value) => (value === "" ? null : value))
    .describe(description);

export const receiptDocumentSchema = z.strictObject({
  number: nullableText(
    'Número do documento exatamente como impresso, por exemplo, "000.123.456". Retorne uma string vazia quando estiver ausente ou ilegível.',
  ),
  series: nullableText(
    'Série do documento ("Série") exatamente como impressa. Retorne uma string vazia quando estiver ausente.',
  ),
  accessKey: nullableText(
    'Chave de acesso de 44 dígitos ("Chave de Acesso") de uma NF-e, NFC-e ou CF-e SAT; somente dígitos, sem espaços. Transcreva exatamente como impressa, sem corrigir. Retorne uma string vazia quando estiver ausente ou ilegível.',
  ),
  verificationCode: nullableText(
    'Código de verificação ("Código de Verificação") de uma NFS-e, exatamente como impresso. Retorne uma string vazia quando estiver ausente ou ilegível.',
  ),
  issuedAt: nullableText(
    'Data e hora de emissão no formato ISO 8601 com fuso horário, por exemplo, "2026-03-04T12:47:19-03:00"; ' +
      "considere -03:00 quando o documento não informar o fuso horário. " +
      "Se o documento mostrar a data, mas não o horário, retorne somente a data como YYYY-MM-DD e não invente um horário. Retorne uma string vazia quando estiver ausente ou ilegível.",
  ),
  remarks: nullableText(
    'Avisos impressos no documento que afetem sua validade, por exemplo, "SEM VALOR FISCAL" ou "VIA CLIENTE". Transcreva exatamente. Retorne uma string vazia se não houver avisos ou se estiverem ilegíveis.',
  ),
});

export const receiptAddressSchema = z.strictObject({
  street: nullableText(
    "Nome da rua exatamente como impresso. Retorne uma string vazia quando estiver ausente ou ilegível.",
  ),
  number: nullableText(
    "Número do endereço exatamente como impresso. Retorne uma string vazia quando estiver ausente.",
  ),
  district: nullableText(
    "Bairro exatamente como impresso. Retorne uma string vazia quando estiver ausente.",
  ),
  city: nullableText(
    "Cidade exatamente como impressa. Retorne uma string vazia quando estiver ausente ou ilegível.",
  ),
  state: nullableText(
    'Sigla de duas letras do estado brasileiro (UF), por exemplo, "SP". Retorne uma string vazia quando estiver ausente.',
  ),
  zipCode: nullableText(
    'CEP exatamente como impresso, por exemplo, "05416-001". Retorne uma string vazia quando estiver ausente.',
  ),
});

export const receiptIssuerSchema = z
  .strictObject({
    legalName: nullableText(
      'Razão social do emissor ("Razão Social") exatamente como impressa. Retorne uma string vazia quando estiver ausente ou ilegível.',
    ),
    tradeName: nullableText(
      'Nome fantasia do emissor ("Nome Fantasia") exatamente como impresso. Retorne uma string vazia quando estiver ausente.',
    ),
    cnpj: nullableText(
      'CNPJ do emissor exatamente como impresso, por exemplo, "31.840.276/0001-01". Não o corrija. Retorne uma string vazia quando estiver ausente ou ilegível.',
    ),
    stateRegistration: nullableText(
      'Inscrição estadual ("Inscrição Estadual") exatamente como impressa. Retorne uma string vazia quando estiver ausente.',
    ),
    municipalRegistration: nullableText(
      'Inscrição municipal ("Inscrição Municipal") exatamente como impressa. Retorne uma string vazia quando estiver ausente.',
    ),
    address: receiptAddressSchema,
  })
  .describe("Pessoa ou empresa que vendeu os produtos ou prestou o serviço.");

export const receiptRecipientSchema = z
  .strictObject({
    name: nullableText(
      "Nome ou razão social do comprador exatamente como impresso. Retorne uma string vazia quando estiver ausente.",
    ),
    taxId: nullableText(
      "CPF ou CNPJ do comprador exatamente como impresso; não corrija. Retorne uma string vazia quando estiver ausente ou ilegível.",
    ),
  })
  .transform((recipient) =>
    recipient.name === null && recipient.taxId === null ? null : recipient,
  )
  .describe(
    'Pessoa ou empresa que comprou ("Destinatário" / "Tomador"). Retorne os dois campos como strings vazias se o comprador não estiver identificado.',
  );

export const receiptItemSchema = z.strictObject({
  code: nullableText(
    "Código do produto ou, no caso de NFS-e, código do serviço, exatamente como impresso. Retorne uma string vazia quando estiver ausente.",
  ),
  description: z
    .string()
    .describe("Descrição do item exatamente como impressa; não resuma."),
  ncm: nullableText(
    "Código NCM exatamente como impresso, somente dígitos. Retorne uma string vazia quando estiver ausente.",
  ),
  cfop: nullableText(
    "Código CFOP exatamente como impresso, somente dígitos. Retorne uma string vazia quando estiver ausente.",
  ),
  quantity: z
    .number()
    .describe(
      "Quantidade exatamente como impressa; pode ser fracionária (por exemplo, litros ou kg). Não deduza uma quantidade.",
    ),
  unit: nullableText(
    'Unidade exatamente como impressa, por exemplo, "UN", "KG", "L". Retorne uma string vazia quando estiver ausente.',
  ),
  unitPrice: money("Preço de uma unidade."),
  totalPrice: money(
    "Total da linha do item, antes de qualquer desconto ou acréscimo informado separadamente.",
  ),
  discount: z
    .number()
    .nullable()
    .describe(
      "Desconto informado para este item específico, em reais como número decimal positivo. Use null quando não houver desconto para o item.",
    ),
  surcharge: z
    .number()
    .nullable()
    .describe(
      "Acréscimo informado para este item específico, em reais como número decimal positivo. Use null quando não houver acréscimo para o item.",
    ),
  isPotentiallyNonReimbursable: z
    .boolean()
    .describe(
      "Use true quando o item for bebida alcoólica, tabaco, consumo de frigobar ou minibar, ou claramente de uso pessoal (cosméticos, presentes, entretenimento). Use false nos demais casos ou quando houver dúvida.",
    ),
});

export const receiptTotalsSchema = z.strictObject({
  subtotal: money(
    "Subtotal antes de descontos, acréscimos e frete, exatamente como impresso. Use null quando estiver ausente ou ilegível.",
  ).nullable(),
  discount: money(
    "Total dos descontos do documento, incluindo os descontos por item; use 0 quando o documento não mostrar descontos.",
  ),
  surcharge: money(
    "Total dos acréscimos do documento, como taxa de serviço, incluindo acréscimos por item; use 0 quando nenhum for informado.",
  ),
  shipping: money(
    'Valor do frete ("Frete"); use 0 quando não houver frete informado.',
  ),
  total: money(
    "Valor total final do documento exatamente como impresso. Use null quando estiver ausente ou ilegível.",
  ).nullable(),
});

export const receiptTaxesSchema = z
  .strictObject({
    icms: money("Valor do ICMS.").nullable(),
    ipi: money("Valor do IPI.").nullable(),
    iss: money("Valor do ISS (serviços).").nullable(),
    pis: money("Valor do PIS.").nullable(),
    cofins: money("Valor do COFINS.").nullable(),
    approximateTaxes: money(
      'Valor aproximado dos tributos ("Valor Aproximado dos Tributos", Lei da Transparência).',
    ).nullable(),
  })
  .describe(
    "Valores dos tributos. Use null para qualquer tributo que não apareça no documento.",
  );

export const receiptPaymentSchema = z.strictObject({
  method: paymentMethodSchema
    .nullable()
    .describe(
      "Forma de pagamento utilizada. Use null quando não estiver informada.",
    ),
  amountPaid: money(
    "Valor pago com esta forma de pagamento, exatamente como impresso.",
  )
    .nullable()
    .describe("Use null quando o valor pago não estiver informado."),
  change: money(
    'Troco recebido nesta forma de pagamento ("Troco"); use 0 quando não houver troco.',
  )
    .nullable()
    .describe(
      "Use null quando as informações de pagamento estiverem ausentes.",
    ),
});

export const receiptExtractionSchema = z.strictObject({
  type: receiptTypeSchema,
  document: receiptDocumentSchema,
  issuer: receiptIssuerSchema,
  recipient: receiptRecipientSchema,
  items: z
    .array(receiptItemSchema)
    .describe(
      "Itens na ordem em que aparecem no documento. Use uma lista vazia quando o documento não listar itens ou não for um comprovante discriminado.",
    ),
  totals: receiptTotalsSchema,
  taxes: receiptTaxesSchema,
  payments: z
    .array(receiptPaymentSchema)
    .describe(
      "Uma entrada por forma de pagamento utilizada, na ordem em que aparece; um pagamento dividido terá várias entradas. Use uma lista vazia quando o documento não mostrar pagamentos.",
    ),
});

export type ReceiptType = z.infer<typeof receiptTypeSchema>;
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;
export type ReceiptPayment = z.infer<typeof receiptPaymentSchema>;
export type ReceiptItem = z.infer<typeof receiptItemSchema>;
export type ReceiptExtraction = z.infer<typeof receiptExtractionSchema>;
