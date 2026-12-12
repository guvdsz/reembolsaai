import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerModule, minutes } from "@nestjs/throttler";
import { ProblemThrottlerGuard } from "./problem-throttler.guard.js";

export const DEFAULT_RATE_LIMIT = { ttl: minutes(1), limit: 60 };
export const AUTH_RATE_LIMIT = { ttl: minutes(1), limit: 5 };
export const RECEIPT_RATE_LIMIT = { ttl: minutes(1), limit: 10 };

// Import after AuthModule: global guards run in module order, and the
// throttler needs request.user to count authenticated requests per user.
@Module({
  imports: [ThrottlerModule.forRoot([DEFAULT_RATE_LIMIT])],
  providers: [{ provide: APP_GUARD, useClass: ProblemThrottlerGuard }],
})
export class RateLimitModule {}
