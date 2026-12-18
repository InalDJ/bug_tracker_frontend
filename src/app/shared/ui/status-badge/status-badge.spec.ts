import { TestBed } from '@angular/core/testing';
import { MatIconTestingModule } from '@angular/material/icon/testing';

import type { TicketStatus } from '@core/api/models';

import { StatusBadge } from './status-badge';

describe('StatusBadge', () => {
  beforeEach(() => TestBed.configureTestingModule({ imports: [MatIconTestingModule] }));

  it.each<[TicketStatus, string, string]>([
    ['NEW', 'Новая', 'fiber_new'],
    ['IN_PROGRESS', 'В работе', 'autorenew'],
    ['AWAITING_REQUESTER', 'Ожидание', 'hourglass_top'],
    ['RESOLVED', 'Решена', 'task_alt'],
    ['CLOSED', 'Закрыта', 'check_circle'],
    ['CANCELLED', 'Отменена', 'block'],
  ])('shows text and icon for %s', async (status, label, icon) => {
    const fixture = TestBed.createComponent(StatusBadge);
    fixture.componentRef.setInput('status', status);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.textContent?.trim()).toBe(label);
    const matIcon = element.querySelector('mat-icon');
    expect(matIcon?.getAttribute('data-mat-icon-name')).toBe(icon);
    expect(matIcon?.getAttribute('aria-hidden')).toBe('true');
  });
});
