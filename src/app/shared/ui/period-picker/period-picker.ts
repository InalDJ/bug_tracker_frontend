import { BreakpointObserver } from '@angular/cdk/layout';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
} from '@angular/forms';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { map } from 'rxjs';

import { toIsoDate } from '@core/api/http-params';
import { formatDate } from '@shared/format/report-format';
import { MOBILE_QUERY } from '@shared/ui/breakpoints';
import { DATE_PROVIDERS } from '@shared/ui/date-adapter';
import { FORM_FIELD_DEFAULTS } from '@shared/ui/form-field-defaults';

import {
  IsoPeriod,
  MAX_PERIOD_DAYS,
  PRESETS,
  PresetId,
  REPORT_TODAY,
  matchPreset,
  parseIsoDate,
  periodDays,
  presetPeriod,
} from './period';

type Choice = PresetId | 'custom';

function maxPeriod(group: AbstractControl): ValidationErrors | null {
  const { start, end } = group.value as { start: Date | null; end: Date | null };
  return start && end && periodDays(start, end) > MAX_PERIOD_DAYS ? { maxPeriod: true } : null;
}

@Component({
  selector: 'hd-period-picker',
  imports: [
    MatButtonToggleModule,
    MatDatepickerModule,
    MatFormFieldModule,
    MatSelectModule,
    ReactiveFormsModule,
  ],
  providers: [FORM_FIELD_DEFAULTS, ...DATE_PROVIDERS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './period-picker.html',
  styleUrl: './period-picker.scss',
})
export class PeriodPicker {
  readonly value = input.required<IsoPeriod>();
  readonly label = input('Период');
  readonly presets = input(true);
  readonly valueChange = output<IsoPeriod>();

  private readonly today = inject(REPORT_TODAY)();
  protected readonly todayDate = this.today;
  protected readonly options: { id: Choice; label: string }[] = [
    ...PRESETS,
    { id: 'custom', label: 'Свой период' },
  ];

  protected readonly customOpen = signal(false);
  private readonly selected = computed<Choice>(() => matchPreset(this.value(), this.today) ?? 'custom');
  protected readonly choice = computed<Choice>(() => (this.customOpen() ? 'custom' : this.selected()));
  protected readonly showRange = computed(() => !this.presets() || this.choice() === 'custom');
  protected readonly rangeText = computed(
    () => `с ${formatDate(this.value().start)} по ${formatDate(this.value().end)}`,
  );
  protected readonly mobile = toSignal(
    inject(BreakpointObserver)
      .observe(MOBILE_QUERY)
      .pipe(map((state) => state.matches)),
    { initialValue: false },
  );

  protected readonly form = new FormGroup(
    {
      start: new FormControl<Date | null>(null),
      end: new FormControl<Date | null>(null),
    },
    { validators: maxPeriod },
  );
  /** Ошибка длины периода висит на группе, а поле показывает только ошибки своих input. */
  protected readonly errorMatcher: ErrorStateMatcher = {
    isErrorState: (control) => !!control && control.touched && (control.invalid || this.form.invalid),
  };

  constructor() {
    effect(() => {
      const { start, end } = this.value();
      this.form.setValue({ start: parseIsoDate(start), end: parseIsoDate(end) }, { emitEvent: false });
      if (matchPreset(this.value(), this.today)) this.customOpen.set(false);
    });
  }

  protected choose(id: Choice): void {
    if (id === 'custom') {
      this.customOpen.set(true);
      return;
    }
    this.customOpen.set(false);
    this.valueChange.emit(presetPeriod(id, this.today));
  }

  protected commit(): void {
    this.form.markAllAsTouched();
    const { start, end } = this.form.getRawValue();
    if (!this.form.valid || !start || !end) return;
    const next = { start: toIsoDate(start), end: toIsoDate(end) };
    if (next.start !== this.value().start || next.end !== this.value().end) {
      this.valueChange.emit(next);
    }
  }

  protected hasError(...codes: string[]): boolean {
    const { start, end } = this.form.controls;
    return codes.some((code) => start.hasError(code) || end.hasError(code));
  }
}
