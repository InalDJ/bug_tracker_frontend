import { BreakpointObserver } from '@angular/cdk/layout';
import type { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  computed,
  inject,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { Observable, catchError, finalize, forkJoin, from, of, switchMap, throwError } from 'rxjs';

import { AdminApi } from '@core/api/admin-api.service';
import type { CategoryUpsertRequest } from '@core/api/admin-models';
import { toApiProblem } from '@core/api/api-problem';
import type { CategoryDto } from '@core/api/models';
import { NotifyService } from '@shared/notify/notify.service';
import { ConfirmService } from '@shared/ui/confirm-dialog/confirm.service';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { ErrorState } from '@shared/ui/error-state/error-state';
import { PriorityBadge } from '@shared/ui/priority-badge/priority-badge';
import { Skeleton } from '@shared/ui/skeleton/skeleton';

import { adminResource } from '../common/admin-resource';
import { adminDialogConfig, focusAfterRender, formatMinutes } from '../common/admin-ui';
import { CategoryDialog, CategoryDialogData } from './category-dialog';

interface CategoryRow {
  category: CategoryDto;
  parent: CategoryDto | null;
}

function upsert(category: CategoryDto, active: boolean): CategoryUpsertRequest {
  const { name, parentId, slaResponseMinutes, slaResolutionMinutes, defaultPriority } = category;
  return { name, parentId, slaResponseMinutes, slaResolutionMinutes, defaultPriority, active };
}

@Component({
  selector: 'hd-categories-page',
  imports: [EmptyState, ErrorState, MatButtonModule, MatIconModule, MatMenuModule, PriorityBadge, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './categories.page.html',
  styleUrl: './categories.page.scss',
})
export class CategoriesPage {
  private readonly api = inject(AdminApi);
  private readonly dialog = inject(MatDialog);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly confirm = inject(ConfirmService);
  private readonly notify = inject(NotifyService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  protected readonly catalog = adminResource(() =>
    forkJoin({ categories: this.api.categories(), groups: this.api.groups() }),
  );
  protected readonly ready = computed(() => this.catalog.state().status === 'ok');
  protected readonly rows = computed<CategoryRow[]>(() =>
    (this.catalog.data()?.categories ?? []).flatMap((root) => [
      { category: root, parent: null },
      ...root.children.map((child) => ({ category: child, parent: root })),
    ]),
  );
  private readonly groupNameById = computed(
    () => new Map((this.catalog.data()?.groups ?? []).map((group) => [group.id, group.name])),
  );

  private readonly pending = new Set<number>();
  private menuTrigger: HTMLElement | null = null;

  protected slaText(own: number | null, effective: number): string {
    return own === null ? `наследуется: ${formatMinutes(effective)}` : formatMinutes(own);
  }

  protected groupNames(category: CategoryDto): string {
    const names = this.groupNameById();
    return category.groupIds.flatMap((id) => names.get(id) ?? []).join(', ') || '-';
  }

  protected rememberTrigger(event: Event): void {
    this.menuTrigger = event.currentTarget as HTMLElement;
  }

  protected create(event: Event): void {
    if (!this.ready()) return;
    const button = event.currentTarget as HTMLElement;
    this.openDialog(button, { parentId: null }, 'Категория создана');
  }

  protected addChild(parent: CategoryDto): void {
    this.openDialog(this.menuTrigger, { parentId: parent.id }, 'Категория создана');
  }

  protected edit(category: CategoryDto): void {
    this.openDialog(this.menuTrigger, { category }, 'Изменения сохранены');
  }

  protected toggleActive(category: CategoryDto): void {
    if (this.pending.has(category.id)) {
      return;
    }
    const confirmed = category.active
      ? this.confirm.confirm({
          title: 'Деактивировать категорию?',
          text: `Новые заявки в категории «${category.name}» создать будет нельзя. Существующие заявки не изменятся.`,
          confirmLabel: 'Деактивировать',
          tone: 'danger',
        })
      : of(true);
    this.finish(
      this.menuTrigger,
      confirmed.pipe(
        switchMap((ok): Observable<unknown> => (ok ? this.setActive(category, !category.active) : of(null))),
      ),
    );
  }

  protected remove(category: CategoryDto): void {
    if (this.pending.has(category.id)) {
      return;
    }
    this.finish(
      this.menuTrigger,
      this.confirm
        .confirm({
          title: 'Удалить категорию?',
          text: `Категория «${category.name}» будет удалена.`,
          confirmLabel: 'Удалить',
          tone: 'danger',
        })
        .pipe(switchMap((ok): Observable<unknown> => (ok ? this.delete(category) : of(null)))),
    );
  }

  private delete(category: CategoryDto): Observable<unknown> {
    return this.track(category.id, this.api.deleteCategory(category.id)).pipe(
      switchMap(() => {
        this.notify.success('Категория удалена');
        return from(this.catalog.refresh());
      }),
      catchError((error: unknown) => {
        const problem = toApiProblem(error as HttpErrorResponse);
        if (problem.code !== 'CATEGORY_IN_USE') {
          return throwError(() => error);
        }
        if (!category.active) {
          this.notify.error(problem.detail);
          return of(null);
        }
        return this.offerDeactivation(category, problem.detail);
      }),
    );
  }

  private offerDeactivation(category: CategoryDto, detail: string): Observable<unknown> {
    return this.confirm
      .confirm({
        title: 'Категорию нельзя удалить',
        text: `${detail} Деактивировать ее вместо удаления?`,
        confirmLabel: 'Деактивировать',
      })
      .pipe(switchMap((ok): Observable<unknown> => (ok ? this.setActive(category, false) : of(null))));
  }

  private setActive(category: CategoryDto, active: boolean): Observable<unknown> {
    return this.track(category.id, this.api.updateCategory(category.id, upsert(category, active))).pipe(
      switchMap(() => {
        this.notify.success(active ? 'Изменения сохранены' : 'Категория деактивирована');
        return from(this.catalog.refresh());
      }),
    );
  }

  private openDialog(
    trigger: HTMLElement | null,
    target: Omit<CategoryDialogData, 'roots'>,
    message: string,
  ): void {
    const data: CategoryDialogData = { ...target, roots: this.catalog.data()?.categories ?? [] };
    this.finish(
      trigger,
      this.dialog
        .open<CategoryDialog, CategoryDialogData, CategoryDto>(
          CategoryDialog,
          adminDialogConfig(this.breakpoints, data, trigger),
        )
        .afterClosed()
        .pipe(
          switchMap((result): Observable<unknown> => {
            if (!result) {
              return of(null);
            }
            this.notify.success(message);
            return from(this.catalog.refresh());
          }),
        ),
    );
  }

  private track<T>(id: number, request: Observable<T>): Observable<T> {
    this.pending.add(id);
    return request.pipe(finalize(() => this.pending.delete(id)));
  }

  /** `flow` выдает ровно одно значение, после чего фокус возвращается на триггер. */
  private finish(trigger: HTMLElement | null, flow: Observable<unknown>): void {
    flow
      .pipe(
        catchError((error: unknown) => {
          this.notify.error(toApiProblem(error as HttpErrorResponse).detail);
          return of(null);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => focusAfterRender(this.injector, trigger, () => this.heading().nativeElement));
  }
}
