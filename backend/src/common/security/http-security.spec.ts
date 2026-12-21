import {
  parseCorsOrigins,
  resolveCorsOptions,
  resolveTrackerIp,
  timingSafeSecretEqual,
} from './http-security';

describe('timingSafeSecretEqual', () => {
  it('matches only the exact secret', () => {
    expect(timingSafeSecretEqual('s3cret-value', 's3cret-value')).toBe(true);
    expect(timingSafeSecretEqual('s3cret-valuf', 's3cret-value')).toBe(false);
    expect(timingSafeSecretEqual('short', 's3cret-value')).toBe(false);
  });

  it('fails closed when the expected secret is unset or empty', () => {
    expect(timingSafeSecretEqual('anything', undefined)).toBe(false);
    expect(timingSafeSecretEqual('anything', '')).toBe(false);
    expect(timingSafeSecretEqual('', '')).toBe(false);
  });

  it('fails closed for missing or duplicated provided values', () => {
    expect(timingSafeSecretEqual(undefined, 's3cret-value')).toBe(false);
    expect(timingSafeSecretEqual('', 's3cret-value')).toBe(false);
    expect(
      timingSafeSecretEqual(['s3cret-value', 's3cret-value'], 's3cret-value'),
    ).toBe(false);
  });
});

describe('CORS resolution', () => {
  it('allows no origin when CORS_ORIGINS is unset or empty', () => {
    expect(resolveCorsOptions(undefined).origin).toBe(false);
    expect(resolveCorsOptions('').origin).toBe(false);
    expect(resolveCorsOptions(' , ,').origin).toBe(false);
  });

  it('never honors a wildcard origin', () => {
    expect(parseCorsOrigins('*')).toEqual([]);
    expect(resolveCorsOptions('*').origin).toBe(false);
    expect(parseCorsOrigins('*,https://example.com')).toEqual([
      'https://example.com',
    ]);
  });

  it('keeps an exact allowlist with credentials off and minimal surface', () => {
    const options = resolveCorsOptions(
      'https://example.com, http://localhost:3001/',
    );
    expect(options.origin).toEqual([
      'https://example.com',
      'http://localhost:3001',
    ]);
    expect(options.credentials).toBe(false);
    expect(options.methods).toEqual([
      'GET',
      'POST',
      'PATCH',
      'DELETE',
      'OPTIONS',
    ]);
    expect(options.allowedHeaders).toEqual(['Authorization', 'Content-Type']);
    expect(options.maxAge).toBeGreaterThan(0);
  });
});

describe('resolveTrackerIp', () => {
  const proxySecret = 'proxy-shared-secret';
  const baseRequest = { ip: '203.0.113.10' };

  it('uses the forwarded client IP only with a valid proxy secret', () => {
    expect(
      resolveTrackerIp(
        {
          ...baseRequest,
          headers: {
            'x-proxy-secret': proxySecret,
            'x-client-ip': '198.51.100.23',
          },
        },
        proxySecret,
      ),
    ).toBe('198.51.100.23');
    expect(
      resolveTrackerIp(
        {
          ...baseRequest,
          headers: {
            'x-proxy-secret': proxySecret,
            'x-client-ip': '2001:db8::1',
          },
        },
        proxySecret,
      ),
    ).toBe('2001:db8::1');
  });

  it('ignores x-client-ip from direct callers without the secret', () => {
    expect(
      resolveTrackerIp(
        { ...baseRequest, headers: { 'x-client-ip': '198.51.100.23' } },
        proxySecret,
      ),
    ).toBe('203.0.113.10');
    expect(
      resolveTrackerIp(
        {
          ...baseRequest,
          headers: {
            'x-proxy-secret': 'wrong-secret',
            'x-client-ip': '198.51.100.23',
          },
        },
        proxySecret,
      ),
    ).toBe('203.0.113.10');
  });

  it('fails closed when PROXY_SHARED_SECRET is unset', () => {
    expect(
      resolveTrackerIp(
        {
          ...baseRequest,
          headers: {
            'x-proxy-secret': 'anything',
            'x-client-ip': '198.51.100.23',
          },
        },
        undefined,
      ),
    ).toBe('203.0.113.10');
  });

  it('never trusts x-forwarded-for and rejects non-IP forwarded values', () => {
    expect(
      resolveTrackerIp(
        { ...baseRequest, headers: { 'x-forwarded-for': '198.51.100.23' } },
        proxySecret,
      ),
    ).toBe('203.0.113.10');
    expect(
      resolveTrackerIp(
        {
          ...baseRequest,
          headers: {
            'x-proxy-secret': proxySecret,
            'x-client-ip': 'not-an-ip; DROP TABLE',
          },
        },
        proxySecret,
      ),
    ).toBe('203.0.113.10');
  });

  it('falls back to the socket address, then a stable unknown bucket', () => {
    expect(
      resolveTrackerIp({ socket: { remoteAddress: '192.0.2.5' } }, undefined),
    ).toBe('192.0.2.5');
    expect(resolveTrackerIp({}, undefined)).toBe('unknown');
  });
});
