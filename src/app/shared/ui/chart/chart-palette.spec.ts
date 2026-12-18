import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ChartPalette } from './chart-palette';

const tick = () => new Promise((resolve) => setTimeout(resolve));

describe('ChartPalette', () => {
  let tokens: Record<string, string>;

  beforeEach(() => {
    tokens = { '--color-text': ' #111111 ', '--color-primary': '#222222' };
    vi.spyOn(window, 'getComputedStyle').mockImplementation(
      () => ({ getPropertyValue: (name: string) => tokens[name] ?? '' }) as unknown as CSSStyleDeclaration,
    );
    TestBed.configureTestingModule({ providers: [ChartPalette] });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.documentElement.removeAttribute('data-theme');
  });

  it('reads tokens and falls back for missing ones', () => {
    const palette = TestBed.inject(ChartPalette).palette();

    expect(palette.text).toBe('#111111');
    expect(palette.primary).toBe('#222222');
    expect(palette.danger).toBe('#808080');
    expect(palette.fontFamily).toBe('sans-serif');
  });

  it('re-reads tokens when the theme attribute changes', async () => {
    const service = TestBed.inject(ChartPalette);
    tokens['--color-text'] = '#eeeeee';

    document.documentElement.setAttribute('data-theme', 'dark');
    await tick();

    expect(service.palette().text).toBe('#eeeeee');
  });

  it('stops observing after destroy', async () => {
    const service = TestBed.inject(ChartPalette);
    TestBed.resetTestingModule();
    tokens['--color-text'] = '#eeeeee';

    document.documentElement.setAttribute('data-theme', 'dark');
    await tick();

    expect(service.palette().text).toBe('#111111');
  });
});
