import type { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { forkJoin } from 'rxjs';

import { toApiProblem } from '@core/api/api-problem';
import { CatalogApi } from '@core/api/catalog-api.service';
import type { GroupDto, TicketDto, UserLookupDto, UserRole } from '@core/api/models';
import { TicketsApi } from '@core/api/tickets-api.service';
import { applyServerErrors } from '@shared/forms/server-errors';
import { FORM_FIELD_DEFAULTS } from '@shared/ui/form-field-defaults';
import { InlineAlert } from '@shared/ui/inline-alert/inline-alert';
import { UserPicker } from '@shared/ui/user-picker/user-picker';

import { type ActionOutcome, closingOutcome } from './action-runner';

export interface AssignDialogData {
  ticket: TicketDto;
  me: { id: number; role: UserRole };
}

@Component({
  selector: 'hd-assign-dialog',
  imports: [
    InlineAlert,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatSelectModule,
    ReactiveFormsModule,
    UserPicker,
  ],
  providers: [FORM_FIELD_DEFAULTS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>Назначение</h2>
    <mat-dialog-content>
      @if (loadFailed()) {
        <hd-inline-alert tone="danger">
          Не удалось загрузить список исполнителей
          <button matButton type="button" (click)="load()">Повторить</button>
        </hd-inline-alert>
      }
      @if (error(); as message) {
        <hd-inline-alert tone="danger">{{ message }}</hd-inline-alert>
      }
      <form [formGroup]="form">
        <hd-user-picker
          label="Исполнитель"
          [users]="lists()?.users ?? []"
          [groups]="lists()?.groups ?? []"
          [control]="form.controls.assigneeId"
        />
        @if (canAssignSelf) {
          <button matButton type="button" [disabled]="pending()" (click)="assignSelf()">
            <mat-icon svgIcon="person" aria-hidden="true" />
            Назначить меня
          </button>
        }
        <mat-form-field>
          <mat-label>Группа</mat-label>
          <mat-select formControlName="groupId" canSelectNullableOptions>
            <mat-option [value]="null">Без группы</mat-option>
            @for (group of lists()?.groups ?? []; track group.id) {
              <mat-option [value]="group.id">{{ group.name }}</mat-option>
            }
          </mat-select>
          <mat-error>{{ form.controls.groupId.errors?.['server'] }}</mat-error>
        </mat-form-field>
      </form>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton="outlined" type="button" [disabled]="pending()" [mat-dialog-close]="undefined">
        Отмена
      </button>
      <button matButton="filled" type="button" [disabled]="pending() || !lists()" (click)="submit()">
        Назначить
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    mat-form-field,
    hd-user-picker {
      display: block;
      width: 100%;
    }
  `,
})
export class AssignDialog {
  private readonly data = inject<AssignDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<MatDialogRef<AssignDialog, ActionOutcome>>(MatDialogRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly catalog = inject(CatalogApi);
  private readonly api = inject(TicketsApi);

  protected readonly canAssignSelf = this.data.me.role === 'OPERATOR' || this.data.me.role === 'EXECUTOR';
  protected readonly form = new FormGroup({
    assigneeId: new FormControl<number | null>(this.data.ticket.assignee?.id ?? null),
    groupId: new FormControl<number | null>(this.data.ticket.group?.id ?? null),
  });
  protected readonly lists = signal<{ groups: GroupDto[]; users: UserLookupDto[] } | null>(null);
  protected readonly loadFailed = signal(false);
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    this.load();
  }

  protected load(): void {
    this.loadFailed.set(false);
    forkJoin({
      groups: this.catalog.groups(),
      users: this.catalog.users({ role: ['EXECUTOR', 'OPERATOR'], active: true }),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (lists) => this.lists.set(lists),
        error: () => this.loadFailed.set(true),
      });
  }

  protected assignSelf(): void {
    const control = this.form.controls.assigneeId;
    control.markAsDirty();
    control.setValue(this.data.me.id);
  }

  protected submit(): void {
    if (this.pending() || !this.lists()) {
      return;
    }
    const { assigneeId, groupId } = this.form.controls;
    // Прежние ошибки сервера снимаются перед новой попыткой.
    assigneeId.updateValueAndValidity();
    groupId.updateValueAndValidity();
    this.pending.set(true);
    this.error.set(null);
    this.dialogRef.disableClose = true;
    this.api
      .assign(
        this.data.ticket.id,
        { assigneeId: assigneeId.value, groupId: groupId.value, version: this.data.ticket.version },
        { silent: true },
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (ticket) => this.dialogRef.close({ kind: 'done', ticket }),
        error: (error: HttpErrorResponse) => this.fail(error),
      });
  }

  private fail(error: HttpErrorResponse): void {
    this.pending.set(false);
    this.dialogRef.disableClose = false;
    const outcome = closingOutcome(error);
    if (outcome) {
      this.dialogRef.close(outcome);
      return;
    }
    const problem = toApiProblem(error);
    if (problem.code === 'INVALID_ASSIGNEE') {
      this.form.controls.assigneeId.setErrors({ server: problem.detail });
      return;
    }
    this.error.set(applyServerErrors(this.form, problem));
  }
}
