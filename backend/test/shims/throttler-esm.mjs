// Jest-only bridge for @nestjs/throttler.
//
// Nest 12 ships @nestjs/common as ESM, while @nestjs/throttler 6.7 still ships
// CommonJS that synchronously requires @nestjs/common. Under jest's ESM loader
// that require() can race the app's own import of @nestjs/common ("currently
// being loaded by a concurrent import()"). Awaiting the @nestjs/common import
// before loading the real throttler build keeps the production package intact
// while making the jest module graph deterministic.
import '@nestjs/common';

const throttler = await import('@nestjs/throttler/dist/index.js');

export const Throttle = throttler.Throttle;
export const ThrottlerGuard = throttler.ThrottlerGuard;
export const ThrottlerModule = throttler.ThrottlerModule;
export const ThrottlerStorage = throttler.ThrottlerStorage;
