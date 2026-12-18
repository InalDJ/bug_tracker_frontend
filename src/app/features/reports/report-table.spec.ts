import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { describe, expect, it } from 'vitest';

import type { ReportTableModel } from './common/report-view';
import { ReportTable } from './report-table';

const row = (key: string, value: number | null) => ({
  key,
  header: { text: key, sort: key },
  cells: [{ text: value === null ? '-' : String(value), sort: value }],
});

const MODEL: ReportTableModel = {
  columns: [
    { id: 'name', label: 'Категория', numeric: false },
    { id: 'total', label: 'Всего', numeric: true },
  ],
  rows: [row('b', 2), row('c', null), row('a', 10)],
};

async function setup(model: ReportTableModel = MODEL) {
  TestBed.configureTestingModule({
    providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }],
  });
  const fixture = TestBed.createComponent(ReportTable);
  fixture.componentRef.setInput('model', model);
  fixture.componentRef.setInput('labelledBy', 'title');
  fixture.autoDetectChanges();
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const header = () => el.querySelectorAll<HTMLElement>('thead th')[1]!;
  const sortByTotal = async () => {
    header().click();
    await fixture.whenStable();
  };
  const keys = () => Array.from(el.querySelectorAll('tbody th'), (th) => th.textContent?.trim());
  return { el, header, sortByTotal, keys };
}

describe('ReportTable', () => {
  it('sorts both ways keeping empty values last', async () => {
    const { header, sortByTotal, keys } = await setup();
    expect(keys()).toEqual(['b', 'c', 'a']);

    await sortByTotal();
    expect(keys()).toEqual(['b', 'a', 'c']);
    expect(header().getAttribute('aria-sort')).toBe('ascending');

    await sortByTotal();
    expect(keys()).toEqual(['a', 'b', 'c']);
    expect(header().getAttribute('aria-sort')).toBe('descending');
  });

  it('makes the scroll area focusable and names it', async () => {
    const { el } = await setup();
    const scroll = el.querySelector('.scroll')!;

    expect(scroll.getAttribute('tabindex')).toBe('0');
    expect(scroll.getAttribute('role')).toBe('group');
    expect(scroll.getAttribute('aria-labelledby')).toBe('title');
  });

  it('shows a text for an empty table', async () => {
    const { el } = await setup({ ...MODEL, rows: [] });

    expect(el.querySelector('tbody td')?.textContent?.trim()).toBe('Нет данных за период');
    expect(el.querySelector('tbody td')?.getAttribute('colspan')).toBe('2');
  });
});
