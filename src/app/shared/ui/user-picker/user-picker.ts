import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatAutocompleteModule, MatAutocompleteTrigger } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import type { ErrorStateMatcher } from '@angular/material/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { startWith } from 'rxjs';

import type { GroupDto, UserLookupDto } from '@core/api/models';
import { ROLE_LABEL } from '@shared/format/labels';
import { FORM_FIELD_DEFAULTS } from '@shared/ui/form-field-defaults';

interface UserSection {
  id: number;
  name: string;
  /** Один пользователь может входить в несколько групп. */
  options: { key: string; user: UserLookupDto }[];
}

function section(id: number, name: string, members: UserLookupDto[]): UserSection {
  return { id, name, options: members.map((user) => ({ key: `${id}:${user.id}`, user })) };
}

function toSections(users: readonly UserLookupDto[], groups: readonly GroupDto[]): UserSection[] {
  const sorted = [...users].sort((a, b) => a.fullName.localeCompare(b.fullName, 'ru'));
  return [
    ...groups.map((group) =>
      section(
        group.id,
        group.name,
        sorted.filter((user) => user.groupIds.includes(group.id)),
      ),
    ),
    section(
      0,
      'Без группы',
      sorted.filter((user) => user.groupIds.length === 0),
    ),
  ];
}

@Component({
  selector: 'hd-user-picker',
  imports: [
    MatAutocompleteModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    ReactiveFormsModule,
  ],
  providers: [FORM_FIELD_DEFAULTS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <mat-form-field>
      <mat-label>{{ label() }}</mat-label>
      <input
        matInput
        #trigger="matAutocompleteTrigger"
        [formControl]="text"
        [errorStateMatcher]="errorState"
        [matAutocomplete]="auto"
        (input)="onInput($event)"
        (blur)="onBlur(trigger)"
      />
      @if (value() !== null && !disabled()) {
        <button
          matIconButton
          matSuffix
          type="button"
          [attr.aria-label]="'Очистить: ' + label()"
          (click)="clear()"
        >
          <mat-icon svgIcon="close" aria-hidden="true" />
        </button>
      }
      @if (hint(); as hintText) {
        <mat-hint>{{ hintText }}</mat-hint>
      }
      @if (serverError(); as message) {
        <mat-error>{{ message }}</mat-error>
      }
      <mat-autocomplete
        #auto="matAutocomplete"
        [displayWith]="display"
        (optionSelected)="select($event.option.value)"
        (closed)="restore()"
      >
        @for (group of filtered(); track group.id) {
          <mat-optgroup [label]="group.name">
            @for (option of group.options; track option.key) {
              <mat-option [value]="option.user">
                {{ option.user.fullName }}
                <span class="role">{{ roleLabel[option.user.role] }}</span>
              </mat-option>
            }
          </mat-optgroup>
        }
      </mat-autocomplete>
    </mat-form-field>
  `,
  styles: `
    mat-form-field {
      width: 100%;
    }

    .role {
      margin-left: var(--space-2);
      color: var(--color-text-muted);
    }
  `,
})
export class UserPicker implements OnInit {
  readonly users = input.required<UserLookupDto[]>();
  readonly groups = input.required<GroupDto[]>();
  readonly control = input.required<FormControl<number | null>>();
  readonly label = input.required<string>();
  readonly hint = input<string>();

  private readonly destroyRef = inject(DestroyRef);

  protected readonly roleLabel = ROLE_LABEL;
  protected readonly text = new FormControl<string | UserLookupDto>('', { nonNullable: true });
  protected readonly value = signal<number | null>(null);
  protected readonly disabled = signal(false);
  protected readonly serverError = signal<string | null>(null);
  private readonly query = signal('');
  private readonly sections = computed(() => toSections(this.users(), this.groups()));
  protected readonly filtered = computed(() => {
    const query = this.query().trim().toLowerCase();
    return this.sections()
      .map((group) => ({
        ...group,
        options: group.options.filter(({ user }) => user.fullName.toLowerCase().includes(query)),
      }))
      .filter((group) => group.options.length > 0);
  });
  /** Ошибка сервера лежит на внешнем контроле, а не на текстовом. */
  protected readonly errorState: ErrorStateMatcher = {
    isErrorState: () => this.serverError() !== null,
  };

  constructor() {
    effect(() => {
      this.users();
      untracked(() => this.restore());
    });
  }

  ngOnInit(): void {
    const control = this.control();
    control.valueChanges.pipe(startWith(control.value), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      // `control.value`, а не значение события: отключенный контрол тоже сообщает о себе.
      this.value.set(control.value);
      this.disabled.set(control.disabled);
      if (control.disabled) {
        this.text.disable();
      } else {
        this.text.enable();
      }
      this.restore();
    });
    control.statusChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.serverError.set((control.errors?.['server'] as string | undefined) ?? null);
    });
  }

  protected readonly display = (value: string | UserLookupDto): string =>
    typeof value === 'string' ? value : value.fullName;

  protected onInput(event: Event): void {
    const typed = (event.target as HTMLInputElement).value;
    this.query.set(typed);
    if (typed === '' && this.value() !== null) {
      this.commit(null);
    }
  }

  protected select(user: UserLookupDto): void {
    this.commit(user.id);
  }

  protected clear(): void {
    this.commit(null);
  }

  protected onBlur(trigger: MatAutocompleteTrigger): void {
    this.control().markAsTouched();
    // При открытой панели blur предшествует выбору опции; текст восстановит событие `closed`.
    if (!trigger.panelOpen) {
      this.restore();
    }
  }

  protected restore(): void {
    this.text.setValue(this.users().find((user) => user.id === this.value())?.fullName ?? '');
    this.query.set('');
  }

  private commit(id: number | null): void {
    const control = this.control();
    control.markAsDirty();
    control.setValue(id);
  }
}
