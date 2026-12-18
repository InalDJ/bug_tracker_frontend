import { BreakpointObserver } from '@angular/cdk/layout';
import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { debounceTime, filter, map, merge } from 'rxjs';

import { CatalogApi } from '@core/api/catalog-api.service';
import { fromIsoDate, toIsoDate } from '@core/api/http-params';
import type {
  CategoryDto,
  GroupDto,
  TicketPriority,
  TicketStatus,
  UserLookupDto,
  UserRole,
} from '@core/api/models';
import { PRIORITY_META, STATUS_META } from '@shared/format/labels';
import { MOBILE_QUERY } from '@shared/ui/breakpoints';
import { CategorySelect } from '@shared/ui/category-select/category-select';
import { DATE_PROVIDERS } from '@shared/ui/date-adapter';
import { FORM_FIELD_DEFAULTS } from '@shared/ui/form-field-defaults';

import {
  ListFilters,
  ListState,
  MAX_QUERY_LENGTH,
  NO_FILTERS,
  SlaFilter,
  VIEWS,
  parseTicketRef,
} from './ticket-list-url';

interface Chip {
  key: string;
  text: string;
  cleared: ListFilters;
}

const SLA_OPTIONS: { value: SlaFilter; label: string }[] = [
  { value: 'OK', label: 'В норме' },
  { value: 'WARNING', label: 'Под угрозой' },
  { value: 'BREACHED', label: 'Нарушен' },
];

function findCategory(categories: readonly CategoryDto[], id: number, parent = ''): string | null {
  for (const category of categories) {
    const label = `${parent}${category.name}`;
    if (category.id === id) {
      return label;
    }
    const nested = findCategory(category.children, id, `${label} / `);
    if (nested !== null) {
      return nested;
    }
  }
  return null;
}

function shortDate(iso: string): string {
  return iso.split('-').reverse().join('.');
}

@Component({
  selector: 'hd-ticket-filters',
  imports: [
    CategorySelect,
    MatButtonModule,
    MatDatepickerModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    NgTemplateOutlet,
    ReactiveFormsModule,
  ],
  providers: [FORM_FIELD_DEFAULTS, ...DATE_PROVIDERS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ticket-filters.html',
  styleUrl: './ticket-filters.scss',
})
export class TicketFilters implements OnInit {
  readonly state = input.required<ListState>();
  readonly role = input.required<UserRole>();
  readonly filtersChange = output<ListFilters>();
  /** Enter с полным номером заявки в поиске. */
  readonly jump = output<string>();

  private readonly catalog = inject(CatalogApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly breakpoints = inject(BreakpointObserver);

  protected readonly mobile = toSignal(
    this.breakpoints.observe(MOBILE_QUERY).pipe(map((result) => result.matches)),
    { initialValue: this.breakpoints.isMatched(MOBILE_QUERY) },
  );
  protected readonly open = signal(false);

  protected readonly categories = signal<CategoryDto[]>([]);
  protected readonly users = signal<UserLookupDto[]>([]);
  protected readonly groups = signal<GroupDto[]>([]);

  protected readonly statuses = (Object.keys(STATUS_META) as TicketStatus[]).map((value) => ({
    value,
    label: STATUS_META[value].label,
  }));
  protected readonly priorities = (Object.keys(PRIORITY_META) as TicketPriority[]).map((value) => ({
    value,
    label: PRIORITY_META[value].label,
  }));
  protected readonly slaOptions = SLA_OPTIONS;

  protected readonly form = new FormGroup({
    q: new FormControl('', { nonNullable: true }),
    status: new FormControl<TicketStatus[]>([], { nonNullable: true }),
    priority: new FormControl<TicketPriority[]>([], { nonNullable: true }),
    categoryId: new FormControl<number | null>(null),
    assigneeId: new FormControl<number | null>(null),
    groupId: new FormControl<number | null>(null),
    // blur: неполная дата во время набора не должна уходить в URL и переписывать поле.
    createdFrom: new FormControl<Date | null>(null, { updateOn: 'blur' }),
    createdTo: new FormControl<Date | null>(null, { updateOn: 'blur' }),
    sla: new FormControl<SlaFilter | null>(null),
  });

  protected readonly staff = computed(() => this.role() !== 'REQUESTER');
  private readonly locks = computed<readonly string[]>(() => VIEWS[this.state().view].locks);

  protected readonly chips = computed(() => {
    const filters = this.state().filters;
    const chips: Chip[] = [];
    const add = (key: string, text: string, cleared: ListFilters) => chips.push({ key, text, cleared });
    if (filters.q) {
      add('q', `Поиск: «${filters.q}»`, { q: undefined });
    }
    if (filters.status?.length) {
      const names = filters.status.map((value) => STATUS_META[value].label).join(', ');
      add('status', `Статус: ${names}`, { status: undefined });
    }
    if (filters.priority?.length) {
      const names = filters.priority.map((value) => PRIORITY_META[value].label).join(', ');
      add('priority', `Приоритет: ${names}`, { priority: undefined });
    }
    if (filters.categoryId !== undefined) {
      const name = findCategory(this.categories(), filters.categoryId) ?? `№ ${filters.categoryId}`;
      add('categoryId', `Категория: ${name}`, { categoryId: undefined });
    }
    if (filters.assigneeId !== undefined) {
      const name = this.users().find((user) => user.id === filters.assigneeId)?.fullName;
      add('assigneeId', `Исполнитель: ${name ?? `№ ${filters.assigneeId}`}`, { assigneeId: undefined });
    }
    if (filters.groupId !== undefined) {
      const name = this.groups().find((group) => group.id === filters.groupId)?.name;
      add('groupId', `Группа: ${name ?? `№ ${filters.groupId}`}`, { groupId: undefined });
    }
    if (filters.sla) {
      const name = SLA_OPTIONS.find((option) => option.value === filters.sla)?.label;
      add('sla', `SLA: ${name}`, { sla: undefined });
    }
    if (filters.createdFrom || filters.createdTo) {
      const from = filters.createdFrom ? ` с ${shortDate(filters.createdFrom)}` : '';
      const to = filters.createdTo ? ` по ${shortDate(filters.createdTo)}` : '';
      add('created', `Создана:${from}${to}`, { createdFrom: undefined, createdTo: undefined });
    }
    return chips;
  });

  /** Последний текст поиска, отправленный наружу или полученный из состояния. */
  private lastQ = '';
  private syncing = false;

  constructor() {
    effect(() => {
      const state = this.state();
      untracked(() => this.sync(state));
    });

    const { q, ...others } = this.form.controls;
    q.valueChanges
      .pipe(
        debounceTime(300),
        // Значение читается в момент срабатывания: сброс фильтров во время паузы не отменяется.
        map(() => q.value.trim()),
        filter((value) => value !== this.lastQ),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.emit());
    merge(...Object.values(others).map((control: AbstractControl) => control.valueChanges))
      .pipe(
        filter(() => !this.syncing),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.emit());
  }

  ngOnInit(): void {
    this.catalog
      .categories()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (list) => this.categories.set(list), error: () => this.categories.set([]) });
    if (!this.staff()) {
      return;
    }
    this.catalog
      .groups()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (list) => this.groups.set(list), error: () => this.groups.set([]) });
    this.catalog
      .users({ role: ['EXECUTOR', 'OPERATOR'], active: true })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (list) => this.users.set(list), error: () => this.users.set([]) });
  }

  protected locked(key: string): boolean {
    return this.locks().includes(key);
  }

  protected onSearchEnter(event: Event): void {
    const ref = parseTicketRef(this.form.controls.q.value);
    if (!ref) {
      return;
    }
    event.preventDefault();
    // Отложенный поиск перешел бы по URL уже после начала перехода к карточке и отменил бы его.
    if (this.form.controls.q.value.trim() !== this.lastQ) {
      this.emit();
    }
    this.jump.emit(ref);
  }

  protected remove(chip: Chip): void {
    this.filtersChange.emit({ ...this.state().filters, ...chip.cleared });
  }

  protected reset(): void {
    this.filtersChange.emit(NO_FILTERS);
  }

  private sync(state: ListState): void {
    const { filters } = state;
    const { base, locks } = VIEWS[state.view];
    const controls = this.form.controls;
    this.syncing = true;
    for (const key of ['status', 'assigneeId', 'sla'] as const) {
      if (locks.includes(key)) {
        controls[key].disable({ emitEvent: false });
      } else {
        controls[key].enable({ emitEvent: false });
      }
    }
    this.form.patchValue(
      {
        status: filters.status ?? (locks.includes('status') ? (base.status ?? []) : []),
        priority: filters.priority ?? [],
        assigneeId: filters.assigneeId ?? null,
        groupId: filters.groupId ?? null,
        createdFrom: fromIsoDate(filters.createdFrom ?? null),
        createdTo: fromIsoDate(filters.createdTo ?? null),
        sla: filters.sla ?? (locks.includes('sla') ? (base.sla ?? null) : null),
      },
      { emitEvent: false },
    );
    // С событием: CategorySelect обновляет свой текст по valueChanges.
    const categoryId = filters.categoryId ?? null;
    if (controls.categoryId.value !== categoryId) {
      controls.categoryId.setValue(categoryId);
    }
    if ((filters.q ?? '') !== this.lastQ) {
      this.lastQ = filters.q ?? '';
      controls.q.setValue(this.lastQ, { emitEvent: false });
    }
    this.syncing = false;
  }

  private emit(): void {
    const value = this.form.getRawValue();
    const unlocked = <T>(key: string, item: T | null): T | undefined =>
      this.locked(key) || item === null ? undefined : item;
    this.lastQ = value.q.trim();
    this.filtersChange.emit({
      q: this.lastQ.slice(0, MAX_QUERY_LENGTH) || undefined,
      status: unlocked('status', value.status),
      priority: value.priority,
      categoryId: value.categoryId ?? undefined,
      assigneeId: unlocked('assigneeId', value.assigneeId),
      groupId: value.groupId ?? undefined,
      createdFrom: value.createdFrom ? toIsoDate(value.createdFrom) : undefined,
      createdTo: value.createdTo ? toIsoDate(value.createdTo) : undefined,
      sla: unlocked('sla', value.sla),
    });
  }
}
