import { inject } from '@angular/core';
import { CanActivateChildFn, CanActivateFn, Router } from '@angular/router';

import type { UserRole } from '../api/models';
import { START_URL } from './access';
import { AuthService } from './auth.service';

export const authGuard: CanActivateFn & CanActivateChildFn = (_route, state) => {
  const router = inject(Router);
  return inject(AuthService).currentUser()
    ? true
    : router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
};

export const passwordChangeGuard: CanActivateChildFn = () => {
  const router = inject(Router);
  return inject(AuthService).currentUser()?.mustChangePassword ? router.parseUrl('/change-password') : true;
};

export const guestGuard: CanActivateFn = () => {
  const router = inject(Router);
  const user = inject(AuthService).currentUser();
  if (!user) {
    return true;
  }
  return router.parseUrl(user.mustChangePassword ? '/change-password' : START_URL[user.role]);
};

export const roleGuard: CanActivateFn = (route) => {
  const router = inject(Router);
  const user = inject(AuthService).currentUser();
  const roles = route.data['roles'] as readonly UserRole[] | undefined;
  if (!roles || (user && roles.includes(user.role))) {
    return true;
  }
  return router.parseUrl('/forbidden');
};

export const startPageGuard: CanActivateFn = () => {
  const router = inject(Router);
  const user = inject(AuthService).currentUser();
  return router.parseUrl(user ? START_URL[user.role] : '/login');
};
