import { Role } from '../prisma/generated/enums.js';
import { TokenService } from './token.service.js';

describe('TokenService', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('includes the user role in the access token payload', async () => {
    vi.stubEnv('JWT_ACCESS_SECRET', 'test-access-secret-at-least-32-bytes');
    vi.stubEnv('JWT_REFRESH_SECRET', 'test-refresh-secret-at-least-32-bytes');
    const tokenService = new TokenService();

    const token = await tokenService.signAccess('user-id', Role.MANAGER);
    const payload = await tokenService.verifyAccess(token);

    expect(payload).toMatchObject({ sub: 'user-id', role: Role.MANAGER });
  });
});
