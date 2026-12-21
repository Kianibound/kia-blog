import {
  Controller,
  Get,
  Headers,
  UnauthorizedException,
} from '@nestjs/common';
import { AppService } from './app.service';
import { PrismaService } from './database/prisma.service';
import { ApiHeader, ApiResponse } from '@nestjs/swagger';
import { timingSafeSecretEqual } from './common/security/http-security';

const healthResponseSchema = {
  type: 'object',
  required: ['status'],
  properties: {
    status: { type: 'string', enum: ['ok'] },
  },
};

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly prisma: PrismaService,
  ) {}

  @ApiResponse({
    status: 200,
    content: { 'text/html': { schema: { type: 'string' } } },
  })
  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  /**
   * Public liveness probe. Deliberately minimal (`{ status: 'ok' }`): no
   * timestamp, version or dependency detail for unauthenticated callers.
   */
  @ApiResponse({ status: 200, schema: healthResponseSchema })
  @Get('health')
  getHealth() {
    return { status: 'ok' };
  }

  /**
   * Database round-trip used by the keep-alive script/cron to wake the
   * database compute. Because it runs a real query it is not public: callers
   * must send `x-health-secret` matching the `HEALTH_CHECK_SECRET` env value
   * (timing-safe compare, fail-closed when the env value is unset).
   */
  @ApiHeader({
    name: 'x-health-secret',
    required: true,
    description: 'Shared secret matching the HEALTH_CHECK_SECRET env value.',
  })
  @ApiResponse({ status: 200, schema: healthResponseSchema })
  @ApiResponse({
    status: 401,
    description: 'Missing or invalid health secret.',
  })
  @Get('health/db')
  async getDbHealth(@Headers('x-health-secret') healthSecret?: string) {
    if (
      !timingSafeSecretEqual(healthSecret, process.env.HEALTH_CHECK_SECRET)
    ) {
      throw new UnauthorizedException();
    }
    // Runs a real query so a keep-alive ping wakes the database compute.
    await this.prisma.$queryRaw`SELECT 1`;
    return { status: 'ok' };
  }
}
