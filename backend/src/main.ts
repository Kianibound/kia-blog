import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import { PrismaExceptionFilter } from './common/filters/prisma-exception.filter';
import helmet from 'helmet';
import {
  setupSwaggerForEnvironment,
  swaggerCspDirectives,
} from './swagger';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Rich documents may reach 262144 bytes; Express defaults to a 100kb JSON
  // body, which rejected large-but-valid articles before validation ran.
  app.useBodyParser('json', { limit: '1mb' });
  // Add common security-related HTTP headers
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: swaggerCspDirectives,
      },
    }),
  );

  setupSwaggerForEnvironment(app);

  const allowedOrigins = process.env.CORS_ORIGINS?.split(',').map((origin) =>
    origin.trim(),
  );

  app.enableCors({
    origin: allowedOrigins,
  });
  app.useGlobalFilters(new PrismaExceptionFilter());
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
