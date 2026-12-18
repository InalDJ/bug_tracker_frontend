import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { KpiList } from './kpi-list';

describe('KpiList', () => {
  it('renders terms before values and hints only when set', async () => {
    const fixture = TestBed.createComponent(KpiList);
    fixture.componentRef.setInput('items', [
      { label: 'Закрыто', value: '5' },
      { label: 'Средняя оценка', value: '-', hint: 'Нет оценок за период' },
    ]);
    fixture.autoDetectChanges();
    await fixture.whenStable();

    const groups = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('dl.kpis > div'));
    const tags = (group: Element) => Array.from(group.children).map((child) => child.tagName);

    expect(groups).toHaveLength(2);
    expect(tags(groups[0]!)).toEqual(['DT', 'DD']);
    expect(tags(groups[1]!)).toEqual(['DT', 'DD', 'DD']);
    expect(groups[0]!.querySelector('dd.value')?.textContent?.trim()).toBe('5');
    expect(groups[1]!.querySelector('dd.hint')?.textContent?.trim()).toBe('Нет оценок за период');
  });
});
