import type { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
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
import { merge } from 'rxjs';

import { AdminApi } from '@core/api/admin-api.service';
import type { CategoryUpsertRequest } from '@core/api/admin-models';
import { toApiProblem } from '@core/api/api-problem';
import type { CategoryDto, TicketPriority } from '@core/api/models';
import { PRIORITY_META } from '@shared/format/labels';
import { applyServerErrors } from '@shared/forms/server-errors';
import { trimmedLength } from '@shared/forms/validators';
import { FORM_FIELD_DEFAULTS } from '@shared/ui/form-field-defaults';
import { InlineAlert } from '@shared/ui/inline-alert/inline-alert';

import { focusFirstInvalid, formatMinutes, minutesToParts, partsToMinutes } from '../common/admin-ui';
import { ADMIN_ERROR_TEXT, slaOrder, slaParts } from '../common/admin-validators';

export interface CategoryDialogData {
  category?: CategoryDto;
  parentId?: number | null;
  roots: CategoryDto[];
}

type SlaKey = 'slaResponse' | 'slaResolution';

/** Опция со значением `null` в mat-select сбрасывает выбор, поэтому корень кодируется нулем. */
const NO_PARENT = 0;

function partsGroup(total: number | null) {
  const { hours, minutes } = minutesToParts(total);
  return new FormGroup(
    { hours: new FormControl(hours), minutes: new FormControl(minutes) },
    { validators: slaParts() },
  );
}

@Component({
  selector: 'hd-category-dialog',
  imports: [
    InlineAlert,
    MatButtonModule,
    MatCheckboxModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    ReactiveFormsModule,
  ],
  providers: [FORM_FIELD_DEFAULTS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './category-dialog.html',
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
      min-width: 0;
      margin: 0;
      padding: 0;
      border: 0;
    }

    .parts {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-3);
    }

    .parts mat-form-field {
      flex: 1 1 8rem;
    }

    p {
      margin: 0;
    }
  `,
})
export class CategoryDialog {
  private readonly api = inject(AdminApi);
  private readonly ref = inject<MatDialogRef<CategoryDialog, CategoryDto>>(MatDialogRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly data = inject<CategoryDialogData>(MAT_DIALOG_DATA);
  protected readonly category = this.data.category ?? null;
  protected readonly hasChildren = !!this.category?.children.length;
  protected readonly parents = this.data.roots.filter((root) => root.id !== this.category?.id);
  protected readonly noParent = NO_PARENT;
  protected readonly priorityMeta = PRIORITY_META;
  protected readonly priorities = Object.keys(PRIORITY_META) as TicketPriority[];
  protected readonly slaFields = [
    { key: 'slaResponse', legend: 'Норматив реакции' },
    { key: 'slaResolution', legend: 'Норматив решения' },
  ] as const;

  protected readonly busy = signal(false);
  protected readonly alert = signal<string | null>(null);

  protected readonly form = new FormGroup(
    {
      name: new FormControl(this.category?.name ?? '', {
        nonNullable: true,
        validators: trimmedLength(1, 100),
      }),
      parentId: new FormControl(this.category?.parentId ?? this.data.parentId ?? NO_PARENT, {
        nonNullable: true,
      }),
      inherit: new FormControl(this.category ? this.category.slaResponseMinutes === null : true, {
        nonNullable: true,
      }),
      slaResponse: partsGroup(this.category?.slaResponseMinutes ?? null),
      slaResolution: partsGroup(this.category?.slaResolutionMinutes ?? null),
      defaultPriority: new FormControl<TicketPriority | ''>(this.category?.defaultPriority ?? '', {
        nonNullable: true,
      }),
      active: new FormControl(this.category?.active ?? true, { nonNullable: true }),
    },
    { validators: slaOrder('slaResponse', 'slaResolution') },
  );

  constructor() {
    const { parentId, inherit } = this.form.controls;
    if (this.hasChildren) {
      parentId.disable();
    }
    this.syncSla();
    merge(parentId.valueChanges, inherit.valueChanges)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.syncSla());
  }

  protected parentHint(): string | null {
    const parent = this.data.roots.find((root) => root.id === this.form.controls.parentId.value);
    return parent
      ? `У родительской категории: ${formatMinutes(parent.effectiveSlaResponseMinutes)} / ${formatMinutes(parent.effectiveSlaResolutionMinutes)}`
      : null;
  }

  protected slaError(key: SlaKey): string | null {
    const { slaResponse, slaResolution } = this.form.controls;
    const group = this.form.controls[key];
    if (group.disabled) {
      return null;
    }
    if (group.touched && group.hasError('slaRange')) {
      return ADMIN_ERROR_TEXT['slaRange'] ?? null;
    }
    const touched = slaResponse.touched || slaResolution.touched;
    return key === 'slaResolution' && touched && this.form.hasError('slaOrder')
      ? (ADMIN_ERROR_TEXT['slaOrder'] ?? null)
      : null;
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
    const request = this.request();
    const save = this.category
      ? this.api.updateCategory(this.category.id, request)
      : this.api.createCategory(request);
    save.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => this.ref.close(result),
      error: (error: HttpErrorResponse) => {
        this.busy.set(false);
        this.ref.disableClose = false;
        this.alert.set(
          applyServerErrors(this.form, toApiProblem(error), {
            fields: {
              slaResponseMinutes: 'slaResponse.hours',
              slaResolutionMinutes: 'slaResolution.hours',
            },
            codes: { CATEGORY_NAME_TAKEN: 'name', CATEGORY_DEPTH_EXCEEDED: 'parentId' },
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

  private request(): CategoryUpsertRequest {
    const value = this.form.getRawValue();
    const parentId = value.parentId === NO_PARENT ? null : value.parentId;
    const inherited = parentId !== null && value.inherit;
    const minutes = (parts: { hours: number | null; minutes: number | null }): number | null =>
      inherited ? null : partsToMinutes(parts.hours, parts.minutes);
    return {
      name: value.name.trim(),
      parentId,
      slaResponseMinutes: minutes(value.slaResponse),
      slaResolutionMinutes: minutes(value.slaResolution),
      defaultPriority: value.defaultPriority || null,
      active: this.category ? value.active : true,
    };
  }

  private syncSla(): void {
    const { parentId, inherit, slaResponse, slaResolution } = this.form.controls;
    const inherited = parentId.value !== NO_PARENT && inherit.value;
    for (const group of [slaResponse, slaResolution]) {
      if (inherited) {
        group.disable();
      } else {
        group.enable();
      }
    }
  }
}
