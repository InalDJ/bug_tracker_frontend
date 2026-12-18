import { Injectable, Injector, inject } from '@angular/core';
import type { MatSnackBar, MatSnackBarRef, TextOnlySnackBar } from '@angular/material/snack-bar';

export interface NotifyOptions {
  action?: string;
}

type NotifyRef = MatSnackBarRef<TextOnlySnackBar> | null;

const REPEAT_WINDOW_MS = 10_000;

@Injectable({ providedIn: 'root' })
export class NotifyService {
  private readonly injector = inject(Injector);
  private readonly shownAt = new Map<string, number>();
  private snackBar: Promise<MatSnackBar> | undefined;

  constructor() {
    // Чанк тоста запрашивается сразу: уведомление об обрыве связи должно показаться и без сети.
    this.load().catch(() => undefined);
  }

  success(message: string, opts?: NotifyOptions): Promise<NotifyRef> {
    return this.show(message, 'polite', opts);
  }

  info(message: string, opts?: NotifyOptions): Promise<NotifyRef> {
    return this.show(message, 'polite', opts);
  }

  error(message: string, opts?: NotifyOptions): Promise<NotifyRef> {
    return this.show(message, 'assertive', opts);
  }

  private show(
    message: string,
    politeness: 'polite' | 'assertive',
    opts?: NotifyOptions,
  ): Promise<NotifyRef> {
    const now = Date.now();
    const previous = this.shownAt.get(message);
    if (previous !== undefined && now - previous < REPEAT_WINDOW_MS) {
      return Promise.resolve(null);
    }
    this.shownAt.set(message, now);
    // Обработчики одного промиса выполняются в порядке регистрации, поэтому порядок тостов сохраняется.
    return this.load().then(
      (snackBar) =>
        snackBar.open(message, opts?.action, {
          duration: 5000,
          politeness,
          horizontalPosition: 'center',
          verticalPosition: 'bottom',
        }),
      () => {
        this.shownAt.delete(message);
        return null;
      },
    );
  }

  private load(): Promise<MatSnackBar> {
    this.snackBar ??= import('./snack-bar.lazy')
      .then((lazy) => this.injector.get(lazy.MatSnackBar))
      .catch((error: unknown) => {
        this.snackBar = undefined;
        throw error;
      });
    return this.snackBar;
  }
}
