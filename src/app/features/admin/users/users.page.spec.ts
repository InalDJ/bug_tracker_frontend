import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';

import type { PageResponse, UserDto } from '@core/api/models';
import { AuthService } from '@core/auth/auth.service';
import { ROLE_LABEL } from '@shared/format/labels';
import { NotifyService } from '@shared/notify/notify.service';

import { UsersPage } from './users.page';

function user(id: number, username: string, patch: Partial<UserDto> = {}): UserDto {
  return {
    id,
    username,
    fullName: `Имя ${username}`,
    email: `${username}@example.com`,
    role: 'REQUESTER',
    active: true,
    mustChangePassword: false,
    createdAt: '2026-01-01T09:00:00',
    lastLoginAt: null,
    groups: [],
    ...patch,
  };
}

const ADMIN = user(1, 'admin', { role: 'ADMIN' });
const OTHER = user(2, 'user');

function pageOf(content: UserDto[]): PageResponse<UserDto> {
  return { content, page: 0, size: 20, totalElements: content.length, totalPages: 1 };
}

describe('UsersPage', () => {
  let fixture: ComponentFixture<UsersPage>;
  let http: HttpTestingController;
  const notify = { success: vi.fn(), error: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { currentUser: signal(ADMIN) } },
        { provide: NotifyService, useValue: notify },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(UsersPage);
    fixture.detectChanges();
  });

  afterEach(async () => {
    vi.useRealTimers();
    // Иначе MatDialog закроет диалог при разрушении инжектора и вернет фокус на кнопку: ripple падает с NG0205.
    const dialog = TestBed.inject(MatDialog);
    dialog.closeAll();
    await eventually(() => expect(dialog.openDialogs).toHaveLength(0));
  });

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;

  function usersRequest(): TestRequest {
    return http.expectOne((request) => request.method === 'GET' && request.url === '/api/admin/users');
  }

  function load(): void {
    usersRequest().flush(pageOf([ADMIN, OTHER]));
    http.expectOne('/api/admin/groups').flush([]);
    fixture.detectChanges();
  }

  function render(): void {
    fixture.detectChanges();
    TestBed.tick();
  }

  function eventually<T>(check: () => T): Promise<T> {
    return vi.waitFor(() => {
      render();
      return check();
    });
  }

  function find(selector: string, text: string): HTMLElement {
    const found = Array.from(document.querySelectorAll<HTMLElement>(selector)).find(
      (element) => element.textContent?.trim() === text,
    );
    if (!found) {
      throw new Error(`No ${selector} with text "${text}"`);
    }
    return found;
  }

  function rowTrigger(username: string): HTMLButtonElement {
    const trigger = root().querySelector<HTMLButtonElement>(`button[aria-label="Действия: ${username}"]`);
    if (!trigger) {
      throw new Error(`No row menu for ${username}`);
    }
    return trigger;
  }

  function openMenu(username: string): HTMLButtonElement {
    const trigger = rowTrigger(username);
    trigger.focus();
    trigger.click();
    render();
    return trigger;
  }

  function type(selector: string, value: string): void {
    const input = document.querySelector<HTMLInputElement>(selector);
    if (!input) {
      throw new Error(`No input ${selector}`);
    }
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  function choose(selector: string, option: string): void {
    document.querySelector<HTMLElement>(selector)?.click();
    render();
    find('mat-option', option).click();
    render();
  }

  async function deactivate(): Promise<{ trigger: HTMLButtonElement; put: TestRequest }> {
    const trigger = openMenu('user');
    find('.mat-mdc-menu-item', 'Деактивировать').click();
    const confirm = await eventually(() => find('mat-dialog-container button', 'Деактивировать'));
    confirm.click();
    const put = await eventually(() => http.expectOne('/api/admin/users/2'));
    return { trigger, put };
  }

  it('requests the first page', () => {
    const request = usersRequest();
    expect(request.request.params.toString()).toBe('page=0&size=20');
  });

  it('does not create a user while the groups are loading', () => {
    usersRequest().flush(pageOf([ADMIN]));
    render();
    const create = find('button', 'Создать пользователя');

    expect(create.getAttribute('aria-disabled')).toBe('true');
    expect(create.hasAttribute('disabled')).toBe(false);
    create.click();
    render();

    expect(document.querySelector('hd-user-dialog')).toBeNull();
  });

  it('sends the debounced search', () => {
    load();
    vi.useFakeTimers();

    type('input[type="search"]', '  iva ');
    vi.advanceTimersByTime(299);
    http.expectNone((request) => request.url === '/api/admin/users');
    vi.advanceTimersByTime(1);

    expect(usersRequest().request.params.get('q')).toBe('iva');
  });

  it('filters by role', () => {
    load();

    choose('.role-filter', ROLE_LABEL.EXECUTOR);

    expect(usersRequest().request.params.get('role')).toBe('EXECUTOR');
  });

  it('shows the temporary password after creation', async () => {
    load();
    find('button', 'Создать пользователя').click();
    await eventually(() => expect(document.querySelector('hd-user-dialog')).not.toBeNull());

    type('hd-user-dialog input[formcontrolname="username"]', 'new.user');
    type('hd-user-dialog input[formcontrolname="fullName"]', 'Новый Пользователь');
    type('hd-user-dialog input[formcontrolname="email"]', 'new.user@example.com');
    choose('hd-user-dialog mat-select[formcontrolname="role"]', ROLE_LABEL.REQUESTER);
    find('hd-user-dialog button', 'Создать').click();

    const created = user(3, 'new.user');
    http
      .expectOne((request) => request.method === 'POST')
      .flush({ user: created, temporaryPassword: 'Tmp123456789' });
    const refresh = await eventually(() => usersRequest());
    refresh.flush(pageOf([ADMIN, OTHER, created]));

    await eventually(() =>
      expect(document.querySelector('[data-testid="temporary-password"]')?.textContent?.trim()).toBe(
        'Tmp123456789',
      ),
    );
    expect(TestBed.inject(MatDialog).openDialogs.at(-1)?.disableClose).toBe(true);
  });

  it('offers only editing for the own row', () => {
    load();

    openMenu('admin');

    const items = Array.from(document.querySelectorAll('.mat-mdc-menu-item'));
    expect(items.map((item) => item.textContent?.trim())).toEqual(['Редактировать']);
  });

  it('deactivates a user and returns focus to the row trigger', async () => {
    load();

    const { trigger, put } = await deactivate();
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toMatchObject({ active: false, role: 'REQUESTER', groupIds: [] });
    put.flush({ ...OTHER, active: false });
    const refresh = await eventually(() => usersRequest());
    trigger.blur();
    refresh.flush(pageOf([ADMIN, { ...OTHER, active: false }]));

    await eventually(() => expect(document.activeElement).toBe(trigger));
    expect(notify.success).toHaveBeenCalledWith('Пользователь деактивирован');
  });

  it('reports the last administrator conflict', async () => {
    load();

    const { put } = await deactivate();
    put.flush(
      { title: 'Конфликт', status: 409, code: 'LAST_ADMIN', detail: 'Нужен администратор.' },
      { status: 409, statusText: 'Conflict' },
    );

    await eventually(() => expect(notify.error).toHaveBeenCalledWith('Нужен администратор.'));
  });
});
