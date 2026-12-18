import { Clipboard } from '@angular/cdk/clipboard';
import { TestBed } from '@angular/core/testing';

import { NotifyService } from '@shared/notify/notify.service';

import { CopyButton } from './copy-button';

describe('CopyButton', () => {
  const clipboard = { copy: vi.fn() };
  const notify = { success: vi.fn(), error: vi.fn() };

  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [
        { provide: Clipboard, useValue: clipboard },
        { provide: NotifyService, useValue: notify },
      ],
    });
  });

  async function click(): Promise<HTMLButtonElement> {
    const fixture = TestBed.createComponent(CopyButton);
    fixture.componentRef.setInput('value', '20260609-0001');
    fixture.componentRef.setInput('label', 'Копировать номер');
    await fixture.whenStable();
    const button = (fixture.nativeElement as HTMLElement).querySelector('button')!;
    button.click();
    return button;
  }

  it('copies the value and reports success', async () => {
    clipboard.copy.mockReturnValue(true);

    const button = await click();

    expect(button.getAttribute('aria-label')).toBe('Копировать номер');
    expect(clipboard.copy).toHaveBeenCalledWith('20260609-0001');
    expect(notify.success).toHaveBeenCalledWith('Скопировано');
  });

  it('reports a failure', async () => {
    clipboard.copy.mockReturnValue(false);

    await click();

    expect(notify.error).toHaveBeenCalledWith('Не удалось скопировать');
  });
});
