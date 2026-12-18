import { EnvironmentProviders, inject, provideAppInitializer } from '@angular/core';
import { MatIconRegistry } from '@angular/material/icon';
import { DomSanitizer } from '@angular/platform-browser';

export function provideIcons(): EnvironmentProviders {
  return provideAppInitializer(() => {
    inject(MatIconRegistry).addSvgIconSet(
      inject(DomSanitizer).bypassSecurityTrustResourceUrl('icons/sprite.svg'),
    );
  });
}
