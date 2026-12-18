import type { SlaInfoDto, TicketDto } from '@core/api/models';
import { formatDayTime } from '@shared/format/relative';

import { slaTargetView } from './sla-details';

const NOW = new Date('2026-06-18T12:00:00Z');
const DUE = '2026-06-18T13:10:00Z';
const PAST = '2026-06-18T10:00:00Z';

function ticket(sla: Partial<SlaInfoDto> = {}, patch: Partial<TicketDto> = {}): TicketDto {
  return {
    status: 'IN_PROGRESS',
    resolvedAt: null,
    sla: {
      state: 'OK',
      activeTarget: 'RESOLUTION',
      activeDueAt: DUE,
      responseDueAt: DUE,
      resolutionDueAt: DUE,
      firstResponseAt: null,
      responseBreachedAt: null,
      resolutionBreachedAt: null,
      ...sla,
    },
    ...patch,
  } as TicketDto;
}

describe('slaTargetView', () => {
  it('does not apply to a cancelled ticket', () => {
    const view = slaTargetView('RESOLUTION', ticket({}, { status: 'CANCELLED' }), NOW);

    expect(view).toMatchObject({ tone: 'neutral', label: 'Не применяется' });
  });

  it('reports a target met in time', () => {
    const view = slaTargetView('RESPONSE', ticket({ firstResponseAt: PAST }), NOW);

    expect(view).toEqual({
      due: DUE,
      tone: 'neutral',
      label: 'Выполнен',
      text: `Выполнено ${formatDayTime(PAST)}`,
    });
  });

  it('reports a breach with the overdue time up to completion', () => {
    const view = slaTargetView(
      'RESOLUTION',
      ticket({ resolutionDueAt: PAST, resolutionBreachedAt: PAST }, { resolvedAt: '2026-06-18T10:30:00Z' }),
      NOW,
    );

    expect(view).toMatchObject({
      tone: 'danger',
      label: 'Нарушен',
      text: `Нарушено в ${formatDayTime(PAST)}, просрочка 30\u00a0мин`,
    });
  });

  it('keeps the breach mark after a reopen', () => {
    const view = slaTargetView(
      'RESOLUTION',
      ticket({ resolutionDueAt: PAST, resolutionBreachedAt: PAST }),
      NOW,
    );

    expect(view).toMatchObject({ tone: 'danger', label: 'Нарушен' });
  });

  it('counts the overdue time of a late resolution up to resolvedAt', () => {
    const view = slaTargetView(
      'RESOLUTION',
      ticket(
        { resolutionDueAt: PAST, resolutionBreachedAt: PAST },
        { status: 'RESOLVED', resolvedAt: '2026-06-18T11:00:00Z' },
      ),
      NOW,
    );

    expect(view).toMatchObject({
      tone: 'danger',
      label: 'Нарушен',
      text: expect.stringMatching(/, просрочка 1\sч$/),
    });
  });

  it('treats a passed deadline as breached even without a mark', () => {
    const view = slaTargetView('RESPONSE', ticket({ responseDueAt: PAST }), NOW);

    expect(view.text).toBe(`Нарушено в ${formatDayTime(PAST)}, просрочка 2\u00a0ч`);
  });

  it('warns only about the active target', () => {
    const t = ticket({ state: 'WARNING' });

    expect(slaTargetView('RESOLUTION', t, NOW)).toMatchObject({
      tone: 'warning',
      label: 'Под угрозой',
      text: 'Осталось 1 ч 10 мин',
    });
    expect(slaTargetView('RESPONSE', t, NOW)).toMatchObject({ tone: 'success', label: 'В норме' });
  });
});
