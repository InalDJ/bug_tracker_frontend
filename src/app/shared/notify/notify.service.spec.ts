import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NotifyService } from './notify.service';

describe('NotifyService', () => {
  const open = vi.fn();
  let notify: NotifyService;

  beforeEach(() => {
    open.mockReset();
    open.mockImplementation((message: string) => ({ message }));
    TestBed.configureTestingModule({ providers: [{ provide: MatSnackBar, useValue: { open } }] });
    notify = TestBed.inject(NotifyService);
  });

  afterEach(() => vi.restoreAllMocks());

  it('opens the snack bar with politeness and action, returning its ref', async () => {
    const ref = await notify.error('Ошибка', { action: 'Повторить' });

    expect(ref).toEqual({ message: 'Ошибка' });
    expect(open).toHaveBeenCalledWith('Ошибка', 'Повторить', {
      duration: 5000,
      politeness: 'assertive',
      horizontalPosition: 'center',
      verticalPosition: 'bottom',
    });
  });

  it('keeps the call order while the snack bar is loading', async () => {
    await Promise.all([notify.success('Первое'), notify.info('Второе'), notify.error('Третье')]);

    expect(open.mock.calls.map((call) => call[0])).toEqual(['Первое', 'Второе', 'Третье']);
  });

  it('drops a repeated message within 10 seconds', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000);
    const [, repeated] = await Promise.all([notify.info('Повтор'), notify.info('Повтор')]);

    expect(repeated).toBeNull();
    expect(open).toHaveBeenCalledTimes(1);

    now.mockReturnValue(11_000);
    await notify.info('Повтор');

    expect(open).toHaveBeenCalledTimes(2);
  });
});
