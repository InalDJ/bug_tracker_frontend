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
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';
import { MatSelectModule } from '@angular/material/select';
import type { Observable } from 'rxjs';

import { AdminApi } from '@core/api/admin-api.service';
import type { UserCreatedResponse } from '@core/api/admin-models';
import { toApiProblem } from '@core/api/api-problem';
import type { GroupDto, UserDto, UserRole } from '@core/api/models';
import { passwordPolicyValidator } from '@core/auth/password-policy';
import { ROLE_LABEL } from '@shared/format/labels';
import { applyServerErrors } from '@shared/forms/server-errors';
import { trimmedLength } from '@shared/forms/validators';
import { FORM_FIELD_DEFAULTS } from '@shared/ui/form-field-defaults';
import { InlineAlert } from '@shared/ui/inline-alert/inline-alert';

import { focusFirstInvalid } from '../common/admin-ui';
import { USERNAME_PATTERN } from '../common/admin-validators';

export type UserDialogData = { groups: GroupDto[]; selfId: number } & (
  { mode: 'create' } | { mode: 'edit'; user: UserDto }
);

type UserDialogResult = UserCreatedResponse | UserDto;

@Component({
  selector: 'hd-user-dialog',
  imports: [
    InlineAlert,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatRadioModule,
    MatSelectModule,
    ReactiveFormsModule,
  ],
  providers: [FORM_FIELD_DEFAULTS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './user-dialog.html',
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

    .login {
      margin: 0;
      overflow-wrap: anywhere;
    }

    mat-radio-group {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }
  `,
})
export class UserDialog {
  private readonly api = inject(AdminApi);
  private readonly ref = inject<MatDialogRef<UserDialog, UserDialogResult>>(MatDialogRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly data = inject<UserDialogData>(MAT_DIALOG_DATA);
  protected readonly user = this.data.mode === 'edit' ? this.data.user : null;
  protected readonly self = this.user?.id === this.data.selfId;
  protected readonly roleLabel = ROLE_LABEL;
  protected readonly roles = Object.keys(ROLE_LABEL) as UserRole[];

  protected readonly busy = signal(false);
  protected readonly alert = signal<string | null>(null);
  protected readonly showPassword = signal(false);

  protected readonly form = new FormGroup({
    username: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(USERNAME_PATTERN)],
    }),
    fullName: new FormControl(this.user?.fullName ?? '', {
      nonNullable: true,
      validators: trimmedLength(1, 255),
    }),
    email: new FormControl(this.user?.email ?? '', {
      nonNullable: true,
      validators: [Validators.required, Validators.email, Validators.maxLength(255)],
    }),
    role: new FormControl<UserRole | null>(this.user?.role ?? null, Validators.required),
    groupIds: new FormControl<number[]>(this.user?.groups.map((group) => group.id) ?? [], {
      nonNullable: true,
    }),
    passwordMode: new FormControl<'generate' | 'manual'>('generate', { nonNullable: true }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, passwordPolicyValidator],
    }),
  });

  constructor() {
    const { username, role, passwordMode, password } = this.form.controls;
    if (this.user) {
      username.disable();
      passwordMode.disable();
    }
    password.disable();
    if (this.self) {
      role.disable();
    }
    this.syncGroups(role.value);
    role.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => this.syncGroups(value));
    passwordMode.valueChanges.pipe(takeUntilDestroyed()).subscribe((mode) => {
      if (mode === 'manual') {
        password.enable();
      } else {
        password.disable();
      }
    });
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
    this.save()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => this.ref.close(result),
        error: (error: HttpErrorResponse) => {
          this.busy.set(false);
          this.ref.disableClose = false;
          this.alert.set(
            applyServerErrors(this.form, toApiProblem(error), {
              codes: {
                USERNAME_TAKEN: 'username',
                EMAIL_TAKEN: 'email',
                MEMBER_NOT_EXECUTOR: 'groupIds',
                LAST_ADMIN: 'role',
              },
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

  private save(): Observable<UserDialogResult> {
    const value = this.form.getRawValue();
    const { fullName, email, groupIds } = value;
    const role = value.role as UserRole;
    const data = this.data;
    if (data.mode === 'edit') {
      return this.api.updateUser(data.user.id, {
        fullName,
        email,
        role,
        active: data.user.active,
        groupIds,
      });
    }
    return this.api.createUser({
      username: value.username,
      fullName,
      email,
      role,
      groupIds,
      ...(value.passwordMode === 'manual' ? { password: value.password } : {}),
    });
  }

  private syncGroups(role: UserRole | null): void {
    const { groupIds } = this.form.controls;
    if (role === 'EXECUTOR') {
      groupIds.enable();
    } else {
      groupIds.setValue([]);
      groupIds.disable();
    }
  }
}
