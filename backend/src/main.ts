import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { PrismaExceptionFilter } from './common/filters/prisma-exception.filter';
import { resolveCorsOptions } from './common/security/http-security';
import helmet from 'helmet';
import { resolveCspDirectives, setupSwaggerIfEnabled } from './swagger';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Rich documents may reach 262144 bytes; Express defaults to a 100kb JSON
  // body, which rejected large-but-valid articles before validation ran.
  app.useBodyParser('json', { limit: '1mb' });
  app.disable('x-powered-by');
  // Deliberately no `trust proxy`: `x-forwarded-for` from direct callers must
  // stay untrusted. The frontend server forwards the client IP as
  // `x-client-ip`, accepted only with a valid `x-proxy-secret` header (see
  // ProxyAwareThrottlerGuard).

  // Add common security-related HTTP headers. The JSON API gets a deny-all
  // CSP; the relaxed Swagger CSP applies only when Swagger is explicitly
  // enabled via ENABLE_SWAGGER=true (fail-closed, NODE_ENV-independent).
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: resolveCspDirectives(),
      },
    }),
  );

  setupSwaggerIfEnabled(app);

  // Fail-closed CORS: the browser never calls this API directly (the Next.js
  // server does), so with CORS_ORIGINS unset no browser origin is allowed.
  // When set, only the exact listed origins pass, without credentials.
  app.enableCors(resolveCorsOptions());
  // Prisma filter first for known-request errors; the catch-all guarantees a
  // generic 500 + requestId for everything else, in any registration order.
  app.useGlobalFilters(
    new PrismaExceptionFilter(),
    new AllExceptionsFilter(),
  );
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();
