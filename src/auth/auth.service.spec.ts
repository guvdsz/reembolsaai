import { Test, TestingModule } from "@nestjs/testing";
import { PrismaService } from "../prisma/prisma.service.js";
import { Role } from "../prisma/generated/enums.js";
import { TokenService } from "../token/token.service.js";
import { AuthService } from "./auth.service.js";
import { PasswordService } from "./password.service.js";

describe("AuthService", () => {
  let service: AuthService;
  const prisma = {
    user: { findUnique: vi.fn() },
    company: { findFirst: vi.fn() },
  };
  const tokens = { verifyRefresh: vi.fn() };
  const passwords = { verify: vi.fn(), hash: vi.fn() };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: TokenService, useValue: tokens },
        { provide: PasswordService, useValue: passwords },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it("rejects login for users whose company is deleted", async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: "user-id",
      tokenVersion: 0,
      role: Role.FUNCIONARIO,
      passwordHash: "hash",
      company: { deletedAt: new Date() },
    });
    passwords.verify.mockResolvedValue(true);

    await expect(
      service.login("user@example.test", "password"),
    ).rejects.toMatchObject({ message: "Credenciais inválidas." });
  });

  it("rejects refresh tokens for users whose company is deleted", async () => {
    tokens.verifyRefresh.mockResolvedValue({ sub: "user-id", tv: 0 });
    prisma.user.findUnique.mockResolvedValue({
      id: "user-id",
      tokenVersion: 0,
      role: Role.FUNCIONARIO,
      company: { deletedAt: new Date() },
    });

    await expect(service.refresh("refresh-token")).rejects.toMatchObject({
      message: "Token de atualização inválido ou expirado.",
    });
  });

  it("does not register users in deleted companies", async () => {
    prisma.company.findFirst.mockResolvedValue(null);

    await expect(
      service.register(
        "new-user@example.test",
        "password",
        "New User",
        "company-id",
      ),
    ).rejects.toMatchObject({
      status: 404,
      message: "Empresa não encontrada ou inativa.",
    });
    expect(passwords.hash).not.toHaveBeenCalled();
  });
});
