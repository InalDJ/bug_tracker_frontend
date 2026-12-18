import type { Routes } from '@angular/router';

import { unsavedChangesGuard } from '@shared/navigation/unsaved-changes.guard';

import { AdminShell } from './admin-shell';

export const ADMIN_ROUTES: Routes = [
  {
    path: '',
    component: AdminShell,
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'users' },
      {
        path: 'users',
        title: 'Администрирование: пользователи',
        loadComponent: () => import('./users/users.page').then((m) => m.UsersPage),
      },
      {
        path: 'categories',
        title: 'Администрирование: категории',
        loadComponent: () => import('./categories/categories.page').then((m) => m.CategoriesPage),
      },
      {
        path: 'groups',
        title: 'Администрирование: группы',
        loadComponent: () => import('./groups/groups.page').then((m) => m.GroupsPage),
      },
      {
        path: 'sla',
        title: 'Администрирование: SLA и приоритеты',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./sla/sla.page').then((m) => m.SlaPage),
      },
      {
        path: 'calendar',
        title: 'Администрирование: календарь',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./calendar/calendar.page').then((m) => m.CalendarPage),
      },
      {
        path: 'templates',
        title: 'Администрирование: шаблоны',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./templates/templates.page').then((m) => m.TemplatesPage),
      },
      {
        path: 'journal',
        title: 'Администрирование: журнал',
        loadComponent: () => import('./journal/journal.page').then((m) => m.JournalPage),
      },
    ],
  },
];
