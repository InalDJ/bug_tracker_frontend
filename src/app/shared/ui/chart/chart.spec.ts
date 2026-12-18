import { TestBed } from '@angular/core/testing';
import type { EChartsType } from 'echarts/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ChartComponent, ECHARTS_INIT, EchartsInit } from './chart';

const tick = () => new Promise((resolve) => setTimeout(resolve));

function fakes() {
  const chart = { setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn() };
  const init = vi.fn(() => chart as unknown as EChartsType);
  return { chart, init };
}

async function setup(loader: () => Promise<EchartsInit>) {
  TestBed.configureTestingModule({ providers: [{ provide: ECHARTS_INIT, useValue: loader }] });
  const fixture = TestBed.createComponent(ChartComponent);
  fixture.componentRef.setInput('option', { series: [] });
  fixture.componentRef.setInput('label', 'Динамика заявок');
  fixture.autoDetectChanges();
  await fixture.whenStable();
  await tick();
  return fixture;
}

describe('ChartComponent', () => {
  const observe = vi.fn();
  const disconnect = vi.fn();

  beforeEach(() => {
    observe.mockClear();
    disconnect.mockClear();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = observe;
        unobserve = vi.fn();
        disconnect = disconnect;
      },
    );
  });

  afterEach(() => vi.unstubAllGlobals());

  it('initialises the chart on the canvas element after render', async () => {
    const { chart, init } = fakes();
    const fixture = await setup(() => Promise.resolve(init));
    const canvas = (fixture.nativeElement as HTMLElement).querySelector('.canvas');

    expect(init).toHaveBeenCalledWith(canvas, null, { renderer: 'canvas' });
    expect(chart.setOption).toHaveBeenCalledWith({ series: [] }, { notMerge: true });
    expect(observe).toHaveBeenCalledWith(canvas);
  });

  it('exposes an image role with a label', async () => {
    const { init } = fakes();
    const host = (await setup(() => Promise.resolve(init))).nativeElement as HTMLElement;

    expect(host.getAttribute('role')).toBe('img');
    expect(host.getAttribute('aria-label')).toBe('Динамика заявок');
    expect(host.querySelector('.canvas')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('replaces the option when the input changes', async () => {
    const { chart, init } = fakes();
    const fixture = await setup(() => Promise.resolve(init));
    const next = { series: [{ type: 'bar' }] };

    fixture.componentRef.setInput('option', next);
    await fixture.whenStable();

    expect(chart.setOption).toHaveBeenLastCalledWith(next, { notMerge: true });
  });

  it('disposes the chart and the observer on destroy', async () => {
    const { chart, init } = fakes();
    const fixture = await setup(() => Promise.resolve(init));

    fixture.destroy();

    expect(disconnect).toHaveBeenCalled();
    expect(chart.dispose).toHaveBeenCalled();
  });

  it('does not initialise when destroyed before the loader resolves', async () => {
    const { init } = fakes();
    let resolve: (value: EchartsInit) => void = () => undefined;
    const pending = new Promise<EchartsInit>((r) => (resolve = r));
    const fixture = await setup(() => pending);

    fixture.destroy();
    resolve(init);
    await tick();

    expect(init).not.toHaveBeenCalled();
  });

  it('shows a message when the loader fails', async () => {
    const fixture = await setup(() => Promise.reject(new Error('chunk')));
    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('График не загрузился');
  });
});
