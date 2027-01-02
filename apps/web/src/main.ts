import { bootstrapApplication } from '@angular/platform-browser';
import { installMasonWeb } from '@nativescript/core/mason/web';
import { WebAppComponent } from './app/web-app.component';
import { webAppConfig } from './app/web-app.config';

installMasonWeb(document, { normalizeTapEvents: false });

bootstrapApplication(WebAppComponent, webAppConfig).catch((err) => {
  console.error('[Dyad:Web] Bootstrap failed:', err);
});
