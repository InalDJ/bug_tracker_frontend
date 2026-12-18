import { BreakpointObserver } from '@angular/cdk/layout';
import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSidenav, MatSidenavModule } from '@angular/material/sidenav';
import { MAT_TOOLTIP_DEFAULT_OPTIONS, MatTooltipModule } from '@angular/material/tooltip';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';

import { NOTIFICATION_ROLES, TICKET_ROLES } from '@core/auth/access';
import { AuthService } from '@core/auth/auth.service';
import { clearTicketDrafts } from '@core/drafts/ticket-draft-storage';
import { ThemeMode, ThemeService } from '@core/theme/theme.service';
import { MOCK_ENABLED } from '@env/mock-backend';
import { DemoResetService } from '@shared/demo/demo-reset.service';
import { ROLE_LABEL } from '@shared/format/labels';
import { COMPACT_QUERY, MOBILE_QUERY } from '@shared/ui/breakpoints';
import { InlineAlert } from '@shared/ui/inline-alert/inline-alert';
import { NotificationBell } from '@shared/ui/notification-bell/notification-bell';
import { UserAvatar } from '@shared/ui/user-avatar/user-avatar';

import { activeNavPath, navItemsFor } from './nav-items';
import { readShortcutsEnabled, shortcutFor, writeShortcutsEnabled } from './shortcuts';

const THEME_OPTIONS: { mode: ThemeMode; label: string; icon: string }[] = [
  { mode: 'system', label: 'Системная', icon: 'contrast' },
  { mode: 'light', label: 'Светлая', icon: 'light_mode' },
  { mode: 'dark', label: 'Темная', icon: 'dark_mode' },
];

@Component({
  selector: 'hd-app-shell',
  imports: [
    InlineAlert,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatSidenavModule,
    MatTooltipModule,
    NotificationBell,
    RouterLink,
    RouterOutlet,
    UserAvatar,
  ],
  // Здесь, а не в app.config: иначе mat-tooltip попадает в начальный бандл.
  providers: [
    {
      provide: MAT_TOOLTIP_DEFAULT_OPTIONS,
      useValue: { showDelay: 300, hideDelay: 0, touchendHideDelay: 1500 },
    },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app-shell.html',
  styleUrl: './app-shell.scss',
  host: {
    '(window:online)': 'online.set(true)',
    '(window:offline)': 'online.set(false)',
    '(document:keydown)': 'onKeydown($event)',
  },
})
export class AppShell {
  protected readonly theme = inject(ThemeService);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly drawer = viewChild(MatSidenav);
  private readonly router = inject(Router);
  private readonly demoReset = inject(DemoResetService);
  private readonly auth = inject(AuthService);
  private readonly injector = inject(Injector);
  private destroyed = false;

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  protected readonly activePath = computed(() => activeNavPath(this.url()));

  private readonly layout = toSignal(
    this.breakpoints.observe([MOBILE_QUERY, COMPACT_QUERY]).pipe(
      map((state) => ({
        mobile: state.breakpoints[MOBILE_QUERY] ?? false,
        compact: state.breakpoints[COMPACT_QUERY] ?? false,
      })),
    ),
    { requireSync: true },
  );

  protected readonly mobile = computed(() => this.layout().mobile);
  protected readonly rail = computed(() => !this.layout().mobile && this.layout().compact);
  protected readonly online = signal(navigator.onLine);
  protected readonly themeOptions = THEME_OPTIONS;
  protected readonly themeIcon = computed(
    () => THEME_OPTIONS.find((option) => option.mode === this.theme.mode())?.icon ?? 'contrast',
  );
  protected readonly user = this.auth.currentUser;
  protected readonly navItems = computed(() => navItemsFor(this.user()?.role));
  protected readonly roleLabel = computed(() => {
    const user = this.user();
    return user ? ROLE_LABEL[user.role] : '';
  });
  protected readonly showBell = computed(() => {
    const user = this.user();
    return !!user && NOTIFICATION_ROLES.includes(user.role);
  });
  protected readonly mockEnabled = MOCK_ENABLED;
  protected readonly canUseTickets = computed(() => {
    const user = this.user();
    return !!user && TICKET_ROLES.includes(user.role);
  });
  protected readonly shortcuts = linkedSignal(() => {
    const user = this.user();
    return !!user && TICKET_ROLES.includes(user.role) && readShortcutsEnabled(user.id);
  });

  constructor() {
    // Портал заявителя - свободная плотность; класс на <html>, чтобы он действовал и на оверлеи.
    const root = inject(DOCUMENT).documentElement;
    effect(() => root.classList.toggle('hd-comfortable', this.user()?.role === 'REQUESTER'));
    inject(DestroyRef).onDestroy(() => {
      root.classList.remove('hd-comfortable');
      this.destroyed = true;
    });

    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        if (this.mobile()) {
          void this.drawer()?.close();
        }
      });
  }

  protected skipToContent(event: Event, main: HTMLElement): void {
    event.preventDefault();
    main.focus();
  }

  protected resetDemo(): void {
    this.demoReset.reset();
  }

  protected logout(): void {
    // Явный выход стирает черновики: компьютер может быть общим.
    clearTicketDrafts();
    this.auth.logout();
  }

  protected toggleShortcuts(): void {
    const user = this.user();
    if (!user) {
      return;
    }
    const on = !this.shortcuts();
    this.shortcuts.set(on);
    writeShortcutsEnabled(user.id, on);
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (!this.shortcuts()) {
      return;
    }
    const action = shortcutFor(event);
    if (!action) {
      return;
    }
    const path = this.url().split(/[?#]/)[0];
    if (action === 'create') {
      if (path !== '/tickets/new') {
        event.preventDefault();
        void this.router.navigateByUrl('/tickets/new');
      }
      return;
    }
    // Иначе «/» попадет в поле, получившее фокус.
    event.preventDefault();
    if (path === '/tickets') {
      this.focusSearch();
      return;
    }
    void this.router.navigateByUrl('/tickets').then((ok) => {
      if (ok && !this.destroyed) {
        afterNextRender(() => this.focusSearch(), { injector: this.injector });
      }
    });
  }

  private focusSearch(): void {
    const input = document.querySelector<HTMLInputElement>('#main [role="search"] input[type="search"]');
    input?.focus();
    input?.select();
  }
}
