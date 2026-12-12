import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import type { Response } from "express";
import { AppModule } from "./app.module.js";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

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
    .get("/", (_request: unknown, response: Response) =>
      response.redirect("/docs"),
    );

  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
