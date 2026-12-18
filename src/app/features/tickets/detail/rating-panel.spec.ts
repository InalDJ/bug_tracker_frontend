import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import type { TicketDto } from '@core/api/models';
import { NotifyService } from '@shared/notify/notify.service';

import { RatingPanel } from './rating-panel';

function ticket(canRate: boolean, rating: TicketDto['rating'] = null): TicketDto {
  return { id: 5, rating, permissions: { canRate } } as TicketDto;
}

describe('RatingPanel', () => {
  const notify = { success: vi.fn() };
  let http: HttpTestingController;

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: NotifyService, useValue: notify },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  // `whenStable` ждал бы незавершенные запросы, поэтому только `detectChanges`.
  function setup(value: TicketDto) {
    const fixture = TestBed.createComponent(RatingPanel);
    fixture.componentRef.setInput('ticket', value);
    const rated = vi.fn();
    fixture.componentInstance.rated.subscribe(rated);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const send = () => {
      host.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
      fixture.detectChanges();
    };
    return { fixture, host, rated, send };
  }

  it('requires a score', () => {
    const { host, send } = setup(ticket(true));

    send();

    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Выберите оценку');
  });

  it('posts the score and reports the rated ticket', () => {
    const { host, rated, send } = setup(ticket(true));
    const result = ticket(false, { score: 4, comment: null, ratedAt: '2026-06-18T10:00:00Z' });

    host.querySelectorAll<HTMLInputElement>('input[type="radio"]')[3]!.click();
    send();
    const request = http.expectOne('/api/tickets/5/rating');
    request.flush(result);

    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ score: 4 });
    expect(notify.success).toHaveBeenCalledWith('Спасибо за оценку');
    expect(rated).toHaveBeenCalledWith(result);
  });

  it('shows the reason and reports a stale ticket on 409', () => {
    const { fixture, host, rated, send } = setup(ticket(true));
    const stale = vi.fn();
    fixture.componentInstance.stale.subscribe(stale);

    host.querySelectorAll<HTMLInputElement>('input[type="radio"]')[3]!.click();
    send();
    http
      .expectOne('/api/tickets/5/rating')
      .flush(
        { status: 409, title: 'Conflict', code: 'ALREADY_RATED', detail: 'Оценка уже выставлена' },
        { status: 409, statusText: 'Conflict' },
      );
    fixture.detectChanges();

    expect(host.textContent).toContain('Оценка уже выставлена');
    expect(stale).toHaveBeenCalledOnce();
    expect(rated).not.toHaveBeenCalled();
  });

  it('shows the rating read-only', () => {
    const { host } = setup(ticket(false, { score: 5, comment: 'Отлично', ratedAt: '2026-06-18T10:00:00Z' }));

    expect(host.textContent).toContain('Оценка: 5 из 5');
    expect(host.textContent).toContain('Отлично');
    expect(host.querySelector('input')).toBeNull();
  });

  it('renders nothing without a rating or the right to rate', () => {
    const { host } = setup(ticket(false));

    expect(host.querySelector('section')).toBeNull();
  });
});
