import type { HttpRequest } from '@angular/common/http';

/** Relative URLs only: absolute URLs never get the token. */
export function isApiUrl(url: string): boolean {
  return url === '/api' || url.startsWith('/api/');
}

export function isLoginRequest(request: HttpRequest<unknown>): boolean {
  return request.method === 'POST' && request.url === '/api/auth/login';
}
