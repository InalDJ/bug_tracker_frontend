import { TestBed } from '@angular/core/testing';

import { ThemeService } from './theme.service';

function stubSystemTheme(dark: boolean): (next: boolean) => void {
  let listener: ((event: { matches: boolean }) => void) | undefined;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: dark,
    media: query,
    addEventListener: (type: string, callback: (event: { matches: boolean }) => void) => {
      listener = callback;
    },
    removeEventListener: () => undefined,
  }));
  return (next) => listener?.({ matches: next });
}

describe('ThemeService', () => {
  const root = document.documentElement;

  // The spec isolates itself: the runner shares one environment between files (isolate: false).
  beforeEach(() => localStorage.clear());

  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
    vi.unstubAllGlobals();
    root.removeAttribute('data-theme');
  });

  it('writes and removes hd.theme and data-theme', () => {
    const theme = TestBed.inject(ThemeService);

    theme.setMode('dark');
    expect(localStorage.getItem('hd.theme')).toBe('dark');
    expect(root.getAttribute('data-theme')).toBe('dark');
    expect(theme.isDark()).toBe(true);

    theme.setMode('light');
    expect(localStorage.getItem('hd.theme')).toBe('light');
    expect(root.getAttribute('data-theme')).toBe('light');
    expect(theme.isDark()).toBe(false);

    theme.setMode('system');
    expect(localStorage.getItem('hd.theme')).toBeNull();
    expect(root.hasAttribute('data-theme')).toBe(false);
  });

  it('reads the stored mode', () => {
    localStorage.setItem('hd.theme', 'dark');
    expect(TestBed.inject(ThemeService).mode()).toBe('dark');
  });

  it('works when storage is blocked', () => {
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError');
    };
    vi.stubGlobal('localStorage', {
      getItem: blocked,
      setItem: blocked,
      removeItem: blocked,
      clear: () => undefined,
    });
    const theme = TestBed.inject(ThemeService);

    expect(theme.mode()).toBe('system');
    theme.setMode('dark');
    expect(root.getAttribute('data-theme')).toBe('dark');
    theme.setMode('system');
    expect(root.hasAttribute('data-theme')).toBe(false);
  });

  it('follows the system theme in system mode', () => {
    const changeSystemTheme = stubSystemTheme(true);
    const theme = TestBed.inject(ThemeService);

    expect(theme.mode()).toBe('system');
    expect(theme.isDark()).toBe(true);

    changeSystemTheme(false);
    expect(theme.isDark()).toBe(false);
  });

  it('ignores the system theme in an explicit mode', () => {
    stubSystemTheme(true);
    const theme = TestBed.inject(ThemeService);

    theme.setMode('light');
    expect(theme.isDark()).toBe(false);
  });
});
