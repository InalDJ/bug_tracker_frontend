import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import type { CategoryDto } from '@core/api/models';
import { NotifyService } from '@shared/notify/notify.service';

import { CategoriesPage } from './categories.page';

function category(id: number, name: string, patch: Partial<CategoryDto> = {}): CategoryDto {
  return {
    id,
    name,
    parentId: null,
    active: true,
    slaResponseMinutes: 120,
    slaResolutionMinutes: 480,
    effectiveSlaResponseMinutes: 120,
    effectiveSlaResolutionMinutes: 480,
    defaultPriority: null,
    groupIds: [],
    children: [],
    ...patch,
  };
}

const CHILD = category(2, 'Принтеры', {
  parentId: 1,
  slaResponseMinutes: null,
  slaResolutionMinutes: null,
});
const TREE = [category(1, 'Периферия', { children: [CHILD] }), category(3, 'Сеть')];

describe('CategoriesPage', () => {
  let fixture: ComponentFixture<CategoriesPage>;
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
    fixture = TestBed.createComponent(CategoriesPage);
    fixture.detectChanges();
    http.expectOne('/api/admin/categories').flush(TREE);
    http.expectOne('/api/admin/groups').flush([]);
    fixture.detectChanges();
  });

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;

  function eventually<T>(check: () => T): Promise<T> {
    return vi.waitFor(() => {
      fixture.detectChanges();
      TestBed.tick();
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

  it('lists the tree with inherited norms', () => {
    const rows = Array.from(root().querySelectorAll('tbody tr'));

    expect(rows.map((row) => row.querySelector('th')?.firstChild?.textContent?.trim())).toEqual([
      'Периферия',
      'Принтеры',
      'Сеть',
    ]);
    expect(rows[1]?.textContent).toContain('подкатегория категории «Периферия»');
    expect(rows[1]?.textContent).toContain('наследуется: 2 ч');
    expect(rows[1]?.textContent).toContain('наследуется: 8 ч');
  });

  it('only reports an inactive category in use', async () => {
    fixture = TestBed.createComponent(CategoriesPage);
    fixture.detectChanges();
    http.expectOne('/api/admin/categories').flush([category(4, 'Архив', { active: false })]);
    http.expectOne('/api/admin/groups').flush([]);
    fixture.detectChanges();

    root().querySelector<HTMLButtonElement>('button[aria-label="Действия: Архив"]')?.click();
    await eventually(() => find('.mat-mdc-menu-item span', 'Удалить')).then((item) => item.click());
    const confirm = await eventually(() => find('mat-dialog-container button', 'Удалить'));
    confirm.click();
    const remove = await eventually(() => http.expectOne('/api/admin/categories/4'));
    remove.flush(
      { title: 'Конфликт', status: 409, code: 'CATEGORY_IN_USE', detail: 'Есть заявки.' },
      { status: 409, statusText: 'Conflict' },
    );

    await eventually(() => expect(notify.error).toHaveBeenCalledWith('Есть заявки.'));
    expect(() => find('mat-dialog-container button', 'Деактивировать')).toThrow();
    http.expectNone('/api/admin/categories/4');
  });

  it('offers deactivation when a category is in use', async () => {
    root().querySelector<HTMLButtonElement>('button[aria-label="Действия: Сеть"]')?.click();
    await eventually(() => find('.mat-mdc-menu-item span', 'Удалить')).then((item) => item.click());
    const confirm = await eventually(() => find('mat-dialog-container button', 'Удалить'));
    confirm.click();
    const remove = await eventually(() => http.expectOne('/api/admin/categories/3'));
    remove.flush(
      { title: 'Конфликт', status: 409, code: 'CATEGORY_IN_USE', detail: 'Есть заявки.' },
      { status: 409, statusText: 'Conflict' },
    );

    const deactivate = await eventually(() => find('mat-dialog-container button', 'Деактивировать'));
    deactivate.click();

    const put = await eventually(() => http.expectOne('/api/admin/categories/3'));
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toMatchObject({ name: 'Сеть', active: false });
  });
});
