import { type ExecutionContext, Injectable } from "@nestjs/common";
import { ThrottlerGuard, type ThrottlerLimitDetail } from "@nestjs/throttler";
import { Problem } from "../common/filters/problem.filter.js";

@Injectable()
export class ProblemThrottlerGuard extends ThrottlerGuard {
  // Authenticated requests are counted per user; the rest, per client IP.
  protected override getTracker(request: Record<string, any>): Promise<string> {
    const userId: unknown = request.user?.id;
    return typeof userId === "string"
      ? Promise.resolve(`user:${userId}`)
      : super.getTracker(request);
  }

  protected override throwThrottlingException(
    _context: ExecutionContext,
    detail: ThrottlerLimitDetail,
  ): Promise<void> {
    const retryAfter = detail.timeToBlockExpire;
    throw new Problem(
      "too-many-requests",
      `Limite de solicitações excedido. Tente novamente em ${retryAfter} segundos.`,
      { retryAfter },
    );
  }
}
