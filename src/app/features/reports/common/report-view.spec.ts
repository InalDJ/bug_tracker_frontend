import { describe, expect, it } from 'vitest';

import { emptySummaryFixture, summaryFixture } from './report-fixtures';
import { categoryTable, kpiItems, priorityRows, summaryTable } from './report-view';

describe('report view', () => {
  it('builds KPI items from a full summary', () => {
    expect(kpiItems(summaryFixture())).toEqual([
      { label: 'Всего заявок за период', value: '30' },
      { label: 'Закрыто', value: '5' },
      { label: 'Среднее время закрытия, ч', value: '1,5' },
      { label: 'В срок SLA, 4 из 5', value: '80,0%' },
      { label: 'Среднее время первой реакции, ч', value: '0,5' },
      { label: 'Средняя оценка из 2', value: '4,5' },
    ]);
  });

  it('shows dashes with hints for missing values', () => {
    expect(kpiItems(emptySummaryFixture()).slice(2)).toEqual([
      { label: 'Среднее время закрытия, ч', value: '-', hint: 'Нет закрытых заявок за период' },
      { label: 'В срок SLA', value: '-', hint: 'Нет закрытых заявок за период' },
      { label: 'Среднее время первой реакции, ч', value: '-', hint: 'Нет ответов за период' },
      { label: 'Средняя оценка', value: '-', hint: 'Нет оценок за период' },
    ]);
  });

  it('unites rows of both periods and marks the missing side', () => {
    const [row] = summaryFixture().byCategory;
    const comparison = summaryFixture({
      byCategory: [{ ...row!, categoryId: null, categoryName: 'Без категории', total: 2 }],
    });

    const table = categoryTable(summaryFixture(), comparison);

    expect(table.columns.slice(1, 4).map((c) => c.label)).toEqual([
      'Всего',
      'Всего (сравнение)',
      'Всего: разница',
    ]);
    expect(table.rows.map((r) => r.key)).toEqual(['1', 'none']);
    expect(table.rows[0]!.cells.slice(0, 3).map((c) => c.text)).toEqual(['30', '-', '-']);
    expect(table.rows[1]!.cells.slice(0, 3).map((c) => c.text)).toEqual(['-', '2', '-']);
    expect(table.rows[1]!.cells[0]!.sort).toBeNull();
  });

  it('formats deltas with a sign', () => {
    const rows = summaryTable(emptySummaryFixture(), summaryFixture()).rows;
    const reversed = summaryTable(summaryFixture(), emptySummaryFixture()).rows;
    const texts = (list: typeof rows, key: string) =>
      list.find((r) => r.key === key)!.cells.map((c) => c.text);

    expect(texts(reversed, 'total')).toEqual(['30', '0', '+30']);
    expect(texts(rows, 'total')).toEqual(['0', '30', '−30']);
    expect(texts(rows, 'compliance')).toEqual(['-', '80,0%', '-']);
  });

  it('normalizes priorities to four rows', () => {
    expect(priorityRows(summaryFixture()).map((r) => [r.priority, r.total])).toEqual([
      ['CRITICAL', 0],
      ['HIGH', 0],
      ['MEDIUM', 0],
      ['LOW', 30],
    ]);
  });
});
