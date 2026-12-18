import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MatTabsModule } from '@angular/material/tabs';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { PageHeader } from '@shared/ui/page-header/page-header';

export const ADMIN_TABS: readonly { path: string; label: string }[] = [
  { path: 'users', label: 'Пользователи' },
  { path: 'categories', label: 'Категории' },
  { path: 'groups', label: 'Группы' },
  { path: 'sla', label: 'SLA и приоритеты' },
  { path: 'calendar', label: 'Календарь' },
  { path: 'templates', label: 'Шаблоны' },
  { path: 'journal', label: 'Журнал' },
];

@Component({
  selector: 'hd-admin-shell',
  imports: [MatTabsModule, PageHeader, RouterLink, RouterLinkActive, RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <hd-page-header title="Администрирование" />
    <nav mat-tab-nav-bar [tabPanel]="panel" aria-label="Разделы администрирования">
      @for (tab of tabs; track tab.path) {
        <a
          mat-tab-link
          [routerLink]="tab.path"
          routerLinkActive
          #rla="routerLinkActive"
          [active]="rla.isActive"
          >{{ tab.label }}</a
        >
      }
    </nav>
    <mat-tab-nav-panel #panel><router-outlet /></mat-tab-nav-panel>
  `,
  styles: `
    :host {
      display: block;
    }

    mat-tab-nav-panel {
      display: block;
      padding-block-start: var(--space-4);
    }
  `,
})
export class AdminShell {
  protected readonly tabs = ADMIN_TABS;
}
