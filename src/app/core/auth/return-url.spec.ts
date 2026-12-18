import { safeReturnUrl } from './return-url';

describe('safeReturnUrl', () => {
  it.each(['/', '/tickets?view=all', '/loginx'])('accepts %s', (url) => {
    expect(safeReturnUrl(url)).toBe(url);
  });

  it.each([
    undefined,
    null,
    42,
    '',
    'https://evil.io',
    '//evil.io',
    '/\\evil.io',
    'javascript:alert(1)',
    '/login',
    '/login?returnUrl=/x',
    '/change-password',
    '/tickets\n',
    `/${'a'.repeat(2000)}`,
  ])('rejects %j', (raw) => {
    expect(safeReturnUrl(raw)).toBeNull();
  });
});
