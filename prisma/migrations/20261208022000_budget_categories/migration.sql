CREATE TABLE "ReimbursementCategory" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "ReimbursementCategory_pkey" PRIMARY KEY ("id")
);

INSERT INTO "ReimbursementCategory" ("id", "code", "name") VALUES
    ('00000000-0000-4000-8000-000000000001', 'MEALS', 'Meals'),
    ('00000000-0000-4000-8000-000000000002', 'TRANSPORT', 'Transport'),
    ('00000000-0000-4000-8000-000000000003', 'LODGING', 'Lodging'),
    ('00000000-0000-4000-8000-000000000004', 'SUPPLIES', 'Supplies'),
    ('00000000-0000-4000-8000-000000000005', 'OTHER', 'Other');

CREATE TABLE "Budget" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "maxAmountCents" INTEGER NOT NULL,
    "allowExceed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Budget_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "Reimbursement" ADD COLUMN "categoryId" TEXT;

UPDATE "Reimbursement" AS reimbursement
SET "categoryId" = category."id"
FROM "ReimbursementCategory" AS category
WHERE reimbursement."category"::TEXT = category."code";

ALTER TABLE "Reimbursement" DROP COLUMN "category";
DROP TYPE "Category";

CREATE UNIQUE INDEX "ReimbursementCategory_code_key"
    ON "ReimbursementCategory"("code");

CREATE UNIQUE INDEX "Budget_companyId_categoryId_key"
    ON "Budget"("companyId", "categoryId");

ALTER TABLE "Reimbursement"
    ADD CONSTRAINT "Reimbursement_categoryId_fkey"
    FOREIGN KEY ("categoryId") REFERENCES "ReimbursementCategory"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Budget"
    ADD CONSTRAINT "Budget_companyId_fkey"
    FOREIGN KEY ("companyId") REFERENCES "Company"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Budget"
    ADD CONSTRAINT "Budget_categoryId_fkey"
    FOREIGN KEY ("categoryId") REFERENCES "ReimbursementCategory"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
