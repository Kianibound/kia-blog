import { allowDevAuthLinks } from './dev-auth-links.util';
import { normalizeEmail } from './normalize-email.util';

describe('allowDevAuthLinks', () => {
  it('fails closed when NODE_ENV is unset and no opt-in is given', () => {
    expect(allowDevAuthLinks({})).toBe(false);
    expect(allowDevAuthLinks({ NODE_ENV: 'development' })).toBe(false);
    expect(allowDevAuthLinks({ NODE_ENV: 'test' })).toBe(false);
  });

  it('requires the explicit opt-in outside production', () => {
    expect(
      allowDevAuthLinks({
        ALLOW_DEV_AUTH_LINKS: 'true',
        NODE_ENV: 'development',
      }),
    ).toBe(true);
    expect(allowDevAuthLinks({ ALLOW_DEV_AUTH_LINKS: 'true' })).toBe(true);
    expect(
      allowDevAuthLinks({ ALLOW_DEV_AUTH_LINKS: '1', NODE_ENV: 'development' }),
    ).toBe(false);
  });

  it('never allows dev links in production, opt-in or not', () => {
    expect(
      allowDevAuthLinks({
        ALLOW_DEV_AUTH_LINKS: 'true',
        NODE_ENV: 'production',
      }),
    ).toBe(false);
  });
});

describe('normalizeEmail', () => {
  it('trims and lowercases', () => {
    expect(normalizeEmail('  Owner@Example.COM ')).toBe('owner@example.com');
  });
});
