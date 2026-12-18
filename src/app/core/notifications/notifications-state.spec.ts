import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { AuthService } from '@core/auth/auth.service';

import { NotificationsState } from './notifications-state';

describe('NotificationsState', () => {
  let state: NotificationsState;
  let http: HttpTestingController;
  const currentUser = signal<{ id: number } | null>({ id: 1 });

  beforeEach(() => {
    currentUser.set({ id: 1 });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { currentUser } },
      ],
    });
    state = TestBed.inject(NotificationsState);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('marks one as read, requests a refresh and completes the result', () => {
    let refreshes = 0;
    const completed = vi.fn();
    state.refreshRequests$.subscribe(() => refreshes++);

    state.markRead(5).subscribe({ complete: completed });
    expect(refreshes).toBe(0);
    expect(completed).not.toHaveBeenCalled();
    const request = http.expectOne('/api/notifications/5/read');
    expect(request.request.method).toBe('POST');
    request.flush(null);

    expect(refreshes).toBe(1);
    expect(completed).toHaveBeenCalledOnce();
  });

  it('errors the markRead result when the POST fails', () => {
    const failed = vi.fn();

    state.markRead(5).subscribe({ error: failed });
    http.expectOne('/api/notifications/5/read').flush({}, { status: 500, statusText: 'Server Error' });

    expect(failed).toHaveBeenCalledOnce();
  });

  it('hides the count of another user', () => {
    state.set(1, 4);
    expect(state.unread()).toBe(4);

    currentUser.set({ id: 2 });

    expect(state.unread()).toBeNull();
  });

  it('sets the count to zero, bumps the version and requests a refresh after marking all as read', () => {
    let refreshes = 0;
    state.refreshRequests$.subscribe(() => refreshes++);
    state.set(1, 4);

    state.markAllRead().subscribe();
    expect(state.unread()).toBe(4);
    http.expectOne('/api/notifications/read-all').flush(null);

    expect(state.unread()).toBe(0);
    expect(state.readAllVersion()).toBe(1);
    expect(refreshes).toBe(1);
  });

  it('does not set the count of a user who signed in while read-all was in flight', () => {
    state.set(1, 4);
    state.markAllRead().subscribe();

    currentUser.set({ id: 2 });
    http.expectOne('/api/notifications/read-all').flush(null);

    expect(state.unread()).toBeNull();
  });
});
