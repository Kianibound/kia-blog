import { randomUUID } from 'node:crypto';
import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Prisma } from '../../generated/prisma/client';
import { singleHeader } from '../security/http-security';

const SAFE_REQUEST_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

/**
 * Catch-all exception filter: the last line between an unexpected failure and
 * the client.
 *
 * - `HttpException`s pass through unchanged (status and body), plus a
 *   `requestId` for support correlation.
 * - A Prisma unique-constraint violation (`P2002`) that no service translated
 *   becomes the same generic 409 the old Prisma filter produced.
 * - Everything else becomes a generic 500. Stack traces, Prisma error codes
 *   and internal messages are logged server-side with the request id and
 *   never sent to the client.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const request = http.getRequest<Request>();
    const requestId = this.resolveRequestId(request);
    response.setHeader('X-Request-Id', requestId);

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      response.status(status).json(
        typeof body === 'string'
          ? { statusCode: status, message: body, requestId }
          : { ...body, requestId },
      );
      return;
    }

    if (
      exception instanceof Prisma.PrismaClientKnownRequestError &&
      exception.code === 'P2002'
    ) {
      response.status(HttpStatus.CONFLICT).json({
        statusCode: HttpStatus.CONFLICT,
        message: 'A record with this value already exists.',
        error: 'Conflict',
        requestId,
      });
      return;
    }

    this.logger.error(
      `Unhandled exception [${requestId}] ${request.method} ${request.path}`,
      exception instanceof Error ? exception.stack : String(exception),
    );
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error',
      requestId,
    });
  }

  private resolveRequestId(request: Request): string {
    const incoming = singleHeader(request.headers['x-request-id']);
    return incoming && SAFE_REQUEST_ID.test(incoming)
      ? incoming
      : randomUUID();
  }
}
