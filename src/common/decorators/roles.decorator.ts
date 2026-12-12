// roles.decorator.ts
import { Reflector } from "@nestjs/core";
import { Role } from "../../prisma/generated/enums.js";

export const Roles = Reflector.createDecorator<Role[]>();
