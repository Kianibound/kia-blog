import { jest } from '@jest/globals';
import { UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaService } from './database/prisma.service';

describe('AppController', () => {
  let appController: AppController;
  const queryRaw = jest.fn(async () => [{ '?column?': 1 }]);
  const originalHealthSecret = process.env.HEALTH_CHECK_SECRET;

  beforeEach(async () => {
    queryRaw.mockClear();
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        { provide: PrismaService, useValue: { $queryRaw: queryRaw } },
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  afterEach(() => {
    if (originalHealthSecret === undefined) {
      delete process.env.HEALTH_CHECK_SECRET;
    } else {
      process.env.HEALTH_CHECK_SECRET = originalHealthSecret;
    }
  });

  describe('root', () => {
    it('should return "Hello World!"', () => {
      expect(appController.getHello()).toBe('Hello World!');
    });
  });

  describe('health', () => {
    it('returns only the minimal status payload', () => {
      expect(appController.getHealth()).toEqual({ status: 'ok' });
    });
  });

  describe('db health', () => {
    it('runs a database round-trip with the correct secret', async () => {
      process.env.HEALTH_CHECK_SECRET = 'health-secret-value';
      await expect(
        appController.getDbHealth('health-secret-value'),
      ).resolves.toEqual({ status: 'ok' });
      expect(queryRaw).toHaveBeenCalledTimes(1);
    });

    it('rejects a missing secret without touching the database', async () => {
      process.env.HEALTH_CHECK_SECRET = 'health-secret-value';
      await expect(appController.getDbHealth()).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      await expect(appController.getDbHealth()).rejects.toMatchObject({
        status: 401,
      });
      expect(queryRaw).not.toHaveBeenCalled();
    });

    it('rejects a wrong secret without touching the database', async () => {
      process.env.HEALTH_CHECK_SECRET = 'health-secret-value';
      await expect(
        appController.getDbHealth('wrong-secret-value'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(queryRaw).not.toHaveBeenCalled();
    });

    it('fails closed when HEALTH_CHECK_SECRET is unset', async () => {
      delete process.env.HEALTH_CHECK_SECRET;
      await expect(
        appController.getDbHealth('anything'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      await expect(appController.getDbHealth()).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(queryRaw).not.toHaveBeenCalled();
    });
  });
});
