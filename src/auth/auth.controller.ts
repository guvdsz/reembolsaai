import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { AuthService } from './auth.service.js';
import { loginDtoSchema, type LoginDto } from './dto/login.dto.js';
import { registerDtoSchema, type RegisterDto } from './dto/register.dto.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  login(@Body({ schema: loginDtoSchema }) dto: LoginDto) {
    return this.auth.login(dto.email, dto.password);
  }

  @Public()
  @Post('register')
  register(@Body({ schema: registerDtoSchema }) dto: RegisterDto) {
    return this.auth.register(dto.email, dto.password);
  }

  @Public()
  @Post('refresh')
  refresh(@Body('refreshToken') refreshToken: string) {
    return this.auth.refresh(refreshToken);
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@CurrentUser('id') userId: string) {
    await this.auth.revokeAll(userId);
  }

  @Post('me')
  async me(@CurrentUser('id') userId: string) {
    await this.auth.me(userId);
  }
}
