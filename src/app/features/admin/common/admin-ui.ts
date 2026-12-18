import type { BreakpointObserver } from '@angular/cdk/layout';
import { Injector, afterNextRender } from '@angular/core';
import type { MatDialogConfig } from '@angular/material/dialog';

import { MOBILE_QUERY } from '@shared/ui/breakpoints';

export function adminDialogConfig<D>(
  breakpoints: BreakpointObserver,
  data: D,
  restoreFocus?: HTMLElement | null,
  width = '36rem',
): MatDialogConfig<D> {
  const size = breakpoints.isMatched(MOBILE_QUERY)
    ? { width: '100vw', maxWidth: '100vw', height: '100dvh', maxHeight: '100dvh' }
    : { width };
  return { data, autoFocus: 'first-tabbable', restoreFocus: restoreFocus ?? true, ...size };
}

export function focusAfterRender(
  injector: Injector,
  el: HTMLElement | null | undefined,
  fallback: () => HTMLElement | null | undefined,
): void {
  afterNextRender(() => (el?.isConnected ? el : fallback())?.focus(), { injector });
}

const INVALID = [
  'input.ng-invalid:not(:disabled)',
  'textarea.ng-invalid',
  'mat-select.ng-invalid',
  'mat-radio-group.ng-invalid input',
  'mat-checkbox.ng-invalid input',
  // Ошибки группы контролов: сами поля внутри нее остаются ng-valid.
  '[data-invalid] input:not(:disabled)',
].join(', ');

export function focusFirstInvalid(host: HTMLElement, injector: Injector): void {
  afterNextRender(() => host.querySelector<HTMLElement>(INVALID)?.focus(), { injector });
}

export function formatMinutes(total: number): string {
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (!hours) {
    return `${minutes} мин`;
  }
  return minutes ? `${hours} ч ${minutes} мин` : `${hours} ч`;
}

export function minutesToParts(total: number | null): { hours: number | null; minutes: number | null } {
  return total === null
    ? { hours: null, minutes: null }
    : { hours: Math.floor(total / 60), minutes: total % 60 };
}

export function partsToMinutes(hours: number | null, minutes: number | null): number {
  return (hours ?? 0) * 60 + (minutes ?? 0);
}
