import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import type { NestExpressApplication } from "@nestjs/platform-express";
import type { Request, Response } from "express";
import { AppModule } from "./app.module.js";

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // The platform's proxy is the only hop; without this every client would
  // share the proxy's IP and the same rate-limit counter.
  app.set("trust proxy", 1);

  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle("ReembolsaAI API")
      .setDescription(
        "API de reembolsos com extração e recomendação de comprovantes por IA. " +
          "Autentique-se em `POST /auth/login` e informe o `accessToken` em Authorize. " +
          "`POST /auth/login` e `POST /auth/refresh` não exigem token.",
      )
      .setVersion("1.0.0")
      .addBearerAuth()
      .addSecurityRequirements("bearer")
      .build(),
  );
  SwaggerModule.setup("docs", app, document, {
    jsonDocumentUrl: "openapi.json",
    yamlDocumentUrl: "openapi.yaml",
    customSiteTitle: "ReembolsaAI API",
  });
  app
    .getHttpAdapter()
    .getInstance()
    .get("/", (_request: Request, response: Response) =>
      response.redirect("/docs"),
    );

  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
