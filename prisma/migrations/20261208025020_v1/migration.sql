/*
  Warnings:

  - The values [PROCESSING_FAILED] on the enum `ReimbursementStatus` will be removed. If these variants are still used in the database, this will fail.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "ReimbursementStatus_new" AS ENUM ('SUBMITTED', 'EXTRACTION_ERROR', 'RECOMMENDATION_ERROR', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED');
ALTER TABLE "public"."Reimbursement" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Reimbursement" ALTER COLUMN "status" TYPE "ReimbursementStatus_new" USING ("status"::text::"ReimbursementStatus_new");
ALTER TYPE "ReimbursementStatus" RENAME TO "ReimbursementStatus_old";
ALTER TYPE "ReimbursementStatus_new" RENAME TO "ReimbursementStatus";
DROP TYPE "public"."ReimbursementStatus_old";
ALTER TABLE "Reimbursement" ALTER COLUMN "status" SET DEFAULT 'SUBMITTED';
COMMIT;
