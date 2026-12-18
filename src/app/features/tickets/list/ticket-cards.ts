import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import type { TicketSummaryDto } from '@core/api/models';
import { PriorityBadge } from '@shared/ui/priority-badge/priority-badge';
import { RelativeTime } from '@shared/ui/relative-time/relative-time';
import { SlaIndicator } from '@shared/ui/sla-indicator/sla-indicator';
import { StatusBadge } from '@shared/ui/status-badge/status-badge';
import { UserAvatar } from '@shared/ui/user-avatar/user-avatar';

@Component({
  selector: 'hd-ticket-cards',
  imports: [PriorityBadge, RelativeTime, RouterLink, SlaIndicator, StatusBadge, UserAvatar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul>
      @for (ticket of tickets(); track ticket.id) {
        <li
          [class.hd-row--warning]="ticket.sla.state === 'WARNING'"
          [class.hd-row--breached]="ticket.sla.state === 'BREACHED'"
        >
          <span class="number hd-mono">{{ ticket.number }}</span>
          <a class="title-link" [routerLink]="['/tickets', ticket.id]" [state]="{ hdListUrl: listUrl() }">{{
            ticket.title
          }}</a>
          <div class="line">
            <hd-status-badge [status]="ticket.status" />
            <hd-priority-badge [priority]="ticket.priority" />
            <hd-sla-indicator [sla]="ticket.sla" />
          </div>
          <div class="line">
            <hd-user-avatar [user]="ticket.assignee" />
            <hd-relative-time [value]="ticket.createdAt" />
          </div>
        </li>
      }
    </ul>
  `,
  styles: `
    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      position: relative;
      display: grid;
      gap: var(--space-2);
      padding: var(--space-3);
      border-bottom: 1px solid var(--color-border);
      font-size: var(--font-size-sm);
    }

    .number {
      color: var(--color-text-muted);
      font-size: var(--font-size-xs);
    }

    .title-link {
      color: var(--color-text);
      font-size: var(--font-size-md);
      font-weight: 600;
      text-decoration: none;
      overflow-wrap: anywhere;
    }

    .title-link::after {
      position: absolute;
      inset: 0;
      content: '';
    }

    a.title-link:focus-visible {
      outline: none;
    }

    a.title-link:focus-visible::after {
      outline: 2px solid var(--color-focus);
      outline-offset: -2px;
    }

    .line {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2) var(--space-3);
    }
  `,
})
export class TicketCards {
  readonly tickets = input.required<TicketSummaryDto[]>();
  readonly listUrl = input.required<string>();
}
