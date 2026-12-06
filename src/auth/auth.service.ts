import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { TokenService } from '../token/token.service.js';
import { Role } from '../generated/prisma/enums.js';
import { Prisma } from '../generated/prisma/client.js';
import { PasswordService } from './password.service.js';

@Injectable()
export class AuthService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly tokensService: TokenService,
    private readonly passwordService: PasswordService,
  ) {}

  async register(email: string, password: string): Promise<void> {
    const passwordHash = await this.passwordService.hash(password);
    await this.createUser(email, passwordHash);
  }

  async login(email: string, password: string) {
    const user = await this.prismaService.user.findUnique({ where: { email } });
    if (
      !user ||
      !(await this.passwordService.verify(user.passwordHash, password))
    ) {
      throw new UnauthorizedException();
    }
    return this.issuePair(user.id, user.tokenVersion, user.role);
  }

  async refresh(refreshToken: string) {
    let payload;
    try {
      payload = await this.tokensService.verifyRefresh(refreshToken);
    } catch {
      throw new UnauthorizedException();
    }

    const user = await this.prismaService.user.findUnique({
      where: { id: payload.sub },
    });
    if (!user || user.tokenVersion !== payload.tv) {
      throw new UnauthorizedException();
    }
    return this.issuePair(user.id, user.tokenVersion, user.role);
  }

  async revokeAll(userId: string) {
    await this.prismaService.user.update({
      where: { id: userId },
      data: { tokenVersion: { increment: 1 } },
    });
  }

  private async issuePair(userId: string, tokenVersion: number, role: Role) {
    return {
      accessToken: await this.tokensService.signAccess(userId, role),
      refreshToken: await this.tokensService.signRefresh(userId, tokenVersion),
    };
  }

  private async createUser(email: string, passwordHash: string) {
    try {
      return await this.prismaService.user.create({
        data: { email, passwordHash },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Email is already registered');
      }
      throw error;
    }
  }
}
