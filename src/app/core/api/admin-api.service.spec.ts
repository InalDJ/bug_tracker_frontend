import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { Observable } from 'rxjs';

import type {
  CalendarExceptionDto,
  CategoryUpsertRequest,
  GroupUpsertRequest,
  PriorityMatrixDto,
  SettingsDto,
  TemplateUpdateRequest,
  UserCreateRequest,
  UserUpdateRequest,
  WorkScheduleDto,
} from './admin-models';
import { AdminApi } from './admin-api.service';

const user = {} as UserCreateRequest;
const userUpdate = {} as UserUpdateRequest;
const category = {} as CategoryUpsertRequest;
const group = {} as GroupUpsertRequest;
const settings = {} as SettingsDto;
const matrix: PriorityMatrixDto = { entries: [] };
const schedule: WorkScheduleDto = { days: [] };
const exception = { date: '2026-01-01' } as CalendarExceptionDto;
const template = {} as TemplateUpdateRequest;

type Call = (api: AdminApi) => Observable<unknown>;

const CASES: [string, string, Call][] = [
  ['GET', '/api/admin/users', (api) => api.users({})],
  ['GET', '/api/admin/users/5', (api) => api.user(5)],
  ['POST', '/api/admin/users', (api) => api.createUser(user)],
  ['PUT', '/api/admin/users/5', (api) => api.updateUser(5, userUpdate)],
  ['POST', '/api/admin/users/5/reset-password', (api) => api.resetPassword(5)],
  ['GET', '/api/admin/categories', (api) => api.categories()],
  ['POST', '/api/admin/categories', (api) => api.createCategory(category)],
  ['PUT', '/api/admin/categories/5', (api) => api.updateCategory(5, category)],
  ['DELETE', '/api/admin/categories/5', (api) => api.deleteCategory(5)],
  ['GET', '/api/admin/groups', (api) => api.groups()],
  ['POST', '/api/admin/groups', (api) => api.createGroup(group)],
  ['PUT', '/api/admin/groups/5', (api) => api.updateGroup(5, group)],
  ['DELETE', '/api/admin/groups/5', (api) => api.deleteGroup(5)],
  ['GET', '/api/admin/settings', (api) => api.settings()],
  ['PUT', '/api/admin/settings', (api) => api.updateSettings(settings)],
  ['GET', '/api/admin/priority-matrix', (api) => api.priorityMatrix()],
  ['PUT', '/api/admin/priority-matrix', (api) => api.updatePriorityMatrix(matrix)],
  ['GET', '/api/admin/calendar/schedule', (api) => api.schedule()],
  ['PUT', '/api/admin/calendar/schedule', (api) => api.updateSchedule(schedule)],
  ['GET', '/api/admin/calendar/exceptions?year=2026', (api) => api.exceptions(2026)],
  ['PUT', '/api/admin/calendar/exceptions/2026-01-01', (api) => api.putException(exception)],
  ['DELETE', '/api/admin/calendar/exceptions/2026-01-01', (api) => api.deleteException('2026-01-01')],
  ['GET', '/api/admin/notification-templates', (api) => api.templates()],
  [
    'PUT',
    '/api/admin/notification-templates/SLA_WARNING',
    (api) => api.updateTemplate('SLA_WARNING', template),
  ],
  [
    'POST',
    '/api/admin/notification-templates/SLA_WARNING/preview',
    (api) => api.previewTemplate('SLA_WARNING', template),
  ],
  ['GET', '/api/admin/security-events', (api) => api.securityEvents({})],
  ['GET', '/api/admin/email-outbox', (api) => api.emailOutbox({})],
  ['POST', '/api/admin/email-outbox/5/retry', (api) => api.retryEmail(5)],
];

describe('AdminApi', () => {
  let api: AdminApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(AdminApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('covers all 28 endpoints', () => {
    expect(CASES).toHaveLength(28);
  });

  it.each(CASES)('sends %s %s', (method, url, call) => {
    call(api).subscribe();
    const request = http.expectOne((candidate) => candidate.urlWithParams === url);
    expect(request.request.method).toBe(method);
    request.flush(null);
  });

  it.each<[string, Call]>([
    [
      '/api/admin/users?role=ADMIN&active=false&page=1&size=10',
      (a) => a.users({ q: '', role: 'ADMIN', active: false, page: 1, size: 10 }),
    ],
    [
      '/api/admin/security-events?from=2026-01-01&page=0&size=10',
      (a) => a.securityEvents({ from: '2026-01-01', to: undefined, q: '', page: 0, size: 10 }),
    ],
    [
      '/api/admin/email-outbox?status=FAILED&page=0',
      (a) => a.emailOutbox({ status: 'FAILED', page: 0, size: undefined }),
    ],
  ])('omits empty params: %s', (url, call) => {
    call(api).subscribe();
    http.expectOne((candidate) => candidate.urlWithParams === url).flush(null);
  });
});
