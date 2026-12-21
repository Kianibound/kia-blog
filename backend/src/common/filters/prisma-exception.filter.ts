import { Catch } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { AllExceptionsFilter } from './all-exceptions.filter';

/**
 * Prisma-scoped alias of the catch-all filter, kept for existing imports.
 * It inherits the exact same handling (P2002 -> generic 409, any other
 * Prisma failure -> generic 500 with no code/message leak), so registration
 * order between this filter and `AllExceptionsFilter` cannot reopen the old
 * behavior of rethrowing raw Prisma errors to the client.
 */
@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter extends AllExceptionsFilter {}
