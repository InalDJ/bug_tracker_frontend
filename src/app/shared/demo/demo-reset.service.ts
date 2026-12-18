import { Injectable, InjectionToken, inject } from '@angular/core';
import { filter } from 'rxjs';

import { mockHandle } from '@core/mock/mock-handle';
import { ConfirmService } from '@shared/ui/confirm-dialog/confirm.service';

export const PAGE_RELOAD = new InjectionToken<() => void>('PAGE_RELOAD', {
  providedIn: 'root',
  factory: () => () => location.reload(),
});

@Injectable({ providedIn: 'root' })
export class DemoResetService {
  private readonly confirmService = inject(ConfirmService);
  private readonly reload = inject(PAGE_RELOAD);

  /** Сброс после подтверждения; перезагрузка убирает устаревшие данные с экранов. */
  reset(): void {
    this.confirmService
      .confirm({
        title: 'Сбросить демо-данные?',
        text: 'Все изменения в демо-режиме будут потеряны.',
        confirmLabel: 'Сбросить',
        tone: 'danger',
      })
      .pipe(filter(Boolean))
      .subscribe(() => {
        mockHandle()?.reset();
        this.reload();
      });
  }
}
