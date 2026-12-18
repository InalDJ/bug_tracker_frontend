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
import { Observable, catchError, finalize, forkJoin, from, of, switchMap } from 'rxjs';

import { AdminApi } from '@core/api/admin-api.service';
import { toApiProblem } from '@core/api/api-problem';
import type { GroupDto } from '@core/api/models';
import { NotifyService } from '@shared/notify/notify.service';
import { ConfirmService } from '@shared/ui/confirm-dialog/confirm.service';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { ErrorState } from '@shared/ui/error-state/error-state';
import { Skeleton } from '@shared/ui/skeleton/skeleton';

import { adminResource } from '../common/admin-resource';
import { adminDialogConfig, focusAfterRender } from '../common/admin-ui';
import { GroupDialog, GroupDialogData } from './group-dialog';

@Component({
  selector: 'hd-groups-page',
  imports: [EmptyState, ErrorState, MatButtonModule, MatIconModule, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './groups.page.html',
  styleUrl: './groups.page.scss',
})
export class GroupsPage {
  private readonly api = inject(AdminApi);
  private readonly dialog = inject(MatDialog);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly confirm = inject(ConfirmService);
  private readonly notify = inject(NotifyService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  protected readonly catalog = adminResource(() =>
    forkJoin({ groups: this.api.groups(), categories: this.api.categories() }),
  );
  protected readonly ready = computed(() => this.catalog.state().status === 'ok');
  private readonly categoryNames = computed(
    () =>
      new Map<number, string>(
        (this.catalog.data()?.categories ?? []).flatMap((root) => [
          [root.id, root.name] as const,
          ...root.children.map((child) => [child.id, `${root.name} / ${child.name}`] as const),
        ]),
      ),
  );

  private readonly pending = new Set<number>();

  protected categoriesOf(group: GroupDto): { id: number; name: string }[] {
    const names = this.categoryNames();
    return group.categoryIds.flatMap((id) => {
      const name = names.get(id);
      return name ? [{ id, name }] : [];
    });
  }

  protected create(event: Event): void {
    if (!this.ready()) return;
    this.openDialog(event.currentTarget as HTMLElement, undefined, 'Группа создана');
  }

  protected edit(group: GroupDto, event: Event): void {
    this.openDialog(event.currentTarget as HTMLElement, group, 'Изменения сохранены');
  }

  protected remove(group: GroupDto, event: Event): void {
    if (this.pending.has(group.id)) {
      return;
    }
    this.finish(
      event.currentTarget as HTMLElement,
      this.confirm
        .confirm({
          title: 'Удалить группу?',
          text: 'Участники останутся в системе, категории останутся без этой группы.',
          confirmLabel: 'Удалить',
          tone: 'danger',
        })
        .pipe(switchMap((ok): Observable<unknown> => (ok ? this.delete(group) : of(null)))),
    );
  }

  private delete(group: GroupDto): Observable<unknown> {
    this.pending.add(group.id);
    return this.api.deleteGroup(group.id).pipe(
      finalize(() => this.pending.delete(group.id)),
      switchMap(() => {
        this.notify.success('Группа удалена');
        return from(this.catalog.refresh());
      }),
    );
  }

  private openDialog(trigger: HTMLElement, group: GroupDto | undefined, message: string): void {
    const data: GroupDialogData = { group, categories: this.catalog.data()?.categories ?? [] };
    this.finish(
      trigger,
      this.dialog
        .open<GroupDialog, GroupDialogData, GroupDto>(
          GroupDialog,
          adminDialogConfig(this.breakpoints, data, trigger, '40rem'),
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

  /** `flow` выдает ровно одно значение, после чего фокус возвращается на триггер. */
  private finish(trigger: HTMLElement, flow: Observable<unknown>): void {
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
