import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Test, TestingModule } from "@nestjs/testing";
import { ConfigService } from "@nestjs/config";
import { BudgetService } from "../src/reimbursement/budget.service.js";
import { ReimbursementService } from "../src/reimbursement/reimbursement.service.js";
import { ReimbursementStatus, Role } from "../src/prisma/generated/enums.js";
import { PrismaService } from "../src/prisma/prisma.service.js";
import { LlmService } from "../src/llm/llm.service.js";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const describeWithTestDatabase = testDatabaseUrl ? describe : describe.skip;

describeWithTestDatabase(
  "ReimbursementService concurrent reprocessing claim (integration)",
  () => {
    let prisma: PrismaService | undefined;
    let testingModule: TestingModule | undefined;
    let service: ReimbursementService | undefined;
    let companyId: string | undefined;
    let employeeId: string | undefined;
    let reimbursementId: string | undefined;

    beforeAll(async () => {
      if (!testDatabaseUrl) {
        throw new Error(
          "TEST_DATABASE_URL is required for this integration test",
        );
      }

      prisma = new PrismaService(
        new ConfigService({ DATABASE_URL: testDatabaseUrl }),
      );
      await prisma.$connect();

      testingModule = await Test.createTestingModule({
        providers: [
          ReimbursementService,
          { provide: PrismaService, useValue: prisma },
          { provide: LlmService, useValue: {} },
          { provide: BudgetService, useValue: {} },
          {
            provide: ConfigService,
            useValue: { getOrThrow: () => 1_000 },
          },
        ],
      }).compile();
      service = testingModule.get(ReimbursementService);

      const uniqueId = randomUUID();
      const company = await prisma.company.create({
        data: {
          name: "Reprocessing concurrency test",
          email: `company-${uniqueId}@example.test`,
        },
      });
      companyId = company.id;

      const employee = await prisma.user.create({
        data: {
          name: "Integration test employee",
          email: `employee-${uniqueId}@example.test`,
          passwordHash: "not-used",
          role: Role.EMPLOYEE,
          companyId,
        },
      });
      employeeId = employee.id;

      const reimbursement = await prisma.reimbursement.create({
        data: {
          companyId,
          employeeId,
          filePath: "receipts/concurrency-test.jpg",
          fileMime: "image/jpeg",
          fileSha256: uniqueId,
          status: ReimbursementStatus.SUBMITTED,
          updatedAt: new Date(Date.now() - 60_000),
        },
      });
      reimbursementId = reimbursement.id;
    });

    afterAll(async () => {
      if (prisma) {
        if (reimbursementId) {
          await prisma.reimbursement.deleteMany({
            where: { id: reimbursementId },
          });
        }
        if (employeeId) {
          await prisma.user.deleteMany({ where: { id: employeeId } });
        }
        if (companyId) {
          await prisma.company.deleteMany({ where: { id: companyId } });
        }
      }
      await testingModule?.close();
      await prisma?.$disconnect();
    });

    it("allows only one of two simultaneous claims", async () => {
      if (!service || !employeeId || !reimbursementId) {
        throw new Error("The integration test fixture was not initialized");
      }

      const results = await Promise.allSettled([
        service.claimReimbursementForReprocessing({
          reimbursementId,
          employeeId,
        }),
        service.claimReimbursementForReprocessing({
          reimbursementId,
          employeeId,
        }),
      ]);

      expect(
        results.filter((result) => result.status === "fulfilled"),
      ).toHaveLength(1);
      expect(
        results.filter((result) => result.status === "rejected"),
      ).toHaveLength(1);
      expect(
        results.find((result) => result.status === "rejected"),
      ).toMatchObject({
        status: "rejected",
        reason: { code: "invalid-state" },
      });
    });
  },
);
