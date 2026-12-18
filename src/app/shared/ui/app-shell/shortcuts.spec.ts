import { readShortcutsEnabled, shortcutFor, writeShortcutsEnabled } from './shortcuts';

function press(init: KeyboardEventInit, target: Element = document.body) {
  const event = new KeyboardEvent('keydown', init);
  Object.defineProperty(event, 'target', { value: target });
  return shortcutFor(event);
}

function inside(html: string): Element {
  const host = document.createElement('div');
  host.innerHTML = html;
  return host.querySelector('[data-target]')!;
}

describe('shortcuts', () => {
  it.each<[KeyboardEventInit, string]>([
    [{ code: 'Slash', key: '/' }, 'search'],
    [{ code: 'KeyC', key: 'c' }, 'create'],
    [{ code: 'KeyC', key: 'с' }, 'create'],
    [{ code: 'Slash', key: '.' }, 'search'],
    [{ code: 'Digit7', key: '/', shiftKey: true }, 'search'],
  ])('maps %o to %s', (init, expected) => {
    expect(press(init)).toBe(expected);
  });

  it.each<[KeyboardEventInit]>([
    [{ code: 'KeyC', key: 'c', ctrlKey: true }],
    [{ code: 'KeyC', key: 'c', metaKey: true }],
    [{ code: 'KeyC', key: 'c', altKey: true }],
    [{ code: 'KeyC', key: 'C', shiftKey: true }],
    [{ code: 'KeyC', key: 'c', repeat: true }],
    [{ code: 'KeyC', key: 'c', isComposing: true }],
  ])('ignores %o', (init) => {
    expect(press(init)).toBeNull();
  });

  it.each([
    '<input data-target />',
    '<textarea data-target></textarea>',
    '<div role="combobox" data-target></div>',
    '<div role="dialog"><button data-target></button></div>',
  ])('ignores keys inside %s', (html) => {
    expect(press({ code: 'KeyC', key: 'c' }, inside(html))).toBeNull();
  });

  it('ignores keys in editable content', () => {
    const target = inside('<div contenteditable="true" data-target></div>');
    // jsdom не вычисляет isContentEditable.
    Object.defineProperty(target, 'isContentEditable', { value: true });

    expect(press({ code: 'KeyC', key: 'c' }, target)).toBeNull();
  });

  it('ignores keys while a modal overlay is open', () => {
    const backdrop = document.createElement('div');
    backdrop.className = 'cdk-overlay-backdrop-showing';
    document.body.append(backdrop);
    try {
      expect(press({ code: 'KeyC', key: 'c' })).toBeNull();
    } finally {
      backdrop.remove();
    }
  });

  it('stores the setting per user', () => {
    localStorage.removeItem('hd.shortcuts.off.1');
    localStorage.removeItem('hd.shortcuts.off.2');
    expect(readShortcutsEnabled(1)).toBe(true);

    writeShortcutsEnabled(1, false);
    expect(readShortcutsEnabled(1)).toBe(false);
    expect(readShortcutsEnabled(2)).toBe(true);

    writeShortcutsEnabled(1, true);
    expect(readShortcutsEnabled(1)).toBe(true);
  });
});
