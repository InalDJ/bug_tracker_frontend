// Импортировать только из ленивого кода: иначе модуль попадет в начальный бандл.
import type { TicketPriority } from '@core/api/models';
import { PRIORITY_META } from '@shared/format/labels';

export interface TicketDraft {
  title: string;
  description: string;
  categoryId: number | null;
  priority: TicketPriority | null;
  savedAt: string;
}

const DRAFT_PREFIX = 'hd.ticketDraft.';
const DRAFT_TTL_MS = 7 * 24 * 3600_000;

function draftKey(userId: number): string {
  return `${DRAFT_PREFIX}${userId}`;
}

function parseDraft(raw: string, now: number): TicketDraft | null {
  const value = JSON.parse(raw) as Partial<Record<keyof TicketDraft | 'v', unknown>> | null;
  if (value?.v !== 1) {
    return null;
  }
  const { title, description, categoryId, priority, savedAt } = value;
  // Длина не проверяется: слишком длинный текст восстанавливается, ошибку покажет форма.
  if (typeof title !== 'string' || typeof description !== 'string') {
    return null;
  }
  if (
    categoryId !== null &&
    !(typeof categoryId === 'number' && Number.isInteger(categoryId) && categoryId > 0)
  ) {
    return null;
  }
  if (priority !== null && !(typeof priority === 'string' && Object.keys(PRIORITY_META).includes(priority))) {
    return null;
  }
  // Неразбираемая дата дает NaN и тоже не проходит сравнение.
  if (typeof savedAt !== 'string' || !(now - Date.parse(savedAt) <= DRAFT_TTL_MS)) {
    return null;
  }
  return { title, description, categoryId, priority: priority as TicketPriority | null, savedAt };
}

export function readTicketDraft(userId: number, now = Date.now()): TicketDraft | null {
  try {
    const raw = localStorage.getItem(draftKey(userId));
    if (raw === null) {
      return null;
    }
    const draft = parseDraft(raw, now);
    if (draft) {
      return draft;
    }
  } catch {
    // Битое значение удаляется ниже.
  }
  removeTicketDraft(userId);
  return null;
}

export function writeTicketDraft(userId: number, draft: TicketDraft): boolean {
  try {
    localStorage.setItem(draftKey(userId), JSON.stringify({ v: 1, ...draft }));
    return true;
  } catch {
    return false;
  }
}

export function removeTicketDraft(userId: number): void {
  try {
    localStorage.removeItem(draftKey(userId));
  } catch {
    // Хранилище недоступно: удалять нечего.
  }
}

export function clearTicketDrafts(): void {
  try {
    const keys: string[] = [];
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (key?.startsWith(DRAFT_PREFIX)) {
        keys.push(key);
      }
    }
    keys.forEach((key) => localStorage.removeItem(key));
  } catch {
    // Хранилище недоступно: удалять нечего.
  }
}
