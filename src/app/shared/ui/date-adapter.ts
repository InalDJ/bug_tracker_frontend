import { Injectable, Provider } from '@angular/core';
import { provideDateFnsAdapter } from '@angular/material-date-fns-adapter';
import { MAT_DATE_LOCALE } from '@angular/material/core';
import { MatDatepickerIntl } from '@angular/material/datepicker';
import { ru } from 'date-fns/locale/ru';

@Injectable()
export class RuDatepickerIntl extends MatDatepickerIntl {
  override calendarLabel = 'Календарь';
  override openCalendarLabel = 'Открыть календарь';
  override closeCalendarLabel = 'Закрыть календарь';
  override prevMonthLabel = 'Предыдущий месяц';
  override nextMonthLabel = 'Следующий месяц';
  override prevYearLabel = 'Предыдущий год';
  override nextYearLabel = 'Следующий год';
  override prevMultiYearLabel = 'Предыдущие 24 года';
  override nextMultiYearLabel = 'Следующие 24 года';
  override switchToMonthViewLabel = 'Выбрать дату';
  override switchToMultiYearViewLabel = 'Выбрать месяц и год';
  override startDateLabel = 'Начальная дата';
  override endDateLabel = 'Конечная дата';
}

export const DATE_PROVIDERS: Provider[] = [
  provideDateFnsAdapter({
    parse: { dateInput: ['dd.MM.yyyy', 'd.M.yyyy'] },
    display: {
      dateInput: 'dd.MM.yyyy',
      monthYearLabel: 'LLL yyyy',
      dateA11yLabel: 'd MMMM yyyy',
      monthYearA11yLabel: 'LLLL yyyy',
    },
  }),
  { provide: MAT_DATE_LOCALE, useValue: ru },
  { provide: MatDatepickerIntl, useClass: RuDatepickerIntl },
];
