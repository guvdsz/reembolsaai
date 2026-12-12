import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Test, TestingModule } from "@nestjs/testing";
import { ConfigService } from "@nestjs/config";
import { BudgetService } from "../src/reimbursement/budget.service.js";
import { ReimbursementService } from "../src/reimbursement/reimbursement.service.js";
import { ReimbursementStatus, Role } from "../src/prisma/generated/enums.js";
import { PrismaService } from "../src/prisma/prisma.service.js";
import { LlmService } from "../src/llm/llm.service.js";
import type { ReceiptExtraction } from "../src/llm/dto/receipt-extraction.dto.js";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const describeWithTestDatabase = testDatabaseUrl ? describe : describe.skip;

describeWithTestDatabase("ReimbursementService database integration", () => {
  let prisma: PrismaService | undefined;
  let testingModule: TestingModule | undefined;
  let service: ReimbursementService | undefined;
  let companyId: string | undefined;
  let employeeId: string | undefined;
  let reimbursementId: string | undefined;
  const createdReimbursementIds: string[] = [];
  const llmService = {
    extractReceipt: vi.fn(),
    recommendReceipt: vi.fn(),
  };

  beforeAll(async () => {
    if (!testDatabaseUrl) {
      throw new Error(
        "TEST_DATABASE_URL is required for this integration test",
      );
    }

    const databaseUrl = new URL(testDatabaseUrl);
    databaseUrl.searchParams.set("options", "-c TimeZone=Pacific/Honolulu");
    prisma = new PrismaService({
      get: () => undefined,
      getOrThrow: () => databaseUrl.toString(),
    } as unknown as ConfigService);
    await prisma.$connect();

    testingModule = await Test.createTestingModule({
      providers: [
        ReimbursementService,
        { provide: PrismaService, useValue: prisma },
        { provide: LlmService, useValue: llmService },
        { provide: BudgetService, useValue: {} },
        {
          provide: ConfigService,
          useValue: { getOrThrow: () => 1_000 },
        },
      ],
    }).compile();
    service = testingModule.get(ReimbursementService);

    const [sessionTimezone] = await prisma.$queryRaw<
      Array<{ timeZone: string }>
    >`SELECT current_setting('TIMEZONE') AS "timeZone"`;
    expect(sessionTimezone?.timeZone).toBe("Pacific/Honolulu");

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
        role: Role.FUNCIONARIO,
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
        status: ReimbursementStatus.ENVIADO,
        updatedAt: new Date(Date.now() - 60_000),
      },
    });
    reimbursementId = reimbursement.id;
  });

  afterAll(async () => {
    if (prisma) {
      const allReimbursementIds = [
        reimbursementId,
        ...createdReimbursementIds,
      ].filter((id): id is string => id !== undefined);
      if (allReimbursementIds.length > 0) {
        await prisma.aiProposal.deleteMany({
          where: { reimbursementId: { in: allReimbursementIds } },
        });
        await prisma.reimbursement.deleteMany({
          where: { id: { in: allReimbursementIds } },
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

  it("detects duplicates across all old/new date-time combinations", async () => {
    if (!prisma || !service || !companyId || !employeeId) {
      throw new Error("The integration test fixture was not initialized");
    }

    const combinations = [
      { existingHasTime: false, submittedHasTime: false },
      { existingHasTime: false, submittedHasTime: true },
      { existingHasTime: true, submittedHasTime: false },
      { existingHasTime: true, submittedHasTime: true },
    ] as const;

    for (const [
      index,
      { existingHasTime, submittedHasTime },
    ] of combinations.entries()) {
      const issueDate = `2026-04-${String(15 + index).padStart(2, "0")}`;
      const cnpj = `318402760001${String(index + 1).padStart(2, "0")}`;
      const formattedCnpj = `${cnpj.slice(0, 2)}.${cnpj.slice(2, 5)}.${cnpj.slice(5, 8)}/${cnpj.slice(8, 12)}-${cnpj.slice(12)}`;
      const amount = 123.45 + index;
      const uniqueId = randomUUID();

      const original = await prisma.reimbursement.create({
        data: {
          companyId,
          employeeId,
          filePath: `receipts/original-${uniqueId}.jpg`,
          fileMime: "image/jpeg",
          fileSha256: `${uniqueId}-original`,
          amountCents: Math.round(amount * 100),
          receiptDate: existingHasTime
            ? new Date(`${issueDate}T15:30:00.000Z`)
            : new Date(`${issueDate}T03:00:00.000Z`),
          cnpj,
        },
      });
      createdReimbursementIds.push(original.id);

      const submitted = await prisma.reimbursement.create({
        data: {
          companyId,
          employeeId,
          filePath: `receipts/submitted-${uniqueId}.jpg`,
          fileMime: "image/jpeg",
          fileSha256: `${uniqueId}-submitted`,
        },
      });
      createdReimbursementIds.push(submitted.id);

      const issuedAt = submittedHasTime
        ? `${issueDate}T12:00:00-03:00`
        : issueDate;
      llmService.extractReceipt.mockResolvedValue({
        totals: { total: amount },
        document: { issuedAt },
        issuer: { cnpj: formattedCnpj },
      } as ReceiptExtraction);
      llmService.recommendReceipt.mockClear();

      await service.processReceipt(submitted, {
        data: Buffer.from("receipt"),
        mediaType: "image/jpeg",
        filename: "submitted.jpg",
      });

      const proposal = await prisma.aiProposal.findFirst({
        where: { reimbursementId: submitted.id },
      });
      expect(proposal).toMatchObject({
        recommendation: "REVISAR",
        reason: expect.stringContaining(original.id),
      });
      expect(llmService.recommendReceipt).not.toHaveBeenCalled();
    }
  });
});
