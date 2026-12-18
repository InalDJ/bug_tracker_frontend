import { TestBed } from '@angular/core/testing';
import type { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { type Observable, firstValueFrom, of } from 'rxjs';

import { ConfirmService } from '@shared/ui/confirm-dialog/confirm.service';

import { unsavedChangesGuard } from './unsaved-changes.guard';

describe('unsavedChangesGuard', () => {
  const confirm = vi.fn();

  beforeEach(() => {
    confirm.mockReset();
    TestBed.configureTestingModule({
      providers: [{ provide: ConfirmService, useValue: { confirm } }],
    });
  });

  const run = (dirty: boolean) =>
    TestBed.runInInjectionContext(() =>
      unsavedChangesGuard(
        { hasUnsavedChanges: () => dirty },
        {} as ActivatedRouteSnapshot,
        {} as RouterStateSnapshot,
        {} as RouterStateSnapshot,
      ),
    );

  it('lets the user leave without changes', () => {
    expect(run(false)).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });

  it.each([true, false])('returns the dialog answer (%s) when there are changes', async (answer) => {
    confirm.mockReturnValue(of(answer));
    await expect(firstValueFrom(run(true) as Observable<boolean>)).resolves.toBe(answer);
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ tone: 'danger' }));
  });
});
