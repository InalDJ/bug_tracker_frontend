import { ChangeDetectionStrategy, Component, input, model, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { ACCEPT_ATTR, validateFiles } from '@shared/files/file-rules';
import { formatBytes } from '@shared/format/bytes';

@Component({
  selector: 'hd-file-dropzone',
  imports: [MatButtonModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './file-dropzone.html',
  styleUrl: './file-dropzone.scss',
})
export class FileDropzone {
  readonly files = model<File[]>([]);
  readonly compact = input(false);
  readonly disabled = input(false);

  protected readonly accept = ACCEPT_ATTR;
  protected readonly formatBytes = formatBytes;
  protected readonly errors = signal<string[]>([]);

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.add(Array.from(event.dataTransfer?.files ?? []));
  }

  protected onChange(event: Event): void {
    const field = event.target as HTMLInputElement;
    this.add(Array.from(field.files ?? []));
    // Иначе повторный выбор того же файла не вызовет `change`.
    field.value = '';
  }

  protected remove(file: File): void {
    this.files.update((files) => files.filter((other) => other !== file));
    this.errors.set([]);
  }

  private add(incoming: File[]): void {
    if (this.disabled()) {
      return;
    }
    const { accepted, errors } = validateFiles(this.files(), incoming);
    this.errors.set(errors);
    if (accepted.length > 0) {
      this.files.update((files) => [...files, ...accepted]);
    }
  }
}
