import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

// Pinned to the Swagger UI version in package-lock.json. No runtime filesystem dependency.
export const swaggerAssetBaseUrl =
  'https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.33.0/';

/**
 * CSP for the JSON API itself: it serves no documents, scripts or frames, so
 * everything is denied. Used whenever Swagger is disabled (the default).
 */
export const apiCspDirectives = {
  defaultSrc: ["'none'"],
  scriptSrc: ["'none'"],
  styleSrc: ["'none'"],
  imgSrc: ["'none'"],
  connectSrc: ["'none'"],
  fontSrc: ["'none'"],
  mediaSrc: ["'none'"],
  objectSrc: ["'none'"],
  frameSrc: ["'none'"],
  frameAncestors: ["'none'"],
  baseUri: ["'none'"],
  formAction: ["'none'"],
};

/** Relaxed CSP that only applies while the Swagger UI is explicitly enabled. */
export const swaggerCspDirectives = {
  defaultSrc: ["'self'"],
  scriptSrc: ["'self'", swaggerAssetBaseUrl],
  styleSrc: ["'self'", "'unsafe-inline'", swaggerAssetBaseUrl],
  imgSrc: ["'self'", 'data:', 'https:'],
  connectSrc: ["'self'"],
  objectSrc: ["'none'"],
  frameAncestors: ["'none'"],
  baseUri: ["'self'"],
  formAction: ["'self'"],
};

/**
 * Swagger is fail-closed: it mounts only when `ENABLE_SWAGGER` is exactly
 * `'true'`, regardless of `NODE_ENV`. A missing/mis-set `NODE_ENV` in
 * production can therefore never expose `/api` or the OpenAPI document.
 */
export function isSwaggerEnabled(
  flag: string | undefined = process.env.ENABLE_SWAGGER,
): boolean {
  return flag === 'true';
}

export function resolveCspDirectives(
  flag: string | undefined = process.env.ENABLE_SWAGGER,
) {
  return isSwaggerEnabled(flag) ? swaggerCspDirectives : apiCspDirectives;
}

export function setupSwagger(app: INestApplication): void {
  const adapter = app.getHttpAdapter();
  // Register before Swagger's static middleware: Vercel may omit its asset directory.
  for (const asset of [
    'swagger-ui.css',
    'swagger-ui-bundle.js',
    'swagger-ui-standalone-preset.js',
    'favicon-16x16.png',
    'favicon-32x32.png',
  ]) {
    adapter.get(`/api/${asset}`, (_request, response) => {
      adapter.redirect(response, 307, `${swaggerAssetBaseUrl}${asset}`);
    });
  }

  const config = new DocumentBuilder()
    .setTitle('Kia Blog API')
    .setDescription(
      'REST API documentation for Kia Blog backend. Server-side Next.js adapters exchange tokens through JSON and forward access tokens as Bearer credentials. Cookies are not accepted by this API. Access tokens require a live session (sid); account status and role are checked on each protected request. Auth exchanges and bearer responses use Cache-Control: private, no-store. See backend README for HttpOnly cookie and CSRF responsibilities.',
    )
    .setVersion('1.0')
    .addBearerAuth(
      { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      'access-token',
    )
    .build();
  const document = SwaggerModule.createDocument(app, config);
  for (const [path, item] of Object.entries(document.paths)) {
    for (const method of ['get', 'post', 'patch', 'delete'] as const) {
      const operation = item[method];
      if (
        !operation ||
        (!path.startsWith('/auth/') && !operation.security?.length)
      )
        continue;
      for (const response of Object.values(operation.responses)) {
        if (!response || '$ref' in response) continue;
        response.headers = {
          ...response.headers,
          'Cache-Control': {
            description:
              'private, no-store for auth exchanges and requests with Bearer credentials',
            schema: { type: 'string', example: 'private, no-store' },
          },
        };
      }
    }
  }
  // Keep the generated initializer and OpenAPI document on the application origin.
  SwaggerModule.setup('api', app, document);
}

/**
 * Mounts the Swagger UI, its asset redirects and the OpenAPI document only
 * when explicitly enabled (`ENABLE_SWAGGER=true`). Returns whether it mounted
 * so bootstrap can pick the matching CSP. `NODE_ENV` plays no role.
 */
export function setupSwaggerIfEnabled(
  app: INestApplication,
  flag: string | undefined = process.env.ENABLE_SWAGGER,
): boolean {
  if (!isSwaggerEnabled(flag)) return false;
  setupSwagger(app);
  return true;
}
