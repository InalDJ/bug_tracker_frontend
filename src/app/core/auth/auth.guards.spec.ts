import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  CanActivateFn,
  GuardResult,
  MaybeAsync,
  Router,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';

import type { UserDto, UserRole } from '../api/models';
import { authGuard, guestGuard, passwordChangeGuard, roleGuard, startPageGuard } from './auth.guards';
import { AuthService } from './auth.service';

const START_PAGES: [UserRole, string][] = [
  ['REQUESTER', '/tickets'],
  ['OPERATOR', '/tickets?view=queue'],
  ['EXECUTOR', '/tickets?view=mine'],
  ['ANALYST', '/analytics'],
  ['ADMIN', '/tickets?view=all'],
];

function userWith(role: UserRole, mustChangePassword = false): UserDto {
  return {
    id: 1,
    username: 'user',
    fullName: 'Иван Петров',
    email: 'user@example.com',
    role,
    active: true,
    mustChangePassword,
    createdAt: '2026-01-01T00:00:00Z',
    lastLoginAt: null,
    groups: [],
  };
}

describe('auth guards', () => {
  const currentUser = signal<UserDto | null>(null);

  beforeEach(() => {
    currentUser.set(null);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: { currentUser } }],
    });
  });

  function run(guard: CanActivateFn, url = '/', data: Record<string, unknown> = {}): true | string {
    const route = { data } as unknown as ActivatedRouteSnapshot;
    const state = { url } as RouterStateSnapshot;
    const result: MaybeAsync<GuardResult> = TestBed.runInInjectionContext(() => guard(route, state));
    return result instanceof UrlTree ? TestBed.inject(Router).serializeUrl(result) : (result as true);
  }

  it('authGuard sends a guest to login with the returnUrl', () => {
    expect(run(authGuard, '/tickets?view=all')).toBe('/login?returnUrl=%2Ftickets%3Fview%3Dall');
  });

  it('authGuard lets a user in', () => {
    currentUser.set(userWith('REQUESTER'));

    expect(run(authGuard)).toBe(true);
  });

  it('passwordChangeGuard holds a user who must change the password', () => {
    expect(run(passwordChangeGuard)).toBe(true);
    currentUser.set(userWith('REQUESTER'));
    expect(run(passwordChangeGuard)).toBe(true);
    currentUser.set(userWith('REQUESTER', true));
    expect(run(passwordChangeGuard)).toBe('/change-password');
  });

  it('guestGuard lets a guest in', () => {
    expect(run(guestGuard)).toBe(true);
  });

  it('guestGuard sends a user who must change the password there', () => {
    currentUser.set(userWith('ADMIN', true));

    expect(run(guestGuard)).toBe('/change-password');
  });

  it.each(START_PAGES)('guestGuard and startPageGuard send %s to %s', (role, url) => {
    currentUser.set(userWith(role));

    expect(run(guestGuard)).toBe(url);
    expect(run(startPageGuard)).toBe(url);
  });

  it('startPageGuard sends a guest to login', () => {
    expect(run(startPageGuard)).toBe('/login');
  });

  it('roleGuard checks the roles of the route', () => {
    const data = { roles: ['ADMIN'] };

    expect(run(roleGuard)).toBe(true);
    expect(run(roleGuard, '/admin', data)).toBe('/forbidden');
    currentUser.set(userWith('REQUESTER'));
    expect(run(roleGuard, '/admin', data)).toBe('/forbidden');
    currentUser.set(userWith('ADMIN'));
    expect(run(roleGuard, '/admin', data)).toBe(true);
  });
});
