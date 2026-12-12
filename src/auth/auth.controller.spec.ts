import { Test, TestingModule } from "@nestjs/testing";
import { Reflector } from "@nestjs/core";
import { Roles } from "../common/decorators/roles.decorator.js";
import { IS_PUBLIC_KEY } from "../common/decorators/public.decorator.js";
import { Role } from "../prisma/generated/enums.js";
import { AuthController } from "./auth.controller.js";
import { AuthService } from "./auth.service.js";

describe("AuthController", () => {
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

  it("should be defined", () => {
    expect(controller).toBeDefined();
  });

  it("returns the authenticated user profile", async () => {
    const profile = {
      id: "user-id",
      nome: "Pessoa Exemplo",
      email: "pessoa@example.com",
      papel: "FUNCIONARIO",
    };
    me.mockResolvedValue(profile);

    await expect(controller.me("user-id")).resolves.toEqual(profile);
    expect(me).toHaveBeenCalledWith("user-id");
  });

  it("allows only managers to register users", () => {
    const reflector = new Reflector();
    const registerHandler = Object.getOwnPropertyDescriptor(
      AuthController.prototype,
      "register",
    )?.value;

    expect(reflector.get(Roles, registerHandler)).toEqual([Role.GERENTE]);
    expect(reflector.get(IS_PUBLIC_KEY, registerHandler)).not.toBe(true);
  });
});
