import { Controller, Get, type INestApplication } from "@nestjs/common";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import { Throttle, ThrottlerModule, minutes } from "@nestjs/throttler";
import request from "supertest";
import { ProblemFilter } from "../common/filters/problem.filter.js";
import { ProblemThrottlerGuard } from "./problem-throttler.guard.js";

@Controller()
class LimitedController {
  @Throttle({ default: { ttl: minutes(1), limit: 2 } })
  @Get("limited")
  limited() {
    return { ok: true };
  }
}

describe("rate limiting", () => {
  let app: INestApplication;
  let userId: string | undefined;

  beforeEach(async () => {
    userId = undefined;
    const moduleRef = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ ttl: minutes(1), limit: 100 }])],
      controllers: [LimitedController],
      providers: [
        { provide: APP_FILTER, useClass: ProblemFilter },
        { provide: APP_GUARD, useClass: ProblemThrottlerGuard },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(
      (
        incoming: { user?: { id: string } },
        _response: unknown,
        next: () => void,
      ) => {
        if (userId) incoming.user = { id: userId };
        next();
      },
    );
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it("answers 429 as problem details once the limit is exceeded", async () => {
    await request(app.getHttpServer()).get("/limited").expect(200);
    await request(app.getHttpServer()).get("/limited").expect(200);

    const response = await request(app.getHttpServer())
      .get("/limited")
      .expect(429);

    expect(response.headers["content-type"]).toContain(
      "application/problem+json",
    );
    expect(Number(response.headers["retry-after"])).toBeGreaterThan(0);
    expect(response.body).toMatchObject({
      type: "/errors/too-many-requests",
      title: "Muitas solicitações",
      status: 429,
      instance: "/limited",
      retryAfter: expect.any(Number),
    });
    expect(response.body.detail).toContain("Limite de solicitações excedido");
  });

  it("counts authenticated requests per user instead of per IP", async () => {
    userId = "user-a";
    await request(app.getHttpServer()).get("/limited").expect(200);
    await request(app.getHttpServer()).get("/limited").expect(200);
    await request(app.getHttpServer()).get("/limited").expect(429);

    userId = "user-b";
    await request(app.getHttpServer()).get("/limited").expect(200);
  });
});
