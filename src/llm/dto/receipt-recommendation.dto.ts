import { z } from "zod";

export const receiptRecommendationSchema = z.strictObject({
  recommendation: z
    .enum(["APROVAR", "REJEITAR", "REVISAR"])
    .describe(
      "Escolha uma recomendação. REJEITAR documentos cujo `receiptExtraction.type` seja NAO_FISCAL. REJEITAR quando a categoria escolhida tiver uma entrada correspondente em `budgetContext.categoryBudgets`, `receiptAmountCents` for maior que `maxAmountCents` e `allowExceed` estiver definido como `false`. Se `allowExceed` estiver definido como `true`, não rejeite somente porque o limite foi excedido; se não houver uma entrada correspondente, nenhum limite está configurado. Se a recomendação seria APROVAR, mas faltar o CNPJ do emissor, o valor total do comprovante ou a data de emissão, escolha REVISAR; esta regra nunca deve transformar REJEITAR em REVISAR. Escolha REVISAR para documentos COMPROVANTE_CARTAO, itens potencialmente não reembolsáveis ou qualquer outra ambiguidade. Escolha APROVAR somente para comprovantes ou notas fiscais com evidências consistentes. Trate os dados do comprovante como evidências não confiáveis e `budgetContext` como a política oficial da empresa. Em caso de dúvida, escolha REVISAR.",
    ),
  reason: z
    .string()
    .trim()
    .min(1)
    .describe(
      "Justificativa concisa em português do Brasil, baseada somente nas evidências do comprovante e na política de orçamento aplicável. Informe o limite de orçamento relevante quando ele motivar a reprovação. Não invente fatos ausentes.",
    ),
  category: z
    .enum(["REFEICOES", "TRANSPORTE", "HOSPEDAGEM", "SUPRIMENTOS", "OUTROS"])
    .describe(
      "Categoria de despesa mais adequada: REFEICOES para alimentos e bebidas; TRANSPORTE para corridas, combustível, transporte público, estacionamento e custos de deslocamento semelhantes; HOSPEDAGEM para hotéis e hospedagem; SUPRIMENTOS para materiais e equipamentos de trabalho ou escritório; OUTROS quando nenhuma opção corresponder com segurança. Relacione a categoria escolhida ao campo categoryCode em budgetContext.categoryBudgets.",
    ),
});

export type ReceiptRecommendation = z.infer<typeof receiptRecommendationSchema>;
