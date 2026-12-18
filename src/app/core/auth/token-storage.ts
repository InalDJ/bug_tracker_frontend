export const TOKEN_KEY = 'hd.accessToken';
export const EXPIRES_KEY = 'hd.expiresAt';

export interface StoredSession {
  token: string;
  expiresAt: string;
}

export function readStoredSession(): StoredSession | null {
  try {
    const token = localStorage.getItem(TOKEN_KEY);
    const expiresAt = localStorage.getItem(EXPIRES_KEY);
    return token && expiresAt ? { token, expiresAt } : null;
  } catch {
    return null;
  }
}

export function writeStoredSession(token: string, expiresAt: string): void {
  try {
    // Срок пишется первым: другие вкладки реагируют на ключ токена и должны видеть новый срок.
    localStorage.setItem(EXPIRES_KEY, expiresAt);
    localStorage.setItem(TOKEN_KEY, token);
  } catch {
    // Хранилище заблокировано: сессия живет только в памяти.
  }
}

export function clearStoredSession(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(EXPIRES_KEY);
  } catch {
    // Хранилище заблокировано: сессия живет только в памяти.
  }
}
