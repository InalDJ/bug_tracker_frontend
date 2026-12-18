import type { BreakpointObserver } from '@angular/cdk/layout';
import type { MatDialogConfig } from '@angular/material/dialog';

import { MOBILE_QUERY } from '@shared/ui/breakpoints';

export function dialogSize(breakpoints: BreakpointObserver, width = '32rem'): MatDialogConfig {
  const size = breakpoints.isMatched(MOBILE_QUERY)
    ? { width: '100vw', maxWidth: '100vw', height: '100dvh', maxHeight: '100dvh' }
    : { width };
  return { ...size, autoFocus: 'first-tabbable', restoreFocus: true };
}
