import { Body, Controller, Get, HttpCode, Post } from "@nestjs/common";
import { ApiBody, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { Public } from "../common/decorators/public.decorator.js";
import { CurrentUser } from "../common/decorators/current-user.decorator.js";
import { Roles } from "../common/decorators/roles.decorator.js";
import { Role } from "../prisma/generated/enums.js";
import { AUTH_RATE_LIMIT } from "../rate-limit/rate-limit.module.js";
import { AuthService } from "./auth.service.js";
import { loginDtoSchema, type LoginDto } from "./dto/login.dto.js";
import { registerDtoSchema, type RegisterDto } from "./dto/register.dto.js";

@ApiTags("Autenticação")
@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Throttle({ default: AUTH_RATE_LIMIT })
  @Public()
  @Post("login")
  @HttpCode(200)
  login(@Body({ schema: loginDtoSchema }) dto: LoginDto) {
    return this.auth.login(dto.email, dto.password);
  }

  @Roles([Role.GERENTE])
  @Post("register")
  register(@Body({ schema: registerDtoSchema }) dto: RegisterDto) {
    return this.auth.register(dto.email, dto.password, dto.name, dto.companyId);
  }

  @ApiBody({
    schema: {
      type: "object",
      required: ["refreshToken"],
      properties: { refreshToken: { type: "string" } },
    },
  })
  @Throttle({ default: AUTH_RATE_LIMIT })
  @Public()
  @Post("refresh")
  refresh(@Body("refreshToken") refreshToken: string) {
    return this.auth.refresh(refreshToken);
  }

  @Post("logout")
  @HttpCode(204)
  async logout(@CurrentUser("id") userId: string) {
    await this.auth.revokeAll(userId);
  }

  @Get("me")
  async me(@CurrentUser("id") userId: string) {
    return this.auth.me(userId);
  }
}
