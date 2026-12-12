import type { OpenAPIObject } from "@nestjs/swagger";

type SchemaObject = Exclude<
  NonNullable<NonNullable<OpenAPIObject["components"]>["schemas"]>[string],
  { $ref: string }
>;

const reimbursementProperties: Record<string, SchemaObject> = {
  id: { type: "string", format: "uuid" },
  companyId: { type: "string", format: "uuid" },
  employeeId: { type: "string", format: "uuid" },
  status: {
    type: "string",
    enum: [
      "ENVIADO",
      "ERRO_DE_EXTRACAO",
      "ERRO_DE_RECOMENDACAO",
      "PENDENTE_DE_APROVACAO",
      "APROVADO",
      "REJEITADO",
    ],
  },
  processed: { type: "boolean" },
  processedAt: { type: "string", format: "date-time", nullable: true },
  amountCents: { type: "integer", nullable: true },
  receiptDate: { type: "string", format: "date-time", nullable: true },
  cnpj: { type: "string", nullable: true },
  categoryId: { type: "string", format: "uuid", nullable: true },
  createdAt: { type: "string", format: "date-time" },
  updatedAt: { type: "string", format: "date-time" },
};

const recommendation: SchemaObject = {
  type: "string",
  enum: ["APROVAR", "REVISAR", "REJEITAR"],
  description: "Recomendação da IA para o comprovante.",
};

const reason: SchemaObject = {
  type: "string",
  description: "Justificativa da recomendação, em português.",
};

export const processedReimbursementSchema: SchemaObject = {
  type: "object",
  properties: { ...reimbursementProperties, recommendation, reason },
};

export const reimbursementListSchema: SchemaObject = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          ...reimbursementProperties,
          recommendation: {
            ...recommendation,
            nullable: true,
            description:
              "Recomendação mais recente da IA; null enquanto o comprovante não foi analisado.",
          },
          reason: { ...reason, nullable: true },
          proposals: {
            type: "array",
            description:
              "Recomendações da IA, da mais recente para a mais antiga.",
            items: {
              type: "object",
              properties: {
                id: { type: "string", format: "uuid" },
                recommendation,
                reason,
                createdAt: { type: "string", format: "date-time" },
              },
            },
          },
          decisions: {
            type: "array",
            items: {
              type: "object",
              properties: { id: { type: "string", format: "uuid" } },
            },
          },
        },
      },
    },
    total: { type: "integer" },
    page: { type: "integer" },
    pageSize: { type: "integer" },
  },
};
