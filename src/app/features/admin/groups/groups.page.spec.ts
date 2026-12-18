import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';

import type { CategoryDto, GroupDto, UserShortDto } from '@core/api/models';
import { NotifyService } from '@shared/notify/notify.service';

import { GroupDialog } from './group-dialog';
import { GroupsPage } from './groups.page';

const CATEGORY = { id: 1, name: 'Периферия', children: [{ id: 2, name: 'Принтеры', children: [] }] };
const GROUP: GroupDto = {
  id: 7,
  name: 'Сети',
  members: [{ id: 3, fullName: 'Дмитрий Волков', role: 'EXECUTOR' } as UserShortDto],
  categoryIds: [2],
};

describe('GroupsPage', () => {
  let fixture: ComponentFixture<GroupsPage>;
  let http: HttpTestingController;
  const notify = { success: vi.fn(), error: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: NotifyService, useValue: notify },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(GroupsPage);
    fixture.detectChanges();
    http.expectOne('/api/admin/groups').flush([GROUP]);
    http.expectOne('/api/admin/categories').flush([CATEGORY as unknown as CategoryDto]);
    fixture.detectChanges();
  });

  // Иначе MatDialog закроет диалог при разрушении инжектора и вернет фокус на кнопку: ripple падает с NG0205.
  afterEach(async () => {
    const dialog = TestBed.inject(MatDialog);
    dialog.closeAll();
    await eventually(() => expect(dialog.openDialogs).toHaveLength(0));
  });

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;

  function eventually<T>(check: () => T): Promise<T> {
    return vi.waitFor(() => {
      fixture.detectChanges();
      TestBed.tick();
      return check();
    });
  }

  it('shows member and category chips', () => {
    expect(root().querySelector('.members')?.textContent).toContain('Дмитрий Волков');
    expect(root().querySelector('.categories')?.textContent).toContain('Периферия / Принтеры');
  });

  it('creates a group only after the catalog has loaded', () => {
    fixture = TestBed.createComponent(GroupsPage);
    fixture.detectChanges();
    const create = root().querySelector<HTMLButtonElement>('.create');
    const dialog = TestBed.inject(MatDialog);

    expect(create?.getAttribute('aria-disabled')).toBe('true');
    expect(create?.hasAttribute('disabled')).toBe(false);
    create?.click();
    expect(dialog.openDialogs).toHaveLength(0);

    http.expectOne('/api/admin/groups').flush([GROUP]);
    http.expectOne('/api/admin/categories').flush([CATEGORY as unknown as CategoryDto]);
    fixture.detectChanges();
    create?.click();

    expect(dialog.openDialogs).toHaveLength(1);
    const instance = dialog.openDialogs[0]?.componentInstance as GroupDialog;
    expect(instance['data'].categories).toEqual([CATEGORY]);
  });

  it('reports a group in use', async () => {
    root().querySelector<HTMLButtonElement>('button[aria-label="Удалить группу «Сети»"]')?.click();
    const confirm = await eventually(() => {
      const button = Array.from(
        document.querySelectorAll<HTMLButtonElement>('mat-dialog-container button'),
      ).find((item) => item.textContent?.trim() === 'Удалить');
      if (!button) {
        throw new Error('No confirm button');
      }
      return button;
    });
    confirm.click();
    const request = await eventually(() => http.expectOne('/api/admin/groups/7'));
    request.flush(
      { title: 'Конфликт', status: 409, code: 'GROUP_IN_USE', detail: 'Есть незакрытые заявки.' },
      { status: 409, statusText: 'Conflict' },
    );

    await eventually(() => expect(notify.error).toHaveBeenCalledWith('Есть незакрытые заявки.'));
  });
});
