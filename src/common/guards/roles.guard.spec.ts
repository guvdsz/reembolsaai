import { ExecutionContext, ForbiddenException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { Role } from "../../prisma/generated/enums.js";
import { Roles } from "../decorators/roles.decorator.js";
import { RolesGuard } from "./roles.guard.js";

@Roles([Role.GERENTE])
class ManagerRoute {
  run() {}
}

describe("RolesGuard", () => {
  it("returns an error message in Brazilian Portuguese for insufficient roles", () => {
    const handler = Object.getOwnPropertyDescriptor(
      ManagerRoute.prototype,
      "run",
    )?.value;
    const context = {
      getHandler: () => handler,
      getClass: () => ManagerRoute,
      switchToHttp: () => ({
        getRequest: () => ({ user: { role: Role.FUNCIONARIO } }),
      }),
    } as ExecutionContext;
    const guard = new RolesGuard(new Reflector());

    expect(() => guard.canActivate(context)).toThrow(
      new ForbiddenException("Você não tem permissão para realizar esta ação."),
    );
  });
});
