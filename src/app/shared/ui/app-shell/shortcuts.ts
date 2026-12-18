export type Shortcut = 'search' | 'create';

const IGNORED_INSIDE =
  'input, textarea, select, [role="combobox"], [role="listbox"], [role="menu"], [role="menubar"],' +
  ' [role="dialog"], [role="alertdialog"], [role="grid"], [role="tree"], .cdk-overlay-container';

/** Клавиши определяются по физическому положению, поэтому раскладка и CapsLock не мешают. */
export function shortcutFor(event: KeyboardEvent): Shortcut | null {
  if (event.defaultPrevented || event.repeat || event.isComposing) {
    return null;
  }
  // AltGr = Ctrl+Alt тоже отсекается.
  if (event.ctrlKey || event.metaKey || event.altKey) {
    return null;
  }
  const target = event.target;
  if (target instanceof Element) {
    if (target.closest(IGNORED_INSIDE)) {
      return null;
    }
    if (target instanceof HTMLElement && target.isContentEditable) {
      return null;
    }
    // Открытый модальный оверлей (диалог, меню, select, datepicker).
    if (target.ownerDocument.querySelector('.cdk-overlay-backdrop-showing')) {
      return null;
    }
  }
  // event.key нужен для раскладок, где «/» стоит на другой клавише.
  if ((event.code === 'Slash' && !event.shiftKey) || event.key === '/') {
    return 'search';
  }
  if (event.code === 'KeyC' && !event.shiftKey) {
    return 'create';
  }
  return null;
}

const offKey = (userId: number) => `hd.shortcuts.off.${userId}`;

export function readShortcutsEnabled(userId: number): boolean {
  try {
    return localStorage.getItem(offKey(userId)) !== '1';
  } catch {
    return true;
  }
}

export function writeShortcutsEnabled(userId: number, on: boolean): void {
  try {
    if (on) {
      localStorage.removeItem(offKey(userId));
    } else {
      localStorage.setItem(offKey(userId), '1');
    }
  } catch {
    // Настройка действует до перезагрузки страницы.
  }
}
