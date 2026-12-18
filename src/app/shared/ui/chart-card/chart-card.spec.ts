import { ChangeDetectionStrategy, Component, ErrorHandler, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { ChartCard } from './chart-card';

@Component({
  imports: [ChartCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <hd-chart-card heading="Динамика" [empty]="empty()">
      <span chartLegend>Легенда</span>
      <div chartBody class="body">График</div>
      <table chartTable>
        <tbody>
          <tr>
            <td>1</td>
          </tr>
        </tbody>
      </table>
    </hd-chart-card>
  `,
})
class Host {
  readonly empty = signal(false);
}

async function setup() {
  TestBed.configureTestingModule({
    // Спрайт иконок в тесте не регистрируется.
    providers: [{ provide: ErrorHandler, useValue: { handleError: () => undefined } }],
  });
  const fixture = TestBed.createComponent(Host);
  fixture.autoDetectChanges();
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

describe('ChartCard', () => {
  it('labels the section with its heading and puts the table inside details', async () => {
    const { el } = await setup();
    const heading = el.querySelector('h2')!;

    expect(heading.textContent).toContain('Динамика');
    expect(el.querySelector('section')?.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(el.querySelector('.body')).not.toBeNull();
    expect(el.querySelector('details table')).not.toBeNull();
    expect(el.querySelector('summary')?.textContent).toContain('Таблица');
  });

  it('makes the table scroll area focusable and names it by the heading', async () => {
    const { el } = await setup();
    const scroll = el.querySelector('.scroll')!;

    expect(scroll.getAttribute('tabindex')).toBe('0');
    expect(scroll.getAttribute('role')).toBe('group');
    expect(scroll.getAttribute('aria-labelledby')).toBe(el.querySelector('h2')!.id);
  });

  it('replaces the body and the table with the empty text', async () => {
    const { fixture, el } = await setup();

    fixture.componentInstance.empty.set(true);
    await fixture.whenStable();

    expect(el.textContent).toContain('Нет данных за период');
    expect(el.querySelector('.body')).toBeNull();
    expect(el.querySelector('table')).toBeNull();
    expect(el.querySelector('details')).toBeNull();
  });
});
