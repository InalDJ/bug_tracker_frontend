import { TestBed } from '@angular/core/testing';

import { FileDropzone } from './file-dropzone';

describe('FileDropzone', () => {
  async function setup(compact = false) {
    const fixture = TestBed.createComponent(FileDropzone);
    fixture.componentRef.setInput('compact', compact);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const field = host.querySelector<HTMLInputElement>('input[type="file"]')!;

    async function pick(...files: File[]): Promise<void> {
      Object.defineProperty(field, 'files', { value: files, configurable: true });
      field.dispatchEvent(new Event('change'));
      await fixture.whenStable();
    }

    return { fixture, host, field, pick };
  }

  it('adds picked files, lists them and removes one', async () => {
    const { fixture, host, pick } = await setup();

    await pick(new File(['abc'], 'a.txt'));

    expect(fixture.componentInstance.files().map((f) => f.name)).toEqual(['a.txt']);
    expect(host.querySelector('li')?.textContent).toContain('3 Б');

    host.querySelector<HTMLButtonElement>('button[aria-label="Убрать a.txt"]')!.click();
    await fixture.whenStable();

    expect(fixture.componentInstance.files()).toEqual([]);
    expect(host.querySelector('li')).toBeNull();
  });

  it('announces validation errors politely', async () => {
    const { fixture, host, pick } = await setup();

    await pick(new File(['x'], 'run.exe'));

    expect(fixture.componentInstance.files()).toEqual([]);
    expect(host.querySelector('[aria-live="polite"]')?.textContent).toContain(
      'run.exe: Тип файла не поддерживается',
    );
  });

  it('accepts dropped files', async () => {
    const { fixture, host } = await setup();
    const drop = new Event('drop', { cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', { value: { files: [new File(['x'], 'b.log')] } });

    host.querySelector('.drop')!.dispatchEvent(drop);
    await fixture.whenStable();

    expect(drop.defaultPrevented).toBe(true);
    expect(fixture.componentInstance.files().map((f) => f.name)).toEqual(['b.log']);
  });

  it('has no drop area in compact mode and opens the file picker', async () => {
    const { host, field } = await setup(true);
    const click = vi.spyOn(field, 'click').mockImplementation(() => undefined);
    const button = host.querySelector('button')!;

    button.click();

    expect(host.querySelector('.drop')).toBeNull();
    expect(button.textContent?.trim()).toBe('Файл');
    expect(click).toHaveBeenCalled();
  });
});
