import { ChangeDetectionStrategy, Component, DOCUMENT, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTableModule } from '@angular/material/table';
import type { EChartsCoreOption } from 'echarts/core';

import type {
  ApiProblem,
  CategoryDto,
  GroupDto,
  SlaBriefDto,
  SlaState,
  TicketPriority,
  TicketStatus,
  UserLookupDto,
  UserShortDto,
} from '@core/api/models';
import { mockHandle } from '@core/mock/mock-handle';
import { ThemeService } from '@core/theme/theme.service';
import { MOCK_ENABLED } from '@env/mock-backend';
import { DemoResetService } from '@shared/demo/demo-reset.service';
import { PRIORITY_META, STATUS_META } from '@shared/format/labels';
import { NotifyService } from '@shared/notify/notify.service';
import { CategorySelect } from '@shared/ui/category-select/category-select';
import { ChartComponent } from '@shared/ui/chart/chart';
import { ChartPalette } from '@shared/ui/chart/chart-palette';
import { ChartCard } from '@shared/ui/chart-card/chart-card';
import { ConfirmService } from '@shared/ui/confirm-dialog/confirm.service';
import { CopyButton } from '@shared/ui/copy-button/copy-button';
import { EmptyState } from '@shared/ui/empty-state/empty-state';
import { ErrorState } from '@shared/ui/error-state/error-state';
import { FileDropzone } from '@shared/ui/file-dropzone/file-dropzone';
import { FORM_FIELD_DEFAULTS } from '@shared/ui/form-field-defaults';
import { AlertTone, InlineAlert } from '@shared/ui/inline-alert/inline-alert';
import { KpiItem, KpiList } from '@shared/ui/kpi-list/kpi-list';
import { PageHeader } from '@shared/ui/page-header/page-header';
import { IsoPeriod, presetPeriod } from '@shared/ui/period-picker/period';
import { PeriodPicker } from '@shared/ui/period-picker/period-picker';
import { PriorityBadge } from '@shared/ui/priority-badge/priority-badge';
import { RelativeTime } from '@shared/ui/relative-time/relative-time';
import { Skeleton } from '@shared/ui/skeleton/skeleton';
import { SlaIndicator } from '@shared/ui/sla-indicator/sla-indicator';
import { StatusBadge } from '@shared/ui/status-badge/status-badge';
import { UserAvatar } from '@shared/ui/user-avatar/user-avatar';
import { UserPicker } from '@shared/ui/user-picker/user-picker';

const COLOR_TOKENS = [
  'bg',
  'surface',
  'surface-2',
  'border',
  'border-strong',
  'text',
  'text-muted',
  'primary',
  'primary-bg',
  'on-primary',
  'focus',
  'success',
  'success-bg',
  'warning',
  'warning-bg',
  'danger',
  'danger-bg',
  'on-danger',
  'info',
  'info-bg',
  'internal',
  'internal-bg',
].map((name) => `--color-${name}`);

const HOUR = 3_600_000;

function slaSample(state: SlaState, offsetMs: number | null): SlaBriefDto {
  return {
    state,
    activeTarget: offsetMs === null ? null : 'RESOLUTION',
    activeDueAt: offsetMs === null ? null : new Date(Date.now() + offsetMs).toISOString(),
  };
}

function categorySample(id: number, name: string, children: CategoryDto[] = []): CategoryDto {
  return {
    id,
    name,
    parentId: null,
    active: true,
    slaResponseMinutes: null,
    slaResolutionMinutes: null,
    effectiveSlaResponseMinutes: 1440,
    effectiveSlaResolutionMinutes: 2400,
    defaultPriority: null,
    groupIds: [],
    children: children.map((child) => ({ ...child, parentId: id })),
  };
}

@Component({
  selector: 'hd-dev-ui-page',
  imports: [
    CategorySelect,
    ChartCard,
    ChartComponent,
    CopyButton,
    EmptyState,
    ErrorState,
    FileDropzone,
    InlineAlert,
    KpiList,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatInputModule,
    MatRadioModule,
    MatSelectModule,
    MatSlideToggleModule,
    MatTableModule,
    PageHeader,
    PeriodPicker,
    PriorityBadge,
    ReactiveFormsModule,
    RelativeTime,
    Skeleton,
    SlaIndicator,
    StatusBadge,
    UserAvatar,
    UserPicker,
  ],
  providers: [FORM_FIELD_DEFAULTS, ChartPalette],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dev-ui.page.html',
  styleUrl: './dev-ui.page.scss',
})
export default class DevUiPage {
  private readonly theme = inject(ThemeService);
  private readonly root = inject(DOCUMENT).documentElement;
  private readonly confirmService = inject(ConfirmService);
  private readonly demoReset = inject(DemoResetService);
  protected readonly notify = inject(NotifyService);

  protected readonly swatches = computed(() => {
    // Зависимости от темы: значения токенов читаются заново после переключения.
    this.theme.mode();
    this.theme.systemDark();
    const style = getComputedStyle(this.root);
    return COLOR_TOKENS.map((name) => ({ name, value: style.getPropertyValue(name).trim() }));
  });

  protected readonly fontSizes = ['xs', 'sm', 'md', 'lg', 'xl', '2xl', '3xl'];
  protected readonly statuses = Object.keys(STATUS_META) as TicketStatus[];
  protected readonly priorities = Object.keys(PRIORITY_META) as TicketPriority[];
  protected readonly alertTones: AlertTone[] = ['info', 'success', 'warning', 'danger'];
  protected readonly slaSamples = [
    slaSample('OK', 26 * HOUR),
    slaSample('WARNING', 1.2 * HOUR),
    slaSample('BREACHED', -0.6 * HOUR),
    slaSample('MET', null),
    slaSample('NOT_APPLICABLE', null),
  ];
  protected readonly user: UserShortDto = { id: 3, fullName: 'Дмитрий Волков', role: 'EXECUTOR' };
  protected readonly earlier = new Date(Date.now() - 5 * 60_000).toISOString();
  protected readonly problem: ApiProblem = {
    title: 'Ошибка сервера',
    status: 500,
    detail: 'Не удалось загрузить данные.',
    code: 'INTERNAL_ERROR',
    traceId: '4f1c9a2b7d3e8a10',
  };

  protected readonly columns = ['number', 'title', 'priority', 'sla'];
  protected readonly rows: {
    number: string;
    title: string;
    priority: TicketPriority;
    sla: SlaBriefDto;
  }[] = [
    { number: 'HD-0001', title: 'Не печатает плоттер', priority: 'MEDIUM', sla: slaSample('OK', 8 * HOUR) },
    { number: 'HD-0002', title: 'Нет доступа к сети', priority: 'HIGH', sla: slaSample('WARNING', HOUR) },
    {
      number: 'HD-0003',
      title: 'Не запускается Revit',
      priority: 'CRITICAL',
      sla: slaSample('BREACHED', -HOUR),
    },
  ];

  protected readonly form = new FormGroup({
    title: new FormControl('', { nonNullable: true, validators: Validators.required }),
    description: new FormControl('', { nonNullable: true, validators: Validators.required }),
    priority: new FormControl<TicketPriority | null>(null, Validators.required),
    agree: new FormControl(false, { nonNullable: true }),
    channel: new FormControl('web', { nonNullable: true }),
    internal: new FormControl(false, { nonNullable: true }),
  });
  protected readonly priorityMeta = PRIORITY_META;

  protected readonly categories: CategoryDto[] = [
    categorySample(1, 'Рабочая станция и периферия', [categorySample(2, 'Принтеры и плоттеры')]),
    categorySample(3, 'Сетевые инциденты'),
  ];
  protected readonly category = new FormControl<number | null>(null);
  protected readonly groups: GroupDto[] = [
    { id: 1, name: 'Сетевая группа', members: [], categoryIds: [] },
    { id: 2, name: 'Рабочие места', members: [], categoryIds: [] },
  ];
  protected readonly users: UserLookupDto[] = [
    { id: 3, fullName: 'Дмитрий Волков', role: 'EXECUTOR', groupIds: [1] },
    { id: 4, fullName: 'Анна Смирнова', role: 'OPERATOR', groupIds: [1, 2] },
  ];
  protected readonly assignee = new FormControl<number | null>(null);
  protected readonly files = signal<File[]>([]);
  protected readonly compactFiles = signal<File[]>([]);

  protected readonly period = signal<IsoPeriod>(presetPeriod('d30', new Date()));
  protected readonly kpis: KpiItem[] = [
    { label: 'Всего заявок за период', value: '30' },
    { label: 'Средняя оценка', value: '-', hint: 'Нет оценок за период' },
  ];
  protected readonly chartDays = [
    { day: '01.06', count: 4 },
    { day: '02.06', count: 7 },
    { day: '03.06', count: 2 },
  ];
  private readonly chartPalette = inject(ChartPalette);
  protected readonly chartOption = computed<EChartsCoreOption>(() => {
    const palette = this.chartPalette.palette();
    return {
      color: [palette.primary],
      textStyle: { fontFamily: palette.fontFamily, color: palette.textMuted },
      animation: !palette.reducedMotion,
      aria: { enabled: true, label: { enabled: false }, decal: { show: true } },
      xAxis: { type: 'category', data: this.chartDays.map((item) => item.day) },
      yAxis: { type: 'value' },
      series: [{ type: 'bar', data: this.chartDays.map((item) => item.count) }],
    };
  });

  protected readonly comfortable = signal(false);
  protected readonly mockEnabled = MOCK_ENABLED;

  protected openConfirm(): void {
    this.confirmService
      .confirm({
        title: 'Отменить заявку?',
        text: 'Это действие нельзя отменить.',
        confirmLabel: 'Отменить заявку',
        tone: 'danger',
      })
      .subscribe((confirmed) => this.notify.info(confirmed ? 'Подтверждено' : 'Закрыто без изменений'));
  }

  protected setOffline(on: boolean): void {
    mockHandle()?.offline(on);
  }

  protected setLatency(min: number, max: number): void {
    mockHandle()?.setLatency(min, max);
  }

  protected resetMock(): void {
    this.demoReset.reset();
  }
}
