import type { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';

import { AdminApi } from '@core/api/admin-api.service';
import { toApiProblem } from '@core/api/api-problem';
import type { CategoryDto, GroupDto } from '@core/api/models';
import { ROLE_LABEL } from '@shared/format/labels';
import { applyServerErrors } from '@shared/forms/server-errors';
import { trimmedLength } from '@shared/forms/validators';
import { ErrorState } from '@shared/ui/error-state/error-state';
import { FORM_FIELD_DEFAULTS } from '@shared/ui/form-field-defaults';
import { InlineAlert } from '@shared/ui/inline-alert/inline-alert';
import { Skeleton } from '@shared/ui/skeleton/skeleton';

import { adminResource } from '../common/admin-resource';
import { focusFirstInvalid } from '../common/admin-ui';

export interface GroupDialogData {
  group?: GroupDto;
  categories: CategoryDto[];
}

@Component({
  selector: 'hd-group-dialog',
  imports: [
    ErrorState,
    InlineAlert,
    MatButtonModule,
    MatCheckboxModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    ReactiveFormsModule,
    Skeleton,
  ],
  providers: [FORM_FIELD_DEFAULTS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './group-dialog.html',
  styles: `
    form {
      display: contents;
    }

    .fields {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
      padding-block-start: var(--space-1);
    }

    fieldset {
      display: flex;
      flex-direction: column;
      min-width: 0;
      margin: 0;
      padding: 0;
      border: 0;
    }

    .root {
      font-weight: 600;
    }

    .child {
      padding-inline-start: var(--space-5);
    }

    p {
      margin: 0;
    }
  `,
})
export class GroupDialog {
  private readonly api = inject(AdminApi);
  private readonly ref = inject<MatDialogRef<GroupDialog, GroupDto>>(MatDialogRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly data = inject<GroupDialogData>(MAT_DIALOG_DATA);
  protected readonly group = this.data.group ?? null;
  protected readonly categoryRows = this.data.categories.flatMap((root) => [
    { id: root.id, name: root.name, child: false },
    ...root.children.map((child) => ({ id: child.id, name: child.name, child: true })),
  ]);

  protected readonly executors = adminResource(() =>
    this.api.users({ role: 'EXECUTOR', active: true, size: 100 }),
  );
  /** Активные исполнители и нынешние участники группы, даже если они уже не исполнители. */
  protected readonly memberOptions = computed(() => {
    const options = new Map<number, string>(
      (this.executors.data()?.content ?? []).map((user) => [user.id, user.fullName]),
    );
    for (const member of this.group?.members ?? []) {
      if (!options.has(member.id)) {
        const suffix = member.role === 'EXECUTOR' ? '' : ` (${ROLE_LABEL[member.role]})`;
        options.set(member.id, `${member.fullName}${suffix}`);
      }
    }
    return Array.from(options, ([id, label]) => ({ id, label }));
  });

  protected readonly busy = signal(false);
  protected readonly alert = signal<string | null>(null);

  protected readonly form = new FormGroup({
    name: new FormControl(this.group?.name ?? '', { nonNullable: true, validators: trimmedLength(1, 100) }),
    memberIds: new FormControl<number[]>(this.group?.members.map((member) => member.id) ?? [], {
      nonNullable: true,
    }),
    categoryIds: new FormControl<number[]>(this.group?.categoryIds ?? [], { nonNullable: true }),
  });

  protected selected(id: number): boolean {
    return this.form.controls.categoryIds.value.includes(id);
  }

  protected toggle(id: number, checked: boolean): void {
    const { categoryIds } = this.form.controls;
    const rest = categoryIds.value.filter((item) => item !== id);
    categoryIds.setValue(checked ? [...rest, id] : rest);
    categoryIds.markAsDirty();
  }

  protected submit(): void {
    if (this.busy()) {
      return;
    }
    this.alert.set(null);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      focusFirstInvalid(this.host.nativeElement, this.injector);
      return;
    }
    this.busy.set(true);
    this.ref.disableClose = true;
    const value = this.form.getRawValue();
    const request = { ...value, name: value.name.trim() };
    const save = this.group ? this.api.updateGroup(this.group.id, request) : this.api.createGroup(request);
    save.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => this.ref.close(result),
      error: (error: HttpErrorResponse) => {
        this.busy.set(false);
        this.ref.disableClose = false;
        this.alert.set(
          applyServerErrors(this.form, toApiProblem(error), {
            codes: { GROUP_NAME_TAKEN: 'name', MEMBER_NOT_EXECUTOR: 'memberIds' },
          }),
        );
        focusFirstInvalid(this.host.nativeElement, this.injector);
      },
    });
  }

  protected cancel(): void {
    if (this.busy()) return;
    this.ref.close();
  }
}
