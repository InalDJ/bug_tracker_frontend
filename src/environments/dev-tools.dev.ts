import { Routes } from '@angular/router';

export const DEV_ROUTES: Routes = [
  {
    path: 'dev/ui',
    title: 'UI-кит',
    loadComponent: () => import('../app/features/dev-ui/dev-ui.page'),
  },
];
