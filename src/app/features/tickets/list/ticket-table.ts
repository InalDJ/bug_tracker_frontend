import { ChangeDetectionStrategy, Component, ViewEncapsulation, input, output } from '@angular/core';
import { MatSortModule, Sort } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { RouterLink } from '@angular/router';

import type { TicketSummaryDto } from '@core/api/models';
import { PriorityBadge } from '@shared/ui/priority-badge/priority-badge';
import { RelativeTime } from '@shared/ui/relative-time/relative-time';
import { SlaIndicator } from '@shared/ui/sla-indicator/sla-indicator';
import { StatusBadge } from '@shared/ui/status-badge/status-badge';
import { UserAvatar } from '@shared/ui/user-avatar/user-avatar';

import { categoryPath } from '../shared/ticket-labels';
import type { SortDir, SortField } from './ticket-list-url';

@Component({
  selector: 'hd-ticket-table',
  imports: [
    MatSortModule,
    MatTableModule,
    PriorityBadge,
    RelativeTime,
    RouterLink,
    SlaIndicator,
    StatusBadge,
    UserAvatar,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Внутренняя разметка CdkTable и MatSort; все селекторы ограничены классом хоста.
  encapsulation: ViewEncapsulation.None,
  host: { class: 'hd-ticket-table' },
  templateUrl: './ticket-table.html',
  styleUrl: './ticket-table.scss',
})
export class TicketTable {
  readonly tickets = input.required<TicketSummaryDto[]>();
  readonly requester = input.required<boolean>();
  readonly sortBy = input<SortField>();
  readonly sortDir = input<SortDir>();
  readonly listUrl = input.required<string>();
  readonly sortChange = output<{ sortBy?: SortField | undefined; sortDir?: SortDir | undefined }>();

  protected readonly columns = [
    'id',
    'title',
    'status',
    'priority',
    'category',
    'assignee',
    'createdAt',
    'resolutionDueAt',
  ];
  protected readonly categoryPath = categoryPath;
  protected readonly trackById = (_: number, ticket: TicketSummaryDto) => ticket.id;

  protected onSort({ active, direction }: Sort): void {
    this.sortChange.emit(
      direction === ''
        ? { sortBy: undefined, sortDir: undefined }
        : { sortBy: active as SortField, sortDir: direction },
    );
  }
}
