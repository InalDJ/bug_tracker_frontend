import type { EChartsCoreOption } from 'echarts/core';
import { describe, expect, it } from 'vitest';

import type { Palette } from '@shared/ui/chart/chart-palette';

import { summaryFixture } from '../reports/common/report-fixtures';

import {
  categoryOption,
  dynamicsLabel,
  dynamicsOption,
  priorityOption,
  slaOption,
  statusOption,
} from './chart-options';

const PALETTE: Palette = {
  text: 'text',
  textMuted: 'muted',
  border: 'border',
  borderStrong: 'strong',
  surface: 'surface',
  primary: 'primary',
  info: 'info',
  warning: 'warning',
  success: 'success',
  danger: 'danger',
  fontFamily: 'sans-serif',
  reducedMotion: false,
};

interface Option {
  animation: boolean;
  aria: unknown;
  xAxis: { data: string[] };
  series: { data: unknown[] }[];
}

const read = (option: EChartsCoreOption) => option as unknown as Option;
const slices = (option: EChartsCoreOption) =>
  read(option).series[0]!.data as { name: string; value: number; itemStyle: { color: string } }[];

describe('chart options', () => {
  it('colors SLA breaches as danger only above 5%', () => {
    const sla = { evaluated: 20, met: 19, breached: 1, compliancePercent: 95, responseBreached: 0 };

    expect(slices(slaOption(sla, PALETTE))[1]!.itemStyle.color).toBe('strong');
    expect(slices(slaOption({ ...sla, met: 18, breached: 2 }, PALETTE))[1]!.itemStyle.color).toBe('danger');
  });

  it('keeps zero buckets and labels them by granularity', () => {
    const { timeline } = summaryFixture();

    const day = read(dynamicsOption(timeline, 'DAY', PALETTE));
    const week = read(dynamicsOption(timeline, 'WEEK', PALETTE));

    expect(day.xAxis.data).toEqual(['01.06', '02.06']);
    expect(week.xAxis.data).toEqual(['нед. 01.06', 'нед. 02.06']);
    expect(day.series.map((s) => s.data)).toEqual([
      [30, 0],
      [0, 5],
    ]);
    expect(dynamicsLabel(timeline, 'DAY')).toBe(
      'Динамика: поступило 30, закрыто 5; пик поступления 01.06, 30',
    );
  });

  it('omits zero statuses and keeps their colors', () => {
    const byStatus = { ...summaryFixture().byStatus, IN_PROGRESS: 0 };

    expect(slices(statusOption(byStatus, PALETTE)).map((s) => s.itemStyle.color)).toEqual([
      'info',
      'warning',
      'success',
      'muted',
      'strong',
    ]);
  });

  it('colors the labels of every axis with the muted text color', () => {
    const { timeline, byCategory } = summaryFixture();
    const options = [
      dynamicsOption(timeline, 'DAY', PALETTE),
      categoryOption(byCategory, PALETTE),
      priorityOption([], PALETTE),
    ];

    for (const option of options) {
      const { xAxis, yAxis } = option as unknown as Record<
        'xAxis' | 'yAxis',
        { axisLabel: { color: string } }
      >;
      expect([xAxis.axisLabel.color, yAxis.axisLabel.color]).toEqual(['muted', 'muted']);
    }
  });

  it('disables animation for reduced motion and keeps decal patterns', () => {
    const option = read(dynamicsOption([], 'DAY', { ...PALETTE, reducedMotion: true }));

    expect(option.animation).toBe(false);
    expect(option.aria).toEqual({ enabled: true, label: { enabled: false }, decal: { show: true } });
  });
});
