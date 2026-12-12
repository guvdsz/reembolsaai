import { Role } from "../prisma/generated/enums.js";
import type { TokenService } from "./token.service.js";

describe("TokenService", () => {
  let service: TokenService;

  beforeEach(async () => {
    vi.stubEnv("JWT_ACCESS_SECRET", "access-secret-for-tests-32-bytes!");
    vi.stubEnv("JWT_REFRESH_SECRET", "refresh-secret-for-tests-32-bytes");
    vi.resetModules();

    const { TokenService: TokenServiceClass } =
      await import("./token.service.js");
    service = new TokenServiceClass();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("signs and verifies access tokens with the user's role", async () => {
    const token = await service.signAccess("user-id", Role.FUNCIONARIO);

    await expect(service.verifyAccess(token)).resolves.toMatchObject({
      sub: "user-id",
      role: Role.FUNCIONARIO,
    });
  });

  it("signs and verifies refresh tokens with the token version", async () => {
    const token = await service.signRefresh("user-id", 4);

    await expect(service.verifyRefresh(token)).resolves.toMatchObject({
      sub: "user-id",
      tv: 4,
    });
  });

  it("rejects a token signed with a different key", async () => {
    const token = await service.signAccess("user-id", Role.FUNCIONARIO);
    vi.stubEnv(
      "JWT_ACCESS_SECRET",
      "another-access-secret-that-is-long-enough",
    );
    vi.resetModules();
    const { TokenService: TokenServiceClass } =
      await import("./token.service.js");
    const otherService = new TokenServiceClass();

    await expect(otherService.verifyAccess(token)).rejects.toThrow();
  });
});
