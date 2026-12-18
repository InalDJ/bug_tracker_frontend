import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';

import { TemporaryPasswordDialog } from './temporary-password-dialog';

describe('TemporaryPasswordDialog', () => {
  it('shows the password once with a copy button', async () => {
    const ref = TestBed.inject(MatDialog).open(TemporaryPasswordDialog, {
      data: { username: 'user', password: 'Tmp123456789' },
    });
    TestBed.tick();
    await firstValueFrom(ref.afterOpened());

    expect(document.querySelector('[data-testid="temporary-password"]')?.textContent?.trim()).toBe(
      'Tmp123456789',
    );
    expect(document.querySelector('button[aria-label="Копировать пароль"]')).not.toBeNull();

    const closed = firstValueFrom(ref.afterClosed());
    const done = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Готово',
    );
    done?.click();
    await closed;

    await vi.waitFor(() => {
      TestBed.tick();
      expect(document.body.textContent).not.toContain('Tmp123456789');
    });
  });
});
