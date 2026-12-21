import { jest } from '@jest/globals';
import type { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';

import { ROLE } from '../../roles/constants/role.constants';
import { TokenService } from './token.service';

// Signing and verification pin HS256 plus issuer/audience; access and
// refresh tokens carry different audiences.
describe('TokenService JWT pinning', () => {
  const createFixture = () => {
    const jwtService = {
      signAsync: jest.fn(async () => 'signed'),
      verifyAsync: jest.fn(async () => ({ sub: 'user-id' })),
    };
    const configService = {
      getOrThrow: jest.fn(() => 'test-secret-value'),
    };
    const service = new TokenService(
      jwtService as unknown as JwtService,
      configService as unknown as ConfigService,
    );
    return { jwtService, service };
  };

  it('signs access tokens with HS256, issuer and access audience', async () => {
    const { jwtService, service } = createFixture();
    await service.createAccessToken({
      sub: 'user-id',
      email: 'user@example.com',
      role: ROLE.USER,
      sid: 'session-id',
    });
    expect(jwtService.signAsync).toHaveBeenCalledWith(
      expect.objectContaining({ sub: 'user-id' }),
      expect.objectContaining({
        algorithm: 'HS256',
        issuer: 'kia-blog',
        audience: 'kia-blog-access',
      }),
    );
  });

  it('signs refresh tokens with HS256, issuer and refresh audience', async () => {
    const { jwtService, service } = createFixture();
    await service.createRefreshToken({ sub: 'user-id' });
    expect(jwtService.signAsync).toHaveBeenCalledWith(
      expect.objectContaining({ sub: 'user-id', jti: expect.any(String) }),
      expect.objectContaining({
        algorithm: 'HS256',
        issuer: 'kia-blog',
        audience: 'kia-blog-refresh',
      }),
    );
  });

  it('verifies refresh tokens against the pinned parameters only', async () => {
    const { jwtService, service } = createFixture();
    await service.verifyRefreshToken('some-token');
    expect(jwtService.verifyAsync).toHaveBeenCalledWith(
      'some-token',
      expect.objectContaining({
        algorithms: ['HS256'],
        issuer: 'kia-blog',
        audience: 'kia-blog-refresh',
      }),
    );
  });
});
