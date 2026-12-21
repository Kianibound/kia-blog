import { jest } from '@jest/globals';
import {
  ArgumentsHost,
  BadRequestException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { AllExceptionsFilter } from './all-exceptions.filter';

interface CapturedResponse {
  statusCode?: number;
  body?: Record<string, unknown>;
  headers: Record<string, string>;
}

function runFilter(
  exception: unknown,
  requestHeaders: Record<string, string> = {},
): CapturedResponse {
  const captured: CapturedResponse = { headers: {} };
  const response = {
    setHeader: (name: string, value: string) => {
      captured.headers[name] = value;
    },
    status: (statusCode: number) => {
      captured.statusCode = statusCode;
      return {
        json: (body: Record<string, unknown>) => {
          captured.body = body;
        },
      };
    },
  };
  const request = {
    method: 'POST',
    path: '/posts',
    headers: requestHeaders,
  };
  const host = {
    switchToHttp: () => ({
      getResponse: () => response,
      getRequest: () => request,
    }),
  } as unknown as ArgumentsHost;
  new AllExceptionsFilter().catch(exception, host);
  return captured;
}

function prismaError(code: string, message: string): unknown {
  const error = Object.create(
    Prisma.PrismaClientKnownRequestError.prototype,
  ) as { code: string; message: string; stack: string };
  error.code = code;
  error.message = message;
  error.stack = `PrismaClientKnownRequestError: ${message}`;
  return error;
}

describe('AllExceptionsFilter', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('turns unknown errors into a generic 500 with a request id and no leak', () => {
    const captured = runFilter(
      new Error('connect ECONNREFUSED db.internal:5432 password=hunter2'),
    );
    expect(captured.statusCode).toBe(500);
    expect(captured.body).toMatchObject({
      statusCode: 500,
      message: 'Internal server error',
    });
    expect(typeof captured.body?.requestId).toBe('string');
    expect(captured.headers['X-Request-Id']).toBe(captured.body?.requestId);
    const serialized = JSON.stringify(captured.body);
    expect(serialized).not.toContain('ECONNREFUSED');
    expect(serialized).not.toContain('hunter2');
    expect(serialized).not.toContain('stack');
  });

  it('passes HttpExceptions through unchanged apart from the request id', () => {
    const captured = runFilter(
      new BadRequestException(['title must be a string']),
    );
    expect(captured.statusCode).toBe(400);
    expect(captured.body).toMatchObject({
      statusCode: 400,
      message: ['title must be a string'],
      error: 'Bad Request',
    });
    expect(typeof captured.body?.requestId).toBe('string');

    const conflict = runFilter(new ConflictException('Already exists.'));
    expect(conflict.statusCode).toBe(409);
    expect(conflict.body).toMatchObject({ message: 'Already exists.' });
  });

  it('maps Prisma P2002 to the generic 409 without leaking details', () => {
    const captured = runFilter(
      prismaError('P2002', 'Unique constraint failed on fields: (`email`)'),
    );
    expect(captured.statusCode).toBe(409);
    expect(captured.body).toMatchObject({
      statusCode: 409,
      message: 'A record with this value already exists.',
    });
    expect(JSON.stringify(captured.body)).not.toContain('email');
    expect(JSON.stringify(captured.body)).not.toContain('P2002');
  });

  it('maps other Prisma errors to the generic 500 without leaking the code', () => {
    const captured = runFilter(
      prismaError('P2025', 'Record to update not found in table "User"'),
    );
    expect(captured.statusCode).toBe(500);
    expect(captured.body).toMatchObject({ message: 'Internal server error' });
    const serialized = JSON.stringify(captured.body);
    expect(serialized).not.toContain('P2025');
    expect(serialized).not.toContain('User');
  });

  it('echoes a safe incoming x-request-id and replaces an unsafe one', () => {
    const echoed = runFilter(new Error('boom'), {
      'x-request-id': 'req-123_abc.def',
    });
    expect(echoed.body?.requestId).toBe('req-123_abc.def');
    expect(echoed.headers['X-Request-Id']).toBe('req-123_abc.def');

    const replaced = runFilter(new Error('boom'), {
      'x-request-id': 'bad id\r\nInjected: header',
    });
    expect(replaced.body?.requestId).not.toBe('bad id\r\nInjected: header');
    expect(replaced.headers['X-Request-Id']).toBe(replaced.body?.requestId);
  });
});
