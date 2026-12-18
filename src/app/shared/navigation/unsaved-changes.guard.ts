import { inject } from '@angular/core';
import type { CanDeactivateFn } from '@angular/router';

import { ConfirmService } from '@shared/ui/confirm-dialog/confirm.service';

export interface HasUnsavedChanges {
  hasUnsavedChanges(): boolean;
  unsavedChangesText?(): string;
}

export const unsavedChangesGuard: CanDeactivateFn<HasUnsavedChanges> = (component) =>
  !component.hasUnsavedChanges() ||
  inject(ConfirmService).confirm({
    title: 'Уйти со страницы?',
    text: component.unsavedChangesText?.() ?? 'Введенные данные не сохранятся.',
    confirmLabel: 'Уйти',
    tone: 'danger',
  });
