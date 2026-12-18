import type { IsoDateTime, SlaTarget, TicketDto } from '@core/api/models';
import { formatDuration } from '@shared/format/duration';
import type { Tone } from '@shared/format/labels';
import { formatDayTime } from '@shared/format/relative';

export interface SlaTargetView {
  due: IsoDateTime;
  tone: Tone;
  label: string;
  text: string;
}

const minutes = (ms: number) => Math.floor(ms / 60_000);

export function slaTargetView(target: SlaTarget, t: TicketDto, now: Date): SlaTargetView {
  const response = target === 'RESPONSE';
  const done = response ? t.sla.firstResponseAt : t.resolvedAt;
  const mark = response ? t.sla.responseBreachedAt : t.sla.resolutionBreachedAt;
  const due = response ? t.sla.responseDueAt : t.sla.resolutionDueAt;

  if (t.status === 'CANCELLED') {
    return { due, tone: 'neutral', label: 'Не применяется', text: '' };
  }
  if (done && !mark) {
    return { due, tone: 'neutral', label: 'Выполнен', text: `Выполнено ${formatDayTime(done)}` };
  }
  const dueTime = Date.parse(due);
  if (mark || now.getTime() >= dueTime) {
    const end = done ? Date.parse(done) : now.getTime();
    // Неразрывные пробелы: длительность не переносится посередине.
    const overdue = formatDuration(minutes(end - dueTime)).replaceAll(' ', '\u00a0');
    return {
      due,
      tone: 'danger',
      label: 'Нарушен',
      text: `Нарушено в ${formatDayTime(mark ?? due)}, просрочка ${overdue}`,
    };
  }
  const text = `Осталось ${formatDuration(minutes(dueTime - now.getTime()))}`;
  return t.sla.state === 'WARNING' && t.sla.activeTarget === target
    ? { due, tone: 'warning', label: 'Под угрозой', text }
    : { due, tone: 'success', label: 'В норме', text };
}
