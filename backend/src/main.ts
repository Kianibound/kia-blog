import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import { PrismaExceptionFilter } from './common/filters/prisma-exception.filter';
import helmet from 'helmet';
import {
  setupSwaggerForEnvironment,
  swaggerCspDirectives,
} from './swagger';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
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
