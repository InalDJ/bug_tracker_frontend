import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { NotificationsApi } from './notifications-api.service';

describe('NotificationsApi', () => {
  let api: NotificationsApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(NotificationsApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists with paging and sends unreadOnly only when true', () => {
    api.list({ unreadOnly: true, page: 1, size: 10 }).subscribe();
    const unread = http.expectOne((r) => r.url === '/api/notifications');
    expect(unread.request.method).toBe('GET');
    expect(unread.request.params.get('unreadOnly')).toBe('true');
    expect(unread.request.params.get('page')).toBe('1');
    expect(unread.request.params.get('size')).toBe('10');
    unread.flush(null);

    api.list({ unreadOnly: false, page: 0, size: 20 }).subscribe();
    const all = http.expectOne((r) => r.url === '/api/notifications');
    expect(all.request.params.has('unreadOnly')).toBe(false);
    all.flush(null);
  });

  it('reads the unread count', () => {
    api.unreadCount().subscribe();

    const request = http.expectOne('/api/notifications/unread-count');
    expect(request.request.method).toBe('GET');
    request.flush({ count: 1 });
  });

  it('marks one and all as read', () => {
    api.markRead(7).subscribe();
    api.markAllRead().subscribe();

    for (const url of ['/api/notifications/7/read', '/api/notifications/read-all']) {
      const request = http.expectOne(url);
      expect(request.request.method).toBe('POST');
      expect(request.request.body).toBeNull();
      request.flush(null);
    }
  });
});
