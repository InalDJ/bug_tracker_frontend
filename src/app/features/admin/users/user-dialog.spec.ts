import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';

import type { UserDto } from '@core/api/models';

import { UserDialog, UserDialogData } from './user-dialog';

const ADMIN: UserDto = {
  id: 1,
  username: 'admin',
  fullName: 'Администратор',
  email: 'admin@example.com',
  role: 'ADMIN',
  active: true,
  mustChangePassword: false,
  createdAt: '2026-01-01T09:00:00',
  lastLoginAt: null,
  groups: [],
};

const LOOKUPS = { groups: [{ id: 1, name: 'Сети', members: [], categoryIds: [] }], selfId: 1 };

describe('UserDialog', () => {
  let http: HttpTestingController;
  let ref: MatDialogRef<UserDialog>;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });

  async function open(data: UserDialogData = { mode: 'create', ...LOOKUPS }): Promise<void> {
    ref = TestBed.inject(MatDialog).open(UserDialog, { data });
    TestBed.tick();
    await firstValueFrom(ref.afterOpened());
  }

  const form = () => ref.componentInstance['form'];

  function element<T extends HTMLElement = HTMLElement>(selector: string): T {
    const found = document.querySelector<T>(`hd-user-dialog ${selector}`);
    if (!found) {
      throw new Error(`No element ${selector}`);
    }
    return found;
  }

  const submitButton = () => element<HTMLButtonElement>('button[type="submit"]');

  function submit(): void {
    submitButton().click();
    TestBed.tick();
  }

  function fill(role: 'REQUESTER' | 'EXECUTOR' = 'REQUESTER'): void {
    form().patchValue({ username: 'new.user', fullName: 'Новый', email: 'new@example.com', role });
  }

  function fail(status: number, code: string, errors?: { field: string; message: string }[]): void {
    http
      .expectOne((request) => request.url.startsWith('/api/admin/users'))
      .flush(
        { title: 'Ошибка', status, code, detail: 'Подробности ошибки', errors },
        { status, statusText: 'Error' },
      );
  }

  function shows(selector: string, message: string): Promise<void> {
    return vi.waitFor(() => {
      TestBed.tick();
      const control = element(selector);
      expect(control.closest('mat-form-field')?.textContent).toContain(message);
      expect(document.activeElement).toBe(control);
    });
  }

  it('shows a taken login under the login field and focuses it', async () => {
    await open();
    fill();
    submit();

    fail(409, 'USERNAME_TAKEN', [{ field: 'username', message: 'Логин уже занят' }]);

    await shows('input[formcontrolname="username"]', 'Логин уже занят');
  });

  it('maps a taken e-mail by code without errors[]', async () => {
    await open();
    fill();
    submit();

    fail(409, 'EMAIL_TAKEN');

    await shows('input[formcontrolname="email"]', 'Подробности ошибки');
  });

  it('shows a non-executor error under the groups', async () => {
    await open();
    fill('EXECUTOR');
    form().controls.groupIds.setValue([1]);
    submit();

    fail(422, 'MEMBER_NOT_EXECUTOR', [{ field: 'groupIds', message: 'Только исполнитель' }]);

    await shows('mat-select[formcontrolname="groupIds"]', 'Только исполнитель');
  });

  it('enables groups only for an executor and clears them', async () => {
    await open();
    fill();
    expect(form().controls.groupIds.disabled).toBe(true);

    form().controls.role.setValue('EXECUTOR');
    form().controls.groupIds.setValue([1]);
    expect(form().controls.groupIds.enabled).toBe(true);
    form().controls.role.setValue('REQUESTER');

    expect(form().controls.groupIds.disabled).toBe(true);
    expect(form().getRawValue().groupIds).toEqual([]);
  });

  it('validates a manual password', async () => {
    await open();
    fill();
    element<HTMLInputElement>('input[type="radio"][value="manual"]').click();
    TestBed.tick();
    form().controls.password.setValue('short');
    submit();

    http.expectNone('/api/admin/users');
    await shows('input[formcontrolname="password"]', 'От 8 до 72 символов');

    form().controls.password.setValue('Manual2026');
    submit();
    expect(http.expectOne('/api/admin/users').request.body).toMatchObject({ password: 'Manual2026' });
  });

  it('keeps the own role', async () => {
    await open({ mode: 'edit', user: ADMIN, ...LOOKUPS });
    expect(form().controls.role.disabled).toBe(true);

    submit();

    const request = http.expectOne('/api/admin/users/1');
    expect(request.request.body).toMatchObject({ role: 'ADMIN', active: true });
  });

  it('stays focusable while busy and sends once', async () => {
    await open();
    fill();
    submit();

    expect(submitButton().hasAttribute('disabled')).toBe(false);
    expect(submitButton().getAttribute('aria-disabled')).toBe('true');
    submit();

    http.expectOne('/api/admin/users');
  });

  it('shows the last administrator conflict of the own account in the alert', async () => {
    await open({ mode: 'edit', user: ADMIN, ...LOOKUPS });
    submit();

    fail(409, 'LAST_ADMIN');

    await vi.waitFor(() => {
      TestBed.tick();
      expect(element('hd-inline-alert').textContent).toContain('Подробности ошибки');
    });
  });

  it('cannot be closed while the request is in flight', async () => {
    await open();
    fill();
    const close = vi.spyOn(ref, 'close');
    const cancel = () => element<HTMLButtonElement>('mat-dialog-actions button[type="button"]');
    submit();

    expect(ref.disableClose).toBe(true);
    cancel().click();
    expect(close).not.toHaveBeenCalled();

    fail(500, 'INTERNAL_ERROR');
    TestBed.tick();

    expect(ref.disableClose).toBe(false);
    cancel().click();
    expect(close).toHaveBeenCalled();
  });

  it('closes with the response', async () => {
    await open();
    fill();
    const closed = firstValueFrom(ref.afterClosed());
    submit();

    const response = { user: { ...ADMIN, id: 5 }, temporaryPassword: null };
    http.expectOne('/api/admin/users').flush(response);

    await expect(closed).resolves.toEqual(response);
  });
});
