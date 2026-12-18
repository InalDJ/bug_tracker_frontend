import { convertToParamMap } from '@angular/router';

import type { TicketCountersDto, UserRole } from '@core/api/models';

import {
  ListState,
  counterFor,
  hasFilters,
  parseListUrl,
  parseTicketRef,
  switchView,
  toApiQuery,
  toQueryParams,
  viewsFor,
  withFilters,
} from './ticket-list-url';

const parse = (params: Record<string, string | string[]>, role: UserRole = 'ADMIN') =>
  parseListUrl(convertToParamMap(params), role);

const COUNTERS: TicketCountersDto = {
  unassigned: 6,
  myActive: 2,
  awaitingRequester: 5,
  resolvedAwaitingConfirmation: 1,
  slaWarning: 3,
  slaBreached: 4,
};

describe('ticket list URL', () => {
  it.each<[string, string | null]>([
    ['20261204-0001', '20261204-0001'],
    [' № 20261204-0001 ', '20261204-0001'],
    ['#20261204-0001', '20261204-0001'],
    ['20261204-10000', '20261204-10000'],
    ['123', null],
    ['20261204', null],
    ['abc 20261204-0001', null],
  ])('reads the ticket number from %s', (value, expected) => {
    expect(parseTicketRef(value)).toBe(expected);
  });

  it.each<[UserRole, ListState]>([
    [
      'REQUESTER',
      {
        view: 'all',
        filters: { q: 'vpn', status: ['NEW', 'CLOSED'], priority: ['HIGH'], createdFrom: '2026-06-01' },
        page: 2,
        size: 50,
        sortBy: 'createdAt',
        sortDir: 'desc',
      },
    ],
    [
      'OPERATOR',
      {
        view: 'queue',
        filters: { categoryId: 3, groupId: 2, sla: 'WARNING', createdTo: '2026-06-18' },
        page: 0,
        size: 20,
      },
    ],
    ['EXECUTOR', { view: 'all', filters: { assigneeId: 4, status: ['NEW'] }, page: 0, size: 100 }],
  ])('round-trips the state of %s', (role, state) => {
    expect(parseListUrl(convertToParamMap(toQueryParams(state)), role)).toEqual(state);
  });

  it('omits defaults from the query params', () => {
    expect(toQueryParams(parse({}, 'OPERATOR'))).toEqual({ view: 'queue' });
  });

  it.each<[UserRole, string]>([
    ['REQUESTER', 'active'],
    ['OPERATOR', 'queue'],
    ['ADMIN', 'all'],
    ['EXECUTOR', 'mine'],
  ])('falls back to the default view of %s', (role, view) => {
    expect(parse({ view: 'nope' }, role).view).toBe(view);
  });

  it('treats a view of another role as unknown', () => {
    expect(parse({ view: 'queue' }, 'REQUESTER').view).toBe('active');
  });

  it('drops invalid values', () => {
    const state = parse({
      view: 'all',
      status: ['NEW', 'NEW', 'BOGUS'],
      priority: 'URGENT',
      categoryId: '-1',
      assigneeId: 'abc',
      createdFrom: '2026-02-31',
      createdTo: '18.06.2026',
      sla: 'MET',
      q: '   ',
      page: '-2',
      size: '33',
      sortBy: 'title',
      sortDir: 'desc',
    });

    expect(state).toEqual({ view: 'all', filters: { status: ['NEW'] }, page: 0, size: 20 });
  });

  it('trims and limits the search text and defaults the sort direction', () => {
    const state = parse({ view: 'all', q: `  ${'a'.repeat(250)}`, sortBy: 'priority', sortDir: 'up' });

    expect(state.filters.q).toHaveLength(200);
    expect(state.sortDir).toBe('asc');
  });

  it('ignores the params locked by the view', () => {
    const state = parse({ view: 'queue', status: 'CLOSED', assigneeId: '3', priority: 'LOW' });

    expect(state.filters).toEqual({ priority: ['LOW'] });
    expect(toApiQuery(state)).toEqual({
      unassigned: true,
      status: ['NEW'],
      priority: ['LOW'],
      page: 0,
      size: 20,
    });
  });

  it('does not let a requester set sla, assignee or group', () => {
    const state = parse({ view: 'all', sla: 'BREACHED', assigneeId: '3', groupId: '1' }, 'REQUESTER');

    expect(state.filters).toEqual({});
    expect(hasFilters(state)).toBe(false);
  });

  it('resets the page when filters change and removes cleared ones', () => {
    const state = parse({ view: 'all', q: 'vpn', page: '3' });

    const next = withFilters(state, { q: undefined, priority: ['LOW'] });

    expect(next.filters).toEqual({ priority: ['LOW'] });
    expect(next.page).toBe(0);
  });

  it('drops the keys locked by the new view when switching', () => {
    const state = parse({ view: 'all', status: 'NEW', q: 'vpn', page: '1' });

    expect(switchView(state, 'mine')).toEqual({ view: 'mine', filters: { q: 'vpn' }, page: 0, size: 20 });
  });

  it('sums the counters of a view', () => {
    expect(counterFor('active', COUNTERS)).toBe(3);
    expect(counterFor('queue', COUNTERS)).toBe(6);
    expect(counterFor('group', COUNTERS)).toBe(6);
    expect(counterFor('all', COUNTERS)).toBeNull();
  });

  it('renames the "all" view for an executor', () => {
    expect(viewsFor('EXECUTOR').map((view) => view.label)).toEqual([
      'Мои',
      'Группа',
      'Ожидают ответа',
      'Все доступные',
    ]);
  });
});
