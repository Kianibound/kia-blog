import { ProxyAwareThrottlerGuard } from './proxy-aware-throttler.guard';

describe('ProxyAwareThrottlerGuard', () => {
  const originalSecret = process.env.PROXY_SHARED_SECRET;

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.PROXY_SHARED_SECRET;
    } else {
      process.env.PROXY_SHARED_SECRET = originalSecret;
    }
  });

  function trackerFor(request: Record<string, unknown>): Promise<string> {
    const guard = new ProxyAwareThrottlerGuard(
      [],
      // Storage/reflector are unused by getTracker.
      {} as never,
      {} as never,
    );
    return (
      guard as unknown as {
        getTracker(req: Record<string, unknown>): Promise<string>;
      }
    ).getTracker(request);
  }

  it('buckets by forwarded client IP only when the proxy secret matches', async () => {
    process.env.PROXY_SHARED_SECRET = 'proxy-shared-secret';
    await expect(
      trackerFor({
        ip: '203.0.113.10',
        headers: {
          'x-proxy-secret': 'proxy-shared-secret',
          'x-client-ip': '198.51.100.23',
        },
      }),
    ).resolves.toBe('198.51.100.23');
  });

  it('buckets direct callers by their own IP despite spoofed headers', async () => {
    process.env.PROXY_SHARED_SECRET = 'proxy-shared-secret';
    await expect(
      trackerFor({
        ip: '203.0.113.10',
        headers: {
          'x-proxy-secret': 'wrong-secret',
          'x-client-ip': '198.51.100.23',
          'x-forwarded-for': '198.51.100.23',
        },
      }),
    ).resolves.toBe('203.0.113.10');
  });

  it('fails closed when PROXY_SHARED_SECRET is unset', async () => {
    delete process.env.PROXY_SHARED_SECRET;
    await expect(
      trackerFor({
        ip: '203.0.113.10',
        headers: {
          'x-proxy-secret': 'anything',
          'x-client-ip': '198.51.100.23',
        },
      }),
    ).resolves.toBe('203.0.113.10');
  });
});
