import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { IS_PUBLIC_KEY } from "../decorators/public.decorator.js";
import { TokenService } from "../../token/token.service.js";
import { PrismaService } from "../../prisma/prisma.service.js";

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly tokensService: TokenService,
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) return true;

    const request = context.switchToHttp().getRequest();
    const [type, token] = request.headers.authorization?.split(" ") ?? [];

    if (type !== "Bearer" || !token) {
      throw new UnauthorizedException("Token de acesso ausente.");
    }

    let payload: Awaited<ReturnType<TokenService["verifyAccess"]>>;
    try {
      payload = await this.tokensService.verifyAccess(token);
    } catch {
      throw new UnauthorizedException("Token de acesso inválido ou expirado.");
    }

    if (typeof payload.sub !== "string") {
      throw new UnauthorizedException("Token de acesso inválido ou expirado.");
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        role: true,
        company: { select: { deletedAt: true } },
      },
    });

    if (!user || user.company.deletedAt) {
      throw new UnauthorizedException("Conta inativa ou sessão inválida.");
    }

    request.user = { id: user.id, role: user.role };
    return true;
  }
}
