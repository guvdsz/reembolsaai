import { ExecutionContext } from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import { Reflector } from "@nestjs/core";
import { AuthController } from "../../auth/auth.controller.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { Role } from "../../prisma/generated/enums.js";
import { TokenService } from "../../token/token.service.js";
import { AuthGuard } from "./auth.guard.js";

describe("AuthGuard", () => {
  let guard: AuthGuard;
  const tokens = { verifyAccess: vi.fn() };
  const prisma = { user: { findUnique: vi.fn() } };
  const request: {
    headers: { authorization: string };
    user?: { id: string; role: Role };
  } = { headers: { authorization: "Bearer token" } };
  const handler = Object.getOwnPropertyDescriptor(
    AuthController.prototype,
    "me",
  )?.value;
  const context = {
    getHandler: () => handler,
    getClass: () => AuthController,
    switchToHttp: () => ({ getRequest: () => request }),
  } as ExecutionContext;

  beforeEach(async () => {
    vi.clearAllMocks();
    request.user = undefined;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthGuard,
        Reflector,
        { provide: TokenService, useValue: tokens },
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    guard = module.get<AuthGuard>(AuthGuard);
  });

  it("rejects access tokens when the user's company is deleted", async () => {
    tokens.verifyAccess.mockResolvedValue({
      sub: "user-id",
      role: Role.ADMINISTRADOR,
    });
    prisma.user.findUnique.mockResolvedValue({
      id: "user-id",
      role: Role.ADMINISTRADOR,
      company: { deletedAt: new Date() },
    });

    await expect(guard.canActivate(context)).rejects.toMatchObject({
      message: "Conta inativa ou sessão inválida.",
    });
  });

  it("uses the current database role for active users", async () => {
    tokens.verifyAccess.mockResolvedValue({
      sub: "user-id",
      role: Role.ADMINISTRADOR,
    });
    prisma.user.findUnique.mockResolvedValue({
      id: "user-id",
      role: Role.FUNCIONARIO,
      company: { deletedAt: null },
    });

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toEqual({ id: "user-id", role: Role.FUNCIONARIO });
  });
});
