import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormGroupDirective, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

import { toApiProblem } from '@core/api/api-problem';
import type { UserDto } from '@core/api/models';
import { AuthService } from '@core/auth/auth.service';
import { passwordPolicyValidator, passwordRules, passwordsMatchValidator } from '@core/auth/password-policy';
import { FORM_FIELD_DEFAULTS } from '@shared/ui/form-field-defaults';
import { InlineAlert } from '@shared/ui/inline-alert/inline-alert';

let nextId = 0;

@Component({
  selector: 'hd-change-password-form',
  imports: [
    InlineAlert,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    ReactiveFormsModule,
  ],
  providers: [FORM_FIELD_DEFAULTS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './change-password-form.html',
  styles: `
    :host {
      display: block;
    }

    form {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-4);
    }

    .rules {
      display: grid;
      gap: var(--space-1);
      margin: 0;
      padding: 0;
      font-size: var(--font-size-sm);
      list-style: none;
    }

    .rules li {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      color: var(--color-text-muted);
    }

    .rules li.met {
      color: var(--color-text);
    }

    .rules mat-icon {
      flex: none;
      width: 1.25rem;
      height: 1.25rem;
    }

    .submit {
      justify-self: start;
    }
  `,
})
export class ChangePasswordForm {
  readonly changed = output<UserDto>();

  private readonly auth = inject(AuthService);
  private readonly formDirective = viewChild.required(FormGroupDirective);
  private readonly currentInput = viewChild.required<ElementRef<HTMLInputElement>>('currentInput');
  private readonly newInput = viewChild.required<ElementRef<HTMLInputElement>>('newInput');
  private readonly confirmInput = viewChild.required<ElementRef<HTMLInputElement>>('confirmInput');

  protected readonly rulesId = `password-rules-${nextId++}`;
  protected readonly username = computed(() => this.auth.currentUser()?.username ?? '');
  protected readonly form = inject(NonNullableFormBuilder).group(
    {
      currentPassword: ['', Validators.required],
      newPassword: ['', [Validators.required, passwordPolicyValidator]],
      confirmPassword: ['', Validators.required],
    },
    { validators: passwordsMatchValidator('newPassword', 'confirmPassword') },
  );
  protected readonly visible = signal(false);
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);

  private readonly newPassword = toSignal(this.form.controls.newPassword.valueChanges, { initialValue: '' });
  protected readonly rules = computed(() => {
    const rules = passwordRules(this.newPassword());
    return [
      { label: 'От 8 до 72 символов', met: rules.length },
      { label: 'Есть буква', met: rules.letter },
      { label: 'Есть цифра', met: rules.digit },
    ];
  });

  protected submit(): void {
    if (this.pending()) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      const { currentPassword, newPassword } = this.form.controls;
      const first = currentPassword.invalid
        ? this.currentInput()
        : newPassword.invalid
          ? this.newInput()
          : this.confirmInput();
      first.nativeElement.focus();
      return;
    }
    this.error.set(null);
    this.pending.set(true);
    const { currentPassword, newPassword } = this.form.getRawValue();
    this.auth.changePassword({ currentPassword, newPassword }).subscribe({
      next: (user) => {
        this.pending.set(false);
        // resetForm очищает поля и снимает признак отправки.
        this.formDirective().resetForm();
        this.changed.emit(user);
      },
      error: (error: HttpErrorResponse) => {
        this.pending.set(false);
        this.showError(error);
      },
    });
  }

  /** 0, 5xx и 401 показывает интерцептор. */
  private showError(error: HttpErrorResponse): void {
    const problem = toApiProblem(error);
    if (error.status === 422 && problem.code === 'INVALID_CURRENT_PASSWORD') {
      this.setServerError('currentPassword', problem.detail);
      this.currentInput().nativeElement.focus();
    } else if (error.status === 422) {
      this.error.set(problem.detail);
    } else if (error.status === 400) {
      const unmapped: string[] = [];
      for (const { field, message } of problem.errors ?? []) {
        if (field === 'currentPassword' || field === 'newPassword') {
          this.setServerError(field, message);
        } else {
          unmapped.push(message);
        }
      }
      if (!problem.errors?.length) {
        this.error.set(problem.detail);
      } else if (unmapped.length) {
        this.error.set(unmapped.join(' '));
      }
    }
  }

  private setServerError(field: 'currentPassword' | 'newPassword', message: string): void {
    const control = this.form.controls[field];
    control.setErrors({ server: message });
    control.markAsTouched();
  }
}
