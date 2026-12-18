import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  ANIMATION_MODULE_TYPE,
  ApplicationConfig,
  LOCALE_ID,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  TitleStrategy,
  provideRouter,
  withComponentInputBinding,
  withInMemoryScrolling,
} from '@angular/router';
import { MOCK_INTERCEPTORS } from '@env/mock-backend';

import { routes } from './app.routes';
import { AuthService } from './core/auth/auth.service';
import { errorInterceptor } from './core/http/error.interceptor';
import { jwtInterceptor } from './core/http/jwt.interceptor';
import { provideIcons } from './core/icons/provide-icons';
import { HdTitleStrategy } from './core/title/hd-title.strategy';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled' }),
    ),
    provideHttpClient(withInterceptors([jwtInterceptor, errorInterceptor, ...MOCK_INTERCEPTORS])),
    provideAppInitializer(() => inject(AuthService).init()),
    { provide: LOCALE_ID, useValue: 'ru' },
    { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { dateFormat: 'dd.MM.yyyy HH:mm' } },
    // Для Material равносильно MATERIAL_ANIMATIONS.animationsDisabled, но без barrel @angular/material/core.
    {
      provide: ANIMATION_MODULE_TYPE,
      useValue: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'NoopAnimations' : null,
    },
    provideIcons(),
    { provide: TitleStrategy, useClass: HdTitleStrategy },
  ],
};
