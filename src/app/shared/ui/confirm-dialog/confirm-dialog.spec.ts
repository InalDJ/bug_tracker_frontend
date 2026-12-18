import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { firstValueFrom } from 'rxjs';

import { ConfirmService } from './confirm.service';

describe('ConfirmDialog', () => {
  let trigger: HTMLButtonElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }],
    });
    trigger = document.body.appendChild(document.createElement('button'));
    trigger.focus();
  });

  afterEach(() => {
    trigger.remove();
  });

  /** Результат обернут в объект: иначе `await` ждал бы закрытия диалога. */
  async function openDialog(tone: 'primary' | 'danger' = 'primary') {
    const result = firstValueFrom(
      TestBed.inject(ConfirmService).confirm({
        title: 'Отменить заявку?',
        text: 'Это действие нельзя отменить.',
        confirmLabel: 'Да, отменить',
        tone,
      }),
    );
    await TestBed.inject(ApplicationRef).whenStable();
    return { result };
  }

  function button(label: string): HTMLButtonElement {
    const found = Array.from(document.querySelectorAll<HTMLButtonElement>('hd-confirm-dialog button')).find(
      (candidate) => candidate.textContent?.trim() === label,
    );
    if (!found) {
      throw new Error(`No button "${label}"`);
    }
    return found;
  }

  it('emits true on confirm and restores focus', async () => {
    const { result } = await openDialog('danger');
    expect(document.querySelector('hd-confirm-dialog')?.textContent).toContain('Отменить заявку?');
    expect(button('Да, отменить').classList).toContain('hd-btn-danger');

    button('Да, отменить').click();

    await expect(result).resolves.toBe(true);
    await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('links the dialog text as its description', async () => {
    const { result } = await openDialog();
    const id = document.querySelector('mat-dialog-container')?.getAttribute('aria-describedby');

    expect(id).toBe('hd-confirm-text');
    expect(document.getElementById('hd-confirm-text')?.textContent).toBe('Это действие нельзя отменить.');

    button('Отмена').click();
    await result;
  });

  it('emits false on cancel and restores focus', async () => {
    const { result } = await openDialog();
    expect(button('Да, отменить').classList).not.toContain('hd-btn-danger');

    button('Отмена').click();

    await expect(result).resolves.toBe(false);
    await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('emits false on Escape', async () => {
    const { result } = await openDialog();

    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));

    await expect(result).resolves.toBe(false);
  });
});
