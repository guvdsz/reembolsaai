import { Injectable, UnauthorizedException } from "@nestjs/common";
import { Problem } from "../common/filters/problem.filter.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { TokenService } from "../token/token.service.js";

import { PasswordService } from "./password.service.js";
import { Prisma, Role } from "../prisma/generated/client.js";

@Injectable()
export class AuthService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly tokensService: TokenService,
    private readonly passwordService: PasswordService,
  ) {}

  async register(
    email: string,
    password: string,
    name: string,
    companyId: string,
  ): Promise<void> {
    const company = await this.prismaService.company.findFirst({
      where: { id: companyId, deletedAt: null },
      select: { id: true },
    });
    if (!company) {
      throw new Problem("not-found", "Empresa não encontrada ou inativa.");
    }

    const passwordHash = await this.passwordService.hash(password);
    await this.createUser(name, email, passwordHash, companyId);
  }

  async login(email: string, password: string) {
    const user = await this.prismaService.user.findUnique({
      where: { email },
      include: { company: { select: { deletedAt: true } } },
    });
    if (
      !user ||
      !(await this.passwordService.verify(user.passwordHash, password)) ||
      user.company.deletedAt
    ) {
      throw new UnauthorizedException("Credenciais inválidas.");
    }
    return this.issuePair(user.id, user.tokenVersion, user.role);
  }

  async refresh(refreshToken: string) {
    let payload;
    try {
      payload = await this.tokensService.verifyRefresh(refreshToken);
    } catch {
      throw new UnauthorizedException(
        "Token de atualização inválido ou expirado.",
      );
    }

    const user = await this.prismaService.user.findUnique({
      where: { id: payload.sub },
      include: { company: { select: { deletedAt: true } } },
    });
    if (!user || user.tokenVersion !== payload.tv || user.company.deletedAt) {
      throw new UnauthorizedException(
        "Token de atualização inválido ou expirado.",
      );
    }
    return this.issuePair(user.id, user.tokenVersion, user.role);
  }

  async revokeAll(userId: string) {
    await this.prismaService.user.update({
      where: { id: userId },
      data: { tokenVersion: { increment: 1 } },
    });
  }

  async me(userId: string) {
    const user = await this.prismaService.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true, role: true },
    });

    if (!user) {
      throw new UnauthorizedException("Usuário não autenticado.");
    }

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    };
  }

  private async issuePair(userId: string, tokenVersion: number, role: Role) {
    const accessToken = await this.tokensService.signAccess(userId, role);
    const refreshToken = await this.tokensService.signRefresh(
      userId,
      tokenVersion,
    );

    const accessPayload = await this.tokensService.verifyAccess(accessToken);
    const refreshPayload = await this.tokensService.verifyRefresh(refreshToken);

    if (
      !accessPayload ||
      !refreshPayload ||
      typeof accessPayload.exp !== "number" ||
      typeof refreshPayload.exp !== "number"
    ) {
      throw new UnauthorizedException(
        "Não foi possível validar os tokens gerados.",
      );
    }

    return {
      accessToken,
      accessTokenExpiresIn: this.getExpiresIn(accessPayload.exp),
      refreshToken,
      refreshTokenExpiresIn: this.getExpiresIn(refreshPayload.exp),
    };
  }

  private getExpiresIn(exp: number): number {
    return Math.max(0, exp - Math.floor(Date.now() / 1000));
  }

  private async createUser(
    name: string,
    email: string,
    passwordHash: string,
    companyId: string,
  ) {
    try {
      return await this.prismaService.user.create({
        data: {
          name,
          email,
          passwordHash,
          company: { connect: { id: companyId } },
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new Problem("email-taken", "Este e-mail já está cadastrado.");
      }
      throw error;
    }
  }
}
