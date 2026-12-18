import type { IsoDate, ReportSummaryDto } from '@core/api/models';
import { PRIORITY_META } from '@shared/format/labels';

import type { Sheet } from '../xlsx/workbook';

function formatDate(date: IsoDate): string {
  return date.split('-').reverse().join('.');
}

export function reportFileName(start: IsoDate, end: IsoDate): string {
  return `report_${start.replaceAll('-', '')}_${end.replaceAll('-', '')}.xlsx`;
}

export function reportSheets(s: ReportSummaryDto): Sheet[] {
  return [
    {
      name: 'Сводка',
      header: ['Показатель', 'Значение'],
      rows: [
        ['Период', `${formatDate(s.period.start)} - ${formatDate(s.period.end)}`],
        ['Всего заявок', s.total],
        ['Закрыто', s.closed],
        ['Среднее время закрытия (мин.)', s.avgResolutionMinutes],
        ['Среднее время первой реакции (мин.)', s.avgFirstResponseMinutes],
        ['Соблюдение SLA (%)', s.sla.compliancePercent],
        ['Нарушений SLA', s.sla.breached],
        ['Нарушений реакции', s.sla.responseBreached],
        ['Средняя оценка', s.rating.avgRating],
        ['Оценок', s.rating.ratedCount],
      ],
    },
    {
      name: 'По категориям',
      header: ['Категория', 'Всего заявок', 'Среднее время закрытия (мин.)', 'Нарушений SLA'],
      rows: s.byCategory.map((r) => [r.categoryName, r.total, r.avgResolutionMinutes, r.slaBreaches]),
    },
    {
      name: 'Динамика',
      header: ['Дата', 'Количество'],
      rows: s.timeline.map((r) => [formatDate(r.bucketStart), r.created]),
    },
    {
      name: 'По приоритетам',
      header: ['Приоритет', 'Всего заявок', 'Закрыто', 'Среднее время закрытия (мин.)', 'Нарушений SLA'],
      rows: s.byPriority.map((r) => [
        PRIORITY_META[r.priority].label,
        r.total,
        r.closed,
        r.avgResolutionMinutes,
        r.slaBreaches,
      ]),
    },
    {
      name: 'По исполнителям',
      header: ['Исполнитель', 'Назначено', 'Закрыто', 'Среднее время закрытия (мин.)', 'Нарушений SLA'],
      rows: s.byAssignee.map((r) => [
        r.fullName,
        r.assigned,
        r.closed,
        r.avgResolutionMinutes,
        r.slaBreaches,
      ]),
    },
  ];
}
