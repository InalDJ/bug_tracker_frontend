import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { AuthService } from '../auth/auth.service';
import { jwtInterceptor } from './jwt.interceptor';

describe('jwtInterceptor', () => {
  let token: string | null;
  let http: HttpClient;
  let controller: HttpTestingController;

  beforeEach(() => {
    token = 'abc';
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([jwtInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { token: () => token } },
      ],
    });
    http = TestBed.inject(HttpClient);
    controller = TestBed.inject(HttpTestingController);
  });

  afterEach(() => controller.verify());

  function sentHeader(url: string): string | null {
    return controller.expectOne(url).request.headers.get('Authorization');
  }

  it('adds the token to API requests', () => {
    http.get('/api/tickets').subscribe();

    expect(sentHeader('/api/tickets')).toBe('Bearer abc');
  });

  it.each(['/icons/sprite.svg', 'https://x.io/api/a'])('leaves %s without the token', (url) => {
    http.get(url).subscribe();

    expect(sentHeader(url)).toBeNull();
  });

  it('leaves the login request without the token', () => {
    http.post('/api/auth/login', {}).subscribe();

    expect(sentHeader('/api/auth/login')).toBeNull();
  });

  it('sends nothing when there is no token', () => {
    token = null;
    http.get('/api/tickets').subscribe();

    expect(sentHeader('/api/tickets')).toBeNull();
  });

  it('keeps an existing Authorization header', () => {
    http.get('/api/tickets', { headers: { Authorization: 'Bearer other' } }).subscribe();

    expect(sentHeader('/api/tickets')).toBe('Bearer other');
  });
});
