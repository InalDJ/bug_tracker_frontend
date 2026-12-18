import { Routes } from '@angular/router';

import { DEV_ROUTES } from '@env/dev-tools';

import { ADMIN_ROLES, NOTIFICATION_ROLES, REPORT_ROLES, TICKET_ROLES } from './core/auth/access';
import {
  authGuard,
  guestGuard,
  passwordChangeGuard,
  roleGuard,
  startPageGuard,
} from './core/auth/auth.guards';

export const routes: Routes = [
  {
    path: 'login',
    title: 'Вход',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'change-password',
    title: 'Смена пароля',
    canActivate: [authGuard],
    loadComponent: () => import('./features/auth/change-password.page').then((m) => m.ChangePasswordPage),
  },
  {
    path: '',
    loadComponent: () => import('@shared/ui/app-shell/app-shell').then((m) => m.AppShell),
    canActivateChild: [authGuard, passwordChangeGuard],
    children: [
      { path: '', pathMatch: 'full', canActivate: [startPageGuard], children: [] },
      {
        path: 'tickets',
        data: { roles: TICKET_ROLES },
        canActivate: [roleGuard],
        loadChildren: () => import('./features/tickets/tickets.routes').then((m) => m.TICKET_ROUTES),
      },
      {
        path: 'analytics',
        title: 'Аналитика',
        data: { roles: REPORT_ROLES },
        canActivate: [roleGuard],
        loadComponent: () => import('./features/analytics/dashboard.page').then((m) => m.DashboardPage),
      },
      {
        path: 'reports',
        title: 'Отчеты',
        data: { roles: REPORT_ROLES },
        canActivate: [roleGuard],
        loadComponent: () => import('./features/reports/reports.page').then((m) => m.ReportsPage),
      },
      {
        path: 'admin',
        data: { roles: ADMIN_ROLES },
        canActivate: [roleGuard],
        loadChildren: () => import('./features/admin/admin.routes').then((m) => m.ADMIN_ROUTES),
      },
      {
        path: 'notifications',
        title: 'Уведомления',
        data: { roles: NOTIFICATION_ROLES },
        canActivate: [roleGuard],
        loadComponent: () =>
          import('./features/notifications/notifications.page').then((m) => m.NotificationsPage),
      },
      {
        path: 'profile',
        title: 'Профиль',
        loadComponent: () => import('./features/profile/profile.page').then((m) => m.ProfilePage),
      },
      ...DEV_ROUTES,
      {
        path: 'forbidden',
        title: 'Нет доступа',
        loadComponent: () => import('./features/errors/forbidden.page').then((m) => m.ForbiddenPage),
      },
    ],
  },
  {
    path: '**',
    title: 'Страница не найдена',
    loadComponent: () => import('./features/errors/not-found.page').then((m) => m.NotFoundPage),
  },
];
