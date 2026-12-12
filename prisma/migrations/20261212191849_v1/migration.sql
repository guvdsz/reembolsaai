-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMINISTRADOR', 'FUNCIONARIO', 'GERENTE');

-- CreateEnum
CREATE TYPE "ReimbursementStatus" AS ENUM ('ENVIADO', 'ERRO_DE_EXTRACAO', 'ERRO_DE_RECOMENDACAO', 'PENDENTE_DE_APROVACAO', 'APROVADO', 'REJEITADO');

-- CreateEnum
CREATE TYPE "Recommendation" AS ENUM ('APROVAR', 'REJEITAR', 'REVISAR');

-- CreateEnum
CREATE TYPE "DecisionType" AS ENUM ('APROVADO', 'REJEITADO');

-- CreateEnum
CREATE TYPE "LlmCallType" AS ENUM ('EXTRACAO', 'DECISAO');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "tokenVersion" INTEGER NOT NULL DEFAULT 0,
    "role" "Role" NOT NULL DEFAULT 'FUNCIONARIO',
    "companyId" TEXT NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Company" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "aiMonthlyBudgetCents" INTEGER NOT NULL DEFAULT 100,

    CONSTRAINT "Company_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReimbursementCategory" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "ReimbursementCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Budget" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "maxAmountCents" INTEGER NOT NULL,
    "allowExceed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Budget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Reimbursement" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "status" "ReimbursementStatus" NOT NULL DEFAULT 'ENVIADO',
    "processed" BOOLEAN NOT NULL DEFAULT false,
    "processedAt" TIMESTAMP(3),
    "filePath" TEXT NOT NULL,
    "fileMime" TEXT NOT NULL,
    "fileSha256" TEXT NOT NULL,
    "amountCents" INTEGER,
    "receiptDate" TIMESTAMP(3),
    "cnpj" TEXT,
    "categoryId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Reimbursement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiProposal" (
    "id" TEXT NOT NULL,
    "reimbursementId" TEXT NOT NULL,
    "recommendation" "Recommendation" NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiProposal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Decision" (
    "id" TEXT NOT NULL,
    "reimbursementId" TEXT NOT NULL,
    "managerId" TEXT NOT NULL,
    "decision" "DecisionType" NOT NULL,
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Decision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LlmCall" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "reimbursementId" TEXT NOT NULL,
    "type" "LlmCallType" NOT NULL,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "costCents" INTEGER NOT NULL DEFAULT 1,
    "durationMs" INTEGER NOT NULL,
    "success" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LlmCall_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Company_email_key" ON "Company"("email");

-- CreateIndex
CREATE UNIQUE INDEX "ReimbursementCategory_code_key" ON "ReimbursementCategory"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Budget_companyId_categoryId_key" ON "Budget"("companyId", "categoryId");

-- CreateIndex
CREATE INDEX "Reimbursement_companyId_status_createdAt_idx" ON "Reimbursement"("companyId", "status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Reimbursement_employeeId_createdAt_idx" ON "Reimbursement"("employeeId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Reimbursement_companyId_cnpj_receiptDate_amountCents_idx" ON "Reimbursement"("companyId", "cnpj", "receiptDate", "amountCents");

-- CreateIndex
CREATE UNIQUE INDEX "Reimbursement_companyId_fileSha256_key" ON "Reimbursement"("companyId", "fileSha256");

-- CreateIndex
CREATE INDEX "AiProposal_reimbursementId_createdAt_idx" ON "AiProposal"("reimbursementId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "Decision_reimbursementId_key" ON "Decision"("reimbursementId");

-- CreateIndex
CREATE INDEX "LlmCall_companyId_type_createdAt_idx" ON "LlmCall"("companyId", "type", "createdAt");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Budget" ADD CONSTRAINT "Budget_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Budget" ADD CONSTRAINT "Budget_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ReimbursementCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reimbursement" ADD CONSTRAINT "Reimbursement_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reimbursement" ADD CONSTRAINT "Reimbursement_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reimbursement" ADD CONSTRAINT "Reimbursement_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ReimbursementCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiProposal" ADD CONSTRAINT "AiProposal_reimbursementId_fkey" FOREIGN KEY ("reimbursementId") REFERENCES "Reimbursement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Decision" ADD CONSTRAINT "Decision_reimbursementId_fkey" FOREIGN KEY ("reimbursementId") REFERENCES "Reimbursement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Decision" ADD CONSTRAINT "Decision_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LlmCall" ADD CONSTRAINT "LlmCall_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LlmCall" ADD CONSTRAINT "LlmCall_reimbursementId_fkey" FOREIGN KEY ("reimbursementId") REFERENCES "Reimbursement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
