import { bootstrapApplication } from '@angular/platform-browser';
import { installMasonV2Web } from '@nativescript/core/mason-v2/web';
import { WebAppComponent } from './app/web-app.component';
import { webAppConfig } from './app/web-app.config';

installMasonV2Web(document, { normalizeTapEvents: false });

bootstrapApplication(WebAppComponent, webAppConfig).catch((err) => {
  console.error('[Dyad:Web] Bootstrap failed:', err);
});
