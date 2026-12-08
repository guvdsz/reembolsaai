import { Injectable } from "@nestjs/common";
import { SignJWT, jwtVerify } from "jose";
import { Role } from "../prisma/generated/enums.js";

const encoder = new TextEncoder();

@Injectable()
export class TokenService {
  private readonly accessKey = encoder.encode(process.env.JWT_ACCESS_SECRET);
  private readonly refreshKey = encoder.encode(process.env.JWT_REFRESH_SECRET);

  signAccess(userId: string, role: Role) {
    return new SignJWT({ role })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime("15m")
      .sign(this.accessKey);
  }

  signRefresh(userId: string, tokenVersion: number) {
    return new SignJWT({ tv: tokenVersion })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime("7d")
      .sign(this.refreshKey);
  }

  async verifyAccess(token: string) {
    const { payload } = await jwtVerify(token, this.accessKey, {
      algorithms: ["HS256"],
    });
    return payload; // payload.sub = id do usuário
  }

  async verifyRefresh(token: string) {
    const { payload } = await jwtVerify<{ tv: number }>(
      token,
      this.refreshKey,
      {
        algorithms: ["HS256"],
      },
    );
    return payload; // payload.sub e payload.tv
  }
}
