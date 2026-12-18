import type { UserRole } from '@core/api/models';

import { activeNavPath, navItemsFor } from './nav-items';

describe('navItemsFor', () => {
  const labels = (role: UserRole | undefined) => navItemsFor(role).map((item) => item.label);

  it('shows the requester menu with «Мои заявки»', () => {
    expect(labels('REQUESTER')).toEqual(['Мои заявки', 'Новая заявка', 'Уведомления']);
  });

  it('shows the same ticket menu to operators and executors', () => {
    expect(labels('OPERATOR')).toEqual(['Заявки', 'Новая заявка', 'Уведомления']);
    expect(labels('EXECUTOR')).toEqual(['Заявки', 'Новая заявка', 'Уведомления']);
  });

  it('shows only reporting to analysts', () => {
    expect(labels('ANALYST')).toEqual(['Аналитика', 'Отчеты']);
  });

  it('shows all six items to administrators', () => {
    expect(labels('ADMIN')).toEqual([
      'Заявки',
      'Новая заявка',
      'Аналитика',
      'Отчеты',
      'Администрирование',
      'Уведомления',
    ]);
  });

  it('shows nothing without a role', () => {
    expect(labels(undefined)).toEqual([]);
  });
});

describe('activeNavPath', () => {
  it('activates only «Новая заявка» on /tickets/new', () => {
    expect(activeNavPath('/tickets/new')).toBe('/tickets/new');
    expect(activeNavPath('/tickets/new?category=1')).toBe('/tickets/new');
  });

  it('keeps «Заявки» active on the list and ticket routes', () => {
    expect(activeNavPath('/tickets')).toBe('/tickets');
    expect(activeNavPath('/tickets?page=2')).toBe('/tickets');
    expect(activeNavPath('/tickets/15')).toBe('/tickets');
  });

  it('activates nothing outside the menu', () => {
    expect(activeNavPath('/')).toBeUndefined();
    expect(activeNavPath('/ticketsx')).toBeUndefined();
  });
});
