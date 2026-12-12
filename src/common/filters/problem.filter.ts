import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from "@nestjs/common";
import type { Request, Response } from "express";

const CODES = {
  validation: [400, "Falha na validação"],
  unauthenticated: [401, "Não autenticado"],
  forbidden: [403, "Acesso negado"],
  "not-found": [404, "Não encontrado"],
  "email-taken": [409, "E-mail já cadastrado"],
  "duplicate-file": [409, "Arquivo duplicado"],
  "invalid-state": [409, "Estado inválido"],
  "no-budget": [409, "Orçamento não disponível"],
  "insufficient-budget": [409, "Orçamento insuficiente"],
  "file-too-large": [413, "Arquivo muito grande"],
  "unsupported-type": [415, "Tipo de arquivo não suportado"],
  "missing-fields": [422, "Campos obrigatórios ausentes"],
  "too-many-requests": [429, "Muitas solicitações"],
  "ai-daily-limit": [429, "Limite diário de IA atingido"],
  "ai-monthly-limit": [429, "Limite mensal de IA atingido"],
  "ai-failure": [502, "Falha no processamento por IA"],
  internal: [500, "Erro interno"],
} as const;

export type ProblemCode = keyof typeof CODES;

const BY_STATUS: Record<number, ProblemCode> = {
  400: "validation",
  401: "unauthenticated",
  403: "forbidden",
  404: "not-found",
  413: "file-too-large",
  415: "unsupported-type",
  429: "too-many-requests",
};

export class Problem extends HttpException {
  constructor(
    readonly code: ProblemCode,
    detail: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(detail, CODES[code][0]);
  }
}

@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemFilter.name);

  catch(error: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const problem =
      error instanceof Problem
        ? error
        : error instanceof HttpException
          ? new Problem(
              BY_STATUS[error.getStatus()] ?? "internal",
              error.message,
            )
          : new Problem("internal", "Ocorreu um erro inesperado.");
    const [status, title] = CODES[problem.code];
    if (status >= 500) this.logger.error(error);

    http
      .getResponse<Response>()
      .status(status)
      .type("application/problem+json")
      .json({
        type: `/errors/${problem.code}`,
        title,
        status,
        detail: problem.message,
        instance: http.getRequest<Request>().path,
        ...problem.extra,
      });
  }
}
