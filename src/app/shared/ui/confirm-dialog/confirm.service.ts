import { BreakpointObserver } from '@angular/cdk/layout';
import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Observable, map } from 'rxjs';

import { MOBILE_QUERY } from '@shared/ui/breakpoints';

import { ConfirmDialog, ConfirmOptions } from './confirm-dialog';

@Injectable({ providedIn: 'root' })
export class ConfirmService {
  private readonly dialog = inject(MatDialog);
  private readonly breakpoints = inject(BreakpointObserver);

  confirm(options: ConfirmOptions): Observable<boolean> {
    const fullScreen = this.breakpoints.isMatched(MOBILE_QUERY)
      ? { width: '100vw', maxWidth: '100vw', height: '100dvh', maxHeight: '100dvh' }
      : { width: '28rem' };
    return this.dialog
      .open<ConfirmDialog, ConfirmOptions, boolean>(ConfirmDialog, {
        data: options,
        ariaDescribedBy: 'hd-confirm-text',
        autoFocus: 'first-tabbable',
        restoreFocus: true,
        ...fullScreen,
      })
      .afterClosed()
      .pipe(map((result) => result === true));
  }
}
