/*
  Warnings:

  - You are about to drop the column `checkedRules` on the `AiProposal` table. All the data in the column will be lost.
  - You are about to drop the column `diverged` on the `AiProposal` table. All the data in the column will be lost.
  - You are about to drop the column `modelRecommendation` on the `AiProposal` table. All the data in the column will be lost.
  - You are about to drop the column `promptVersion` on the `AiProposal` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "AiProposal" DROP COLUMN "checkedRules",
DROP COLUMN "diverged",
DROP COLUMN "modelRecommendation",
DROP COLUMN "promptVersion";
