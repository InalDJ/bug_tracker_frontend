import { DatePipe } from '@angular/common';
import type { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { tap } from 'rxjs';

import { AdminApi } from '@core/api/admin-api.service';
import type { NotificationTemplateDto, TemplatePreviewResponse } from '@core/api/admin-models';
import { toApiProblem } from '@core/api/api-problem';
import type { NotificationType } from '@core/api/models';
import { applyServerErrors } from '@shared/forms/server-errors';
import { trimmedLength } from '@shared/forms/validators';
import type { HasUnsavedChanges } from '@shared/navigation/unsaved-changes.guard';
import { NotifyService } from '@shared/notify/notify.service';
import { ConfirmService } from '@shared/ui/confirm-dialog/confirm.service';
import { ErrorState } from '@shared/ui/error-state/error-state';
import { FORM_FIELD_DEFAULTS } from '@shared/ui/form-field-defaults';
import { InlineAlert } from '@shared/ui/inline-alert/inline-alert';
import { Skeleton } from '@shared/ui/skeleton/skeleton';

import { adminResource } from '../common/admin-resource';
import { focusAfterRender, focusFirstInvalid } from '../common/admin-ui';

type TextField = 'subject' | 'body';

@Component({
  selector: 'hd-templates-page',
  imports: [
    DatePipe,
    ErrorState,
    InlineAlert,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSlideToggleModule,
    ReactiveFormsModule,
    Skeleton,
  ],
  providers: [FORM_FIELD_DEFAULTS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './templates.page.html',
  styleUrl: './templates.page.scss',
})
export class TemplatesPage implements HasUnsavedChanges {
  private readonly api = inject(AdminApi);
  private readonly confirm = inject(ConfirmService);
  private readonly notify = inject(NotifyService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private readonly subjectRef = viewChild.required<ElementRef<HTMLInputElement>>('subjectInput');
  private readonly bodyRef = viewChild.required<ElementRef<HTMLTextAreaElement>>('bodyInput');

  protected readonly form = new FormGroup({
    subject: new FormControl('', { nonNullable: true, validators: trimmedLength(1, 255) }),
    body: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(10000)],
    }),
    enabled: new FormControl(true, { nonNullable: true }),
  });
  protected readonly items = signal<NotificationTemplateDto[]>([]);
  private readonly code = signal<NotificationType | null>(null);
  protected readonly selected = computed(
    () => this.items().find((item) => item.code === this.code()) ?? null,
  );
  protected readonly saving = signal(false);
  protected readonly previewing = signal(false);
  protected readonly preview = signal<TemplatePreviewResponse | null>(null);
  protected readonly alert = signal<string | null>(null);

  private lastField: TextField = 'body';
  private selection: Record<TextField, { start: number; end: number } | null> = {
    subject: null,
    body: null,
  };

  protected readonly templates = adminResource(() =>
    this.api.templates().pipe(tap((list) => this.fill(list))),
  );

  hasUnsavedChanges(): boolean {
    return this.form.dirty;
  }

  protected token(name: string): string {
    return `{{${name}}}`;
  }

  protected select(template: NotificationTemplateDto): void {
    if (template.code === this.code()) {
      return;
    }
    if (!this.form.dirty) {
      this.open(template);
      return;
    }
    this.confirm
      .confirm({
        title: 'Уйти со страницы?',
        text: 'Введенные данные не сохранятся.',
        confirmLabel: 'Уйти',
        tone: 'danger',
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((confirmed) => {
        if (confirmed) {
          this.open(template);
        }
      });
  }

  protected remember(field: TextField): void {
    this.lastField = field;
  }

  protected saveSelection(field: TextField, el: HTMLInputElement | HTMLTextAreaElement): void {
    this.selection[field] = { start: el.selectionStart ?? 0, end: el.selectionEnd ?? 0 };
  }

  protected insert(name: string): void {
    const field = this.lastField;
    const el = (field === 'body' ? this.bodyRef() : this.subjectRef()).nativeElement;
    const control = this.form.controls[field];
    const value = control.value;
    const focused = el.ownerDocument.activeElement === el;
    const saved = this.selection[field];
    const start = focused ? (el.selectionStart ?? value.length) : (saved?.start ?? value.length);
    const end = focused ? (el.selectionEnd ?? start) : (saved?.end ?? start);
    const token = this.token(name);
    control.setValue(value.slice(0, start) + token + value.slice(end));
    control.markAsDirty();
    const caret = start + token.length;
    afterNextRender(
      () => {
        el.focus();
        el.setSelectionRange(caret, caret);
      },
      { injector: this.injector },
    );
  }

  protected revert(): void {
    const template = this.selected();
    if (template) {
      this.open(template);
      focusAfterRender(this.injector, null, () => this.heading().nativeElement);
    }
  }

  protected showPreview(): void {
    const code = this.code();
    if (this.previewing() || !code) {
      return;
    }
    this.preview.set(null);
    if (!this.check()) {
      return;
    }
    this.previewing.set(true);
    this.api
      .previewTemplate(code, this.form.getRawValue())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (preview) => {
          this.previewing.set(false);
          if (this.code() === code) {
            this.preview.set(preview);
          }
        },
        error: (error: HttpErrorResponse) => {
          this.previewing.set(false);
          this.fail(code, error);
        },
      });
  }

  protected save(): void {
    const code = this.code();
    if (this.saving() || !code || !this.check()) {
      return;
    }
    this.saving.set(true);
    this.api
      .updateTemplate(code, this.form.getRawValue())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          this.saving.set(false);
          this.items.update((items) => items.map((item) => (item.code === saved.code ? saved : item)));
          if (this.code() === saved.code) {
            const { subject, body, enabled } = saved;
            this.form.reset({ subject, body, enabled });
          }
          this.notify.success('Шаблон сохранен');
        },
        error: (error: HttpErrorResponse) => {
          this.saving.set(false);
          this.fail(code, error);
        },
      });
  }

  private check(): boolean {
    this.alert.set(null);
    if (this.form.valid) {
      return true;
    }
    this.form.markAllAsTouched();
    focusFirstInvalid(this.host.nativeElement, this.injector);
    return false;
  }

  private fail(code: NotificationType, error: HttpErrorResponse): void {
    const problem = toApiProblem(error);
    if (this.code() !== code) {
      this.notify.error(problem.detail);
      return;
    }
    this.preview.set(null);
    this.alert.set(applyServerErrors(this.form, problem, { codes: { UNKNOWN_TEMPLATE_VARIABLE: 'body' } }));
    focusFirstInvalid(this.host.nativeElement, this.injector);
  }

  private fill(list: NotificationTemplateDto[]): void {
    this.items.set(list);
    const current = list.find((item) => item.code === this.code()) ?? list[0];
    if (current) {
      this.open(current);
    }
  }

  private open({ code, subject, body, enabled }: NotificationTemplateDto): void {
    this.code.set(code);
    this.form.reset({ subject, body, enabled });
    this.lastField = 'body';
    this.selection = { subject: null, body: null };
    this.preview.set(null);
    this.alert.set(null);
  }
}
