import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { FormGroupDirective, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Router } from '@angular/router';

import { toApiProblem } from '@core/api/api-problem';
import type { UserDto } from '@core/api/models';
import { START_URL } from '@core/auth/access';
import { AuthService } from '@core/auth/auth.service';
import { safeReturnUrl } from '@core/auth/return-url';
import { MOCK_ENABLED } from '@env/mock-backend';
import { FORM_FIELD_DEFAULTS } from '@shared/ui/form-field-defaults';
import { InlineAlert } from '@shared/ui/inline-alert/inline-alert';

import { AuthLayout } from './auth-layout';
import { retryAfterSeconds } from './retry-after';

@Component({
  selector: 'hd-login-page',
  imports: [
    AuthLayout,
    InlineAlert,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    ReactiveFormsModule,
  ],
  providers: [FORM_FIELD_DEFAULTS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login.page.html',
  styles: `
    h1 {
      margin: 0;
      font-size: var(--font-size-2xl);
      font-weight: 600;
    }

    form {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-4);
    }

    .submit {
      width: 100%;
    }
  `,
})
export class LoginPage {
  readonly returnUrl = input<string>();

  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly formDirective = viewChild.required(FormGroupDirective);
  private readonly usernameInput = viewChild.required<ElementRef<HTMLInputElement>>('usernameInput');
  private readonly passwordInput = viewChild.required<ElementRef<HTMLInputElement>>('passwordInput');

  protected readonly form = inject(NonNullableFormBuilder).group({
    username: ['', [Validators.required, Validators.pattern(/\S/)]],
    password: ['', Validators.required],
  });
  protected readonly passwordVisible = signal(false);
  protected readonly capsLock = signal(false);
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly mockEnabled = MOCK_ENABLED;

  protected updateCapsLock(event: KeyboardEvent): void {
    this.capsLock.set(event.getModifierState('CapsLock'));
  }

  protected submit(): void {
    if (this.pending()) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      const first = this.form.controls.username.invalid ? this.usernameInput() : this.passwordInput();
      first.nativeElement.focus();
      return;
    }
    this.error.set(null);
    this.pending.set(true);
    const { username, password } = this.form.getRawValue();
    this.auth.login({ username: username.trim(), password }).subscribe({
      next: (user) => this.leave(user),
      error: (error: HttpErrorResponse) => {
        this.pending.set(false);
        this.showError(error);
      },
    });
  }

  private leave(user: UserDto): void {
    const target = user.mustChangePassword
      ? '/change-password'
      : (safeReturnUrl(this.returnUrl()) ?? START_URL[user.role]);
    // При неудачном переходе страница остается: кнопка должна снова работать.
    void this.router.navigateByUrl(target, { replaceUrl: true }).then(
      (ok) => {
        if (!ok) {
          this.pending.set(false);
        }
      },
      () => this.pending.set(false),
    );
  }

  private showError(error: HttpErrorResponse): void {
    if (error.status === 401) {
      this.error.set('Неверный логин или пароль');
      // resetForm снимает признак отправки: пустое поле пароля не краснеет сразу.
      this.formDirective().resetForm({ username: this.form.controls.username.value, password: '' });
      this.passwordInput().nativeElement.focus();
      return;
    }
    if (error.status === 429) {
      const seconds = retryAfterSeconds(error.headers.get('Retry-After'), Date.now());
      this.error.set(
        seconds === null
          ? 'Слишком много попыток. Повторите позже'
          : `Слишком много попыток. Повторите через ${Math.max(1, Math.ceil(seconds / 60))} мин`,
      );
      return;
    }
    const problem = toApiProblem(error);
    if (error.status === 400) {
      const unmapped: string[] = [];
      for (const { field, message } of problem.errors ?? []) {
        const control = this.form.get(field);
        if (control) {
          control.setErrors({ server: message });
          control.markAsTouched();
        } else {
          unmapped.push(message);
        }
      }
      if (!problem.errors?.length) {
        this.error.set(problem.detail);
      } else if (unmapped.length) {
        this.error.set(unmapped.join(' '));
      }
      return;
    }
    this.error.set(problem.detail);
  }
}
