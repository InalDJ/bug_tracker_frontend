import { Injectable } from '@angular/core';

interface StoredUpload {
  ticketId: number;
  commentId: number | null;
  fileNames: string[];
}

export interface PendingUpload {
  commentId: number | null;
  /** null после перезагрузки страницы: сами файлы живут только в памяти. */
  files: File[] | null;
  fileNames: string[];
}

const STORAGE_KEY = 'hd.pendingUploads';

const keyOf = (ticketId: number, commentId: number | null) => `${ticketId}:${commentId ?? ''}`;

@Injectable({ providedIn: 'root' })
export class PendingUploadsService {
  private readonly memory = new Map<string, File[]>();

  set(ticketId: number, files: readonly File[], commentId: number | null = null): void {
    this.memory.set(keyOf(ticketId, commentId), [...files]);
    this.write([
      ...this.without(ticketId, commentId),
      { ticketId, commentId, fileNames: files.map((file) => file.name) },
    ]);
  }

  forTicket(ticketId: number): PendingUpload[] {
    return this.read()
      .filter((entry) => entry.ticketId === ticketId)
      .map(({ commentId, fileNames }) => ({
        commentId,
        files: this.memory.get(keyOf(ticketId, commentId)) ?? null,
        fileNames,
      }));
  }

  clear(ticketId: number, commentId: number | null = null): void {
    this.memory.delete(keyOf(ticketId, commentId));
    this.write(this.without(ticketId, commentId));
  }

  private without(ticketId: number, commentId: number | null): StoredUpload[] {
    return this.read().filter((entry) => entry.ticketId !== ticketId || entry.commentId !== commentId);
  }

  private read(): StoredUpload[] {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '[]') as StoredUpload[];
  }

  private write(entries: StoredUpload[]): void {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  }
}
