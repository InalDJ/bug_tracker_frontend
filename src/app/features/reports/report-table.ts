import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { MatSortModule, Sort } from '@angular/material/sort';

import type { ReportRow, ReportTableModel } from './common/report-view';

function sortKey(row: ReportRow, column: number): number | string | null {
  return column === 0 ? row.header.sort : (row.cells[column - 1]?.sort ?? null);
}

/** Пустые значения остаются в конце при любом направлении. */
function compareKeys(a: number | string | null, b: number | string | null, factor: number): number {
  if (a === null || b === null) return Number(a === null) - Number(b === null);
  if (typeof a === 'number' && typeof b === 'number') return (a - b) * factor;
  return String(a).localeCompare(String(b), 'ru') * factor;
}

@Component({
  selector: 'hd-report-table',
  imports: [MatSortModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './report-table.html',
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    .scroll {
      overflow-x: auto;
    }

    .scroll:focus-visible {
      outline: 2px solid var(--color-focus);
      outline-offset: 2px;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      font-size: var(--font-size-sm);
    }

    th,
    td {
      padding: var(--space-2);
      border-bottom: 1px solid var(--color-border);
      text-align: left;
    }

    th {
      color: var(--color-text-muted);
      font-weight: 600;
    }

    thead th {
      vertical-align: bottom;
    }

    tbody th[scope='row'] {
      position: sticky;
      inset-inline-start: 0;
      background: var(--color-surface);
    }

    .num {
      text-align: right;
      font-variant-numeric: tabular-nums;
    }

    .empty {
      color: var(--color-text-muted);
    }
  `,
})
export class ReportTable {
  readonly model = input.required<ReportTableModel>();
  readonly labelledBy = input.required<string>();
  readonly sortable = input(true);

  protected readonly sort = signal<Sort>({ active: '', direction: '' });
  protected readonly rows = computed(() => {
    const { active, direction } = this.sort();
    const { columns, rows } = this.model();
    const index = columns.findIndex((column) => column.id === active);
    if (!direction || index < 0) return rows;
    const factor = direction === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => compareKeys(sortKey(a, index), sortKey(b, index), factor));
  });
}
