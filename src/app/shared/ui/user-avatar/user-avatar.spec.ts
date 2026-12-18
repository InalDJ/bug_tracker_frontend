import { TestBed } from '@angular/core/testing';

import { UserAvatar } from './user-avatar';

describe('UserAvatar', () => {
  it('keeps the name for screen readers when it is not shown', async () => {
    const fixture = TestBed.createComponent(UserAvatar);
    fixture.componentRef.setInput('user', { id: 3, fullName: 'Дмитрий Волков', role: 'EXECUTOR' });
    fixture.componentRef.setInput('showName', false);
    await fixture.whenStable();

    const hidden = (fixture.nativeElement as HTMLElement).querySelector('.hd-visually-hidden');
    expect(hidden?.textContent).toBe('Дмитрий Волков');
  });
});
