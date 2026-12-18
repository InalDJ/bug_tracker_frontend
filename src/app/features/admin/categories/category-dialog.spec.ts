import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';

import type { CategoryDto } from '@core/api/models';

import { CategoryDialog, CategoryDialogData } from './category-dialog';

const ROOT: CategoryDto = {
  id: 1,
  name: 'Периферия',
  parentId: null,
  active: true,
  slaResponseMinutes: 120,
  slaResolutionMinutes: 480,
  effectiveSlaResponseMinutes: 120,
  effectiveSlaResolutionMinutes: 480,
  defaultPriority: null,
  groupIds: [],
  children: [],
};

describe('CategoryDialog', () => {
  let http: HttpTestingController;
  let ref: MatDialogRef<CategoryDialog>;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });

  async function open(data: CategoryDialogData = { roots: [ROOT] }): Promise<void> {
    ref = TestBed.inject(MatDialog).open(CategoryDialog, { data });
    TestBed.tick();
    await firstValueFrom(ref.afterOpened());
  }

  const form = () => ref.componentInstance['form'];

  function element(selector: string): HTMLElement {
    const found = document.querySelector<HTMLElement>(`hd-category-dialog ${selector}`);
    if (!found) {
      throw new Error(`No element ${selector}`);
    }
    return found;
  }

  function submit(): void {
    element('button[type="submit"]').click();
    TestBed.tick();
  }

  function fillRoot(response = 2, resolution = 8): void {
    form().patchValue({
      name: 'Новая',
      slaResponse: { hours: response, minutes: 0 },
      slaResolution: { hours: resolution, minutes: 0 },
    });
  }

  function fail(status: number, code: string, field: string, message: string): void {
    http
      .expectOne('/api/admin/categories')
      .flush(
        { title: 'Ошибка', status, code, detail: 'Подробности', errors: [{ field, message }] },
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

  it('shows a taken name under the name field', async () => {
    await open();
    fillRoot();
    submit();

    fail(409, 'CATEGORY_NAME_TAKEN', 'name', 'Категория с таким названием уже есть');

    await shows('input[formcontrolname="name"]', 'Категория с таким названием уже есть');
  });

  it('shows the depth error under the parent', async () => {
    await open({ parentId: 1, roots: [ROOT] });
    form().controls.name.setValue('Дочерняя');
    submit();

    fail(422, 'CATEGORY_DEPTH_EXCEEDED', 'parentId', 'Допускаются только два уровня');

    await shows('mat-select[formcontrolname="parentId"]', 'Допускаются только два уровня');
  });

  it('inherits the norms of the parent and sends nulls', async () => {
    await open({ parentId: 1, roots: [ROOT] });
    form().controls.name.setValue('Дочерняя');

    expect(form().controls.slaResponse.disabled).toBe(true);
    submit();

    expect(http.expectOne('/api/admin/categories').request.body).toMatchObject({
      parentId: 1,
      slaResponseMinutes: null,
      slaResolutionMinutes: null,
    });
  });

  it('blocks a resolution shorter than the response', async () => {
    await open();
    fillRoot(8, 2);
    submit();

    http.expectNone('/api/admin/categories');
    expect(element('#slaResolution-error').textContent).toContain(
      'Норматив решения не меньше норматива реакции',
    );
  });

  it('requires the norms of a root category', async () => {
    await open();
    form().controls.name.setValue('Новая');
    submit();

    http.expectNone('/api/admin/categories');
    expect(element('#slaResponse-error').textContent).toContain('От 1 минуты до 365 дней');
  });
});
