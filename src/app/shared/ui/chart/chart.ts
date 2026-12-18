import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  InjectionToken,
  afterNextRender,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import type { EChartsCoreOption, EChartsType } from 'echarts/core';

export type EchartsInit = (el: HTMLElement, theme?: null, opts?: { renderer?: 'canvas' }) => EChartsType;

/** ECharts загружается отдельными чанками только при первой отрисовке графика. */
export const ECHARTS_INIT = new InjectionToken<() => Promise<EchartsInit>>('ECHARTS_INIT', {
  providedIn: 'root',
  factory: () => async () => {
    const [core, parts] = await Promise.all([import('./echarts-setup'), import('./echarts-parts')]);
    core.use(parts.CHART_PARTS);
    return core.init as EchartsInit;
  },
});

@Component({
  selector: 'hd-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'img',
    '[attr.aria-label]': 'label()',
    '[style.height]': 'height()',
  },
  template: `
    <div #canvas class="canvas" aria-hidden="true"></div>
    @if (failed()) {
      <p class="failed">График не загрузился. Данные доступны в таблице.</p>
    }
  `,
  styles: `
    :host {
      display: block;
      position: relative;
    }

    .canvas {
      width: 100%;
      height: 100%;
    }

    .failed {
      position: absolute;
      inset: 0;
      margin: 0;
      color: var(--color-text-muted);
      font-size: var(--font-size-sm);
    }
  `,
})
export class ChartComponent {
  readonly option = input.required<EChartsCoreOption>();
  readonly label = input.required<string>();
  readonly height = input('16rem');

  protected readonly failed = signal(false);

  private readonly canvas = viewChild.required<ElementRef<HTMLElement>>('canvas');
  private readonly loader = inject(ECHARTS_INIT);
  private chart: EChartsType | undefined;

  constructor() {
    let destroyed = false;
    let observer: ResizeObserver | undefined;

    afterNextRender(() => {
      this.loader()
        .then((init) => {
          if (destroyed) return;
          const element = this.canvas().nativeElement;
          this.chart = init(element, null, { renderer: 'canvas' });
          this.chart.setOption(this.option(), { notMerge: true });
          if (typeof ResizeObserver === 'function') {
            observer = new ResizeObserver(() => this.chart?.resize());
            observer.observe(element);
          }
        })
        .catch(() => this.failed.set(true));
    });

    effect(() => {
      const option = this.option();
      this.chart?.setOption(option, { notMerge: true });
    });

    inject(DestroyRef).onDestroy(() => {
      destroyed = true;
      observer?.disconnect();
      this.chart?.dispose();
      this.chart = undefined;
    });
  }
}
