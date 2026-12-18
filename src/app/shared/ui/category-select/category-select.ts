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
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { startWith } from 'rxjs';

import type { CategoryDto } from '@core/api/models';
import { FORM_FIELD_DEFAULTS } from '@shared/ui/form-field-defaults';

interface CategoryOption {
  id: number;
  label: string;
  prefix: string;
  name: string;
}

function flatten(categories: readonly CategoryDto[], parent: string | null = null): CategoryOption[] {
  return categories.flatMap((category) => {
    const prefix = parent === null ? '' : `${parent} / `;
    const option = { id: category.id, label: `${prefix}${category.name}`, prefix, name: category.name };
    return [option, ...flatten(category.children, category.name)];
  });
}

@Component({
  selector: 'hd-category-select',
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
      <mat-autocomplete
        #auto="matAutocomplete"
        [displayWith]="display"
        (optionSelected)="select($event.option.value)"
        (closed)="restore()"
      >
        @for (option of filtered(); track option.id) {
          <mat-option [value]="option" [class.child]="option.prefix">
            <span class="prefix">{{ option.prefix }}</span>{{ option.name }}
          </mat-option>
        }
      </mat-autocomplete>
    </mat-form-field>
  `,
  styles: `
    mat-form-field {
      width: 100%;
    }

    .child {
      padding-left: var(--space-6);
    }

    .prefix {
      color: var(--color-text-muted);
    }
  `,
})
export class CategorySelect implements OnInit {
  readonly categories = input.required<CategoryDto[]>();
  readonly control = input.required<FormControl<number | null>>();
  readonly label = input.required<string>();
  readonly hint = input<string>();

  private readonly destroyRef = inject(DestroyRef);

  protected readonly text = new FormControl<string | CategoryOption>('', { nonNullable: true });
  protected readonly value = signal<number | null>(null);
  protected readonly disabled = signal(false);
  private readonly query = signal('');
  private readonly options = computed(() => flatten(this.categories()));
  protected readonly filtered = computed(() => {
    const query = this.query().trim().toLowerCase();
    return this.options().filter((option) => option.label.toLowerCase().includes(query));
  });

  constructor() {
    effect(() => {
      this.options();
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
  }

  protected readonly display = (value: string | CategoryOption): string =>
    typeof value === 'string' ? value : value.label;

  protected onInput(event: Event): void {
    const typed = (event.target as HTMLInputElement).value;
    this.query.set(typed);
    if (typed === '' && this.value() !== null) {
      this.commit(null);
    }
  }

  protected select(option: CategoryOption): void {
    this.commit(option.id);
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
    this.text.setValue(this.options().find((option) => option.id === this.value())?.label ?? '');
    this.query.set('');
  }

  private commit(id: number | null): void {
    const control = this.control();
    control.markAsDirty();
    control.setValue(id);
  }
}
