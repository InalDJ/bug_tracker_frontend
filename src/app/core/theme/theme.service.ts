import { DOCUMENT, Injectable, computed, inject, signal } from '@angular/core';

export type ThemeMode = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'hd.theme';

function readMode(): ThemeMode {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === 'light' || stored === 'dark' ? stored : 'system';
  } catch {
    return 'system';
  }
}

function storeMode(mode: ThemeMode): void {
  try {
    if (mode === 'system') {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, mode);
    }
  } catch {
    // Хранилище заблокировано: выбор действует до перезагрузки.
  }
}

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly root = inject(DOCUMENT).documentElement;
  private readonly darkQuery = matchMedia('(prefers-color-scheme: dark)');
  private readonly modeState = signal<ThemeMode>(readMode());
  private readonly systemDarkState = signal(this.darkQuery.matches);

  readonly mode = this.modeState.asReadonly();
  readonly systemDark = this.systemDarkState.asReadonly();
  readonly isDark = computed(() => (this.mode() === 'system' ? this.systemDark() : this.mode() === 'dark'));

  constructor() {
    this.darkQuery.addEventListener('change', (event) => this.systemDarkState.set(event.matches));
  }

  setMode(mode: ThemeMode): void {
    storeMode(mode);
    if (mode === 'system') {
      this.root.removeAttribute('data-theme');
    } else {
      this.root.setAttribute('data-theme', mode);
    }
    this.modeState.set(mode);
  }
}
