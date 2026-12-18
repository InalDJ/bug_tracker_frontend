import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';

import type { CategoryDto, GroupDto, UserShortDto } from '@core/api/models';

import { GroupDialog, GroupDialogData } from './group-dialog';

const CATEGORIES = [
  { id: 1, name: 'Периферия', children: [{ id: 2, name: 'Принтеры', children: [] }] },
] as unknown as CategoryDto[];

const GROUP: GroupDto = {
  id: 7,
  name: 'Сети',
  members: [{ id: 3, fullName: 'Дмитрий Волков', role: 'EXECUTOR' } as UserShortDto],
  categoryIds: [2],
};

describe('GroupDialog', () => {
  let http: HttpTestingController;
  let ref: MatDialogRef<GroupDialog>;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });

  async function open(data: GroupDialogData = { categories: CATEGORIES }): Promise<void> {
    ref = TestBed.inject(MatDialog).open(GroupDialog, { data });
    TestBed.tick();
    await firstValueFrom(ref.afterOpened());
    http
      .expectOne((request) => request.url === '/api/admin/users')
      .flush({ content: [], page: 0, size: 100, totalElements: 0, totalPages: 0 });
    TestBed.tick();
  }

  const form = () => ref.componentInstance['form'];

  function element(selector: string): HTMLElement {
    const found = document.querySelector<HTMLElement>(`hd-group-dialog ${selector}`);
    if (!found) {
      throw new Error(`No element ${selector}`);
    }
    return found;
  }

  function submit(): void {
    element('button[type="submit"]').click();
    TestBed.tick();
  }

  function fail(status: number, code: string, errors?: { field: string; message: string }[]): void {
    http
      .expectOne('/api/admin/groups')
      .flush(
        { title: 'Ошибка', status, code, detail: 'Подробности', errors },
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

  it('shows a non-executor error under the members', async () => {
    await open();
    form().controls.name.setValue('Новая');
    submit();

    fail(422, 'MEMBER_NOT_EXECUTOR', [{ field: 'memberIds', message: 'Только исполнители: Иван' }]);

    await shows('mat-select[formcontrolname="memberIds"]', 'Только исполнители: Иван');
  });

  it('shows a taken name under the name field', async () => {
    await open();
    form().controls.name.setValue('Сети');
    submit();
    expect(ref.disableClose).toBe(true);

    fail(409, 'GROUP_NAME_TAKEN');
    expect(ref.disableClose).toBe(false);

    await shows('input[formcontrolname="name"]', 'Подробности');
  });

  it('builds the categories from the checkboxes', async () => {
    await open();
    form().controls.name.setValue('Новая');
    const boxes = document.querySelectorAll<HTMLInputElement>('hd-group-dialog input[type="checkbox"]');
    boxes[1]?.click();
    boxes[0]?.click();
    boxes[1]?.click();
    submit();

    expect(http.expectOne('/api/admin/groups').request.body).toMatchObject({ categoryIds: [1] });
  });

  it('pre-fills the edited group', async () => {
    await open({ group: GROUP, categories: CATEGORIES });

    expect(form().getRawValue()).toEqual({ name: 'Сети', memberIds: [3], categoryIds: [2] });
  });
});
