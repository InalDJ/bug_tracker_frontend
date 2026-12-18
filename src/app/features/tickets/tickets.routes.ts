import { Routes, UrlMatchResult, UrlSegment } from '@angular/router';

import { unsavedChangesGuard } from '@shared/navigation/unsaved-changes.guard';

export function numericId(segments: UrlSegment[]): UrlMatchResult | null {
  return segments.length === 1 && /^\d+$/.test(segments[0]!.path)
    ? { consumed: segments, posParams: { id: segments[0]! } }
    : null;
}

export const TICKET_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Заявки',
    loadComponent: () => import('./list/ticket-list.page').then((m) => m.TicketListPage),
  },
  {
    path: 'new',
    title: 'Новая заявка',
    loadComponent: () => import('./create/ticket-create.page').then((m) => m.TicketCreatePage),
    canDeactivate: [unsavedChangesGuard],
  },
  {
    matcher: numericId,
    title: 'Заявка',
    loadComponent: () => import('./detail/ticket-detail.page').then((m) => m.TicketDetailPage),
    canDeactivate: [unsavedChangesGuard],
  },
];
