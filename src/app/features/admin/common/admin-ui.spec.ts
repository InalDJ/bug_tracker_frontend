import type { BreakpointObserver } from '@angular/cdk/layout';
import { ChangeDetectionStrategy, Component, Injector, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import {
  adminDialogConfig,
  focusAfterRender,
  focusFirstInvalid,
  formatMinutes,
  minutesToParts,
  partsToMinutes,
} from './admin-ui';

@Component({
  template: `
    <button type="button" id="target">Цель</button>
    <h2 tabindex="-1">Заголовок</h2>
    <input class="ng-valid" id="ok" />
    <input class="ng-invalid" id="bad" />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Host {
  readonly injector = inject(Injector);
}

describe('admin ui helpers', () => {
  const breakpoints = (mobile: boolean) => ({ isMatched: () => mobile }) as unknown as BreakpointObserver;

  it('builds a desktop dialog config', () => {
    const trigger = document.createElement('button');
    expect(adminDialogConfig(breakpoints(false), { a: 1 }, trigger)).toEqual({
      data: { a: 1 },
      autoFocus: 'first-tabbable',
      restoreFocus: trigger,
      width: '36rem',
    });
  });

  it('builds a full screen config on mobile', () => {
    expect(adminDialogConfig(breakpoints(true), null)).toMatchObject({
      restoreFocus: true,
      width: '100vw',
      height: '100dvh',
    });
  });

  it('focuses a connected element, otherwise the fallback', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const { injector } = fixture.componentInstance;
    const target = root.querySelector<HTMLElement>('#target');
    const heading = () => root.querySelector('h2');

    focusAfterRender(injector, target, heading);
    TestBed.tick();
    expect(document.activeElement).toBe(target);

    focusAfterRender(injector, document.createElement('button'), heading);
    TestBed.tick();
    expect(document.activeElement).toBe(heading());
  });

  it('focuses the first invalid control', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    focusFirstInvalid(root, fixture.componentInstance.injector);
    TestBed.tick();

    expect(document.activeElement?.id).toBe('bad');
  });

  it.each([
    [30, '30 мин'],
    [240, '4 ч'],
    [90, '1 ч 30 мин'],
  ])('formats %s minutes', (total, text) => {
    expect(formatMinutes(total)).toBe(text);
  });

  it('converts minutes to parts and back', () => {
    expect(minutesToParts(90)).toEqual({ hours: 1, minutes: 30 });
    expect(minutesToParts(null)).toEqual({ hours: null, minutes: null });
    expect(partsToMinutes(1, 30)).toBe(90);
    expect(partsToMinutes(null, null)).toBe(0);
  });
});
