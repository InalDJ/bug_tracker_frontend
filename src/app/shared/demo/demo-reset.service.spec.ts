import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import type { MockHandle } from '@core/mock/mock-handle';
import { ConfirmService } from '@shared/ui/confirm-dialog/confirm.service';

import { DemoResetService, PAGE_RELOAD } from './demo-reset.service';

describe('DemoResetService', () => {
  const target = window as Window & { hdMock?: MockHandle };
  let original: MockHandle | undefined;
  const reset = vi.fn();
  const reload = vi.fn();

  beforeEach(() => {
    original = target.hdMock;
    target.hdMock = { reset, offline: () => undefined, setLatency: () => undefined };
    reset.mockClear();
    reload.mockClear();
  });

  afterEach(() => {
    target.hdMock = original;
  });

  function run(confirmed: boolean): void {
    TestBed.configureTestingModule({
      providers: [
        { provide: ConfirmService, useValue: { confirm: () => of(confirmed) } },
        { provide: PAGE_RELOAD, useValue: reload },
      ],
    });
    TestBed.inject(DemoResetService).reset();
  }

  it('resets the data and reloads the page after confirmation', () => {
    run(true);

    expect(reset).toHaveBeenCalledOnce();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('does nothing when cancelled', () => {
    run(false);

    expect(reset).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });
});
