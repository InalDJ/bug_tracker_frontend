import { DOCUMENT, DestroyRef, Injectable, inject, signal } from '@angular/core';

export interface Palette {
  text: string;
  textMuted: string;
  border: string;
  borderStrong: string;
  surface: string;
  primary: string;
  info: string;
  warning: string;
  success: string;
  danger: string;
  fontFamily: string;
  reducedMotion: boolean;
}

/** Цвета графиков из CSS-токенов; перечитываются при смене темы. Предоставляется страницей. */
@Injectable()
export class ChartPalette {
  private readonly root = inject(DOCUMENT).documentElement;
  readonly palette = signal<Palette>(this.read());

  constructor() {
    const refresh = () => this.palette.set(this.read());
    const observer = new MutationObserver(refresh);
    observer.observe(this.root, { attributes: true, attributeFilter: ['data-theme'] });
    const scheme = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
    scheme?.addEventListener('change', refresh);
    inject(DestroyRef).onDestroy(() => {
      observer.disconnect();
      scheme?.removeEventListener('change', refresh);
    });
  }

  private read(): Palette {
    const style = window.getComputedStyle(this.root);
    const token = (name: string, fallback = '#808080') => style.getPropertyValue(name).trim() || fallback;
    return {
      text: token('--color-text'),
      textMuted: token('--color-text-muted'),
      border: token('--color-border'),
      borderStrong: token('--color-border-strong'),
      surface: token('--color-surface'),
      primary: token('--color-primary'),
      info: token('--color-info'),
      warning: token('--color-warning'),
      success: token('--color-success'),
      danger: token('--color-danger'),
      fontFamily: token('--font-sans', 'sans-serif'),
      reducedMotion:
        typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
    };
  }
}
