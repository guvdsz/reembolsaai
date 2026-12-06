import { Test, TestingModule } from '@nestjs/testing';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';

describe('AuthController', () => {
  let controller: AuthController;
  const me = vi.fn();

  beforeEach(async () => {
    me.mockReset();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [{ provide: AuthService, useValue: { me } }],
    }).compile();

    controller = module.get<AuthController>(AuthController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('returns the authenticated user profile', async () => {
    const profile = {
      id: 'user-id',
      nome: 'Pessoa Exemplo',
      email: 'pessoa@example.com',
      papel: 'EMPLOYEE',
    };
    me.mockResolvedValue(profile);

    await expect(controller.me('user-id')).resolves.toEqual(profile);
    expect(me).toHaveBeenCalledWith('user-id');
  });
});
