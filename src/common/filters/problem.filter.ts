import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

const CODES = {
  validation: [400, 'Validation failed'],
  unauthenticated: [401, 'Unauthenticated'],
  forbidden: [403, 'Forbidden'],
  'not-found': [404, 'Not found'],
  'email-taken': [409, 'Email already registered'],
  'duplicate-file': [409, 'Duplicate file'],
  'invalid-state': [409, 'Invalid state'],
  'no-budget': [409, 'No budget'],
  'insufficient-budget': [409, 'Insufficient budget'],
  'file-too-large': [413, 'File too large'],
  'unsupported-type': [415, 'Unsupported file type'],
  'missing-fields': [422, 'Missing fields'],
  'too-many-requests': [429, 'Too many requests'],
  'ai-daily-limit': [429, 'AI daily limit reached'],
  'ai-failure': [502, 'AI failure'],
  internal: [500, 'Internal error'],
} as const;

export type ProblemCode = keyof typeof CODES;

const BY_STATUS: Record<number, ProblemCode> = {
  400: 'validation',
  401: 'unauthenticated',
  403: 'forbidden',
  404: 'not-found',
  413: 'file-too-large',
  415: 'unsupported-type',
  429: 'too-many-requests',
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
              BY_STATUS[error.getStatus()] ?? 'internal',
              error.message,
            )
          : new Problem('internal', 'An unexpected error occurred.');
    const [status, title] = CODES[problem.code];
    if (status >= 500) this.logger.error(error);

    http
      .getResponse<Response>()
      .status(status)
      .type('application/problem+json')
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
