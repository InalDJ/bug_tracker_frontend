const AUTH_PAGES = /^\/(login|change-password)(?=[/?#]|$)/;
// eslint-disable-next-line no-control-regex
const UNSAFE = /[\u0000-\u001f\u007f\\]/;

/** In-app absolute path only; null for anything that could leave the app or loop back to auth pages. */
export function safeReturnUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2000) {
    return null;
  }
  if (!raw.startsWith('/') || raw.startsWith('//') || UNSAFE.test(raw)) {
    return null;
  }
  return AUTH_PAGES.test(raw) ? null : raw;
}
