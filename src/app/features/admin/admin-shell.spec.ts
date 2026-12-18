import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { AdminShell } from './admin-shell';

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class Dummy {}

describe('AdminShell', () => {
  async function open(): Promise<HTMLAnchorElement[]> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'admin', component: AdminShell, children: [{ path: 'groups', component: Dummy }] },
        ]),
      ],
    });
    const harness = await RouterTestingHarness.create('/admin/groups');
    harness.detectChanges();
    await harness.fixture.whenStable();
    harness.detectChanges();
    const root = harness.routeNativeElement as HTMLElement;
    return Array.from(root.querySelectorAll<HTMLAnchorElement>('nav a'));
  }

  it('renders the seven tabs in order', async () => {
    const links = await open();
    expect(links.map((link) => link.textContent?.trim())).toEqual([
      'Пользователи',
      'Категории',
      'Группы',
      'SLA и приоритеты',
      'Календарь',
      'Шаблоны',
      'Журнал',
    ]);
    expect(links[0]?.getAttribute('href')).toBe('/admin/users');
  });

  it('marks the current tab as active', async () => {
    const links = await open();
    const active = links.filter((link) => link.getAttribute('aria-selected') === 'true');
    expect(active.map((link) => link.textContent?.trim())).toEqual(['Группы']);
  });
});
