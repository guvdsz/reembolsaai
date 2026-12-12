import { Test, TestingModule } from "@nestjs/testing";
import { Reflector } from "@nestjs/core";
import { Roles } from "../common/decorators/roles.decorator.js";
import { Role } from "../prisma/generated/enums.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { CompanyController } from "./company.controller.js";
import { CompanyService } from "./company.service.js";

describe("CompanyService", () => {
  let service: CompanyService;
  const transaction = {
    company: { updateMany: vi.fn() },
    user: { updateMany: vi.fn() },
  };
  const prisma = {
    company: {
      create: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      updateManyAndReturn: vi.fn(),
    },
    $transaction: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation(
      (operation: (tx: typeof transaction) => Promise<boolean>) =>
        operation(transaction),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [CompanyService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<CompanyService>(CompanyService);
  });

  it("lists only companies that have not been soft-deleted", async () => {
    prisma.company.findMany.mockResolvedValue([]);

    await expect(service.findAll()).resolves.toEqual([]);
    expect(prisma.company.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { deletedAt: null } }),
    );
  });

  it("reports a missing company in Brazilian Portuguese", async () => {
    prisma.company.findFirst.mockResolvedValue(null);

    await expect(service.findOne("company-id")).rejects.toMatchObject({
      message: "Empresa não encontrada.",
    });
  });

  it("soft-deletes a company and invalidates its users' refresh tokens", async () => {
    transaction.company.updateMany.mockResolvedValue({ count: 1 });
    transaction.user.updateMany.mockResolvedValue({ count: 2 });

    await service.remove("company-id");

    expect(transaction.company.updateMany).toHaveBeenCalledWith({
      where: { id: "company-id", deletedAt: null },
      data: { deletedAt: expect.any(Date) },
    });
    expect(transaction.user.updateMany).toHaveBeenCalledWith({
      where: { companyId: "company-id" },
      data: { tokenVersion: { increment: 1 } },
    });
  });

  it("requires ADMINISTRADOR role for all company routes", () => {
    expect(new Reflector().get(Roles, CompanyController)).toEqual([
      Role.ADMINISTRADOR,
    ]);
  });
});
