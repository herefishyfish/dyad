import { bootstrapApplication } from '@angular/platform-browser';
import { WebAppComponent } from './app/web-app.component';
import { webAppConfig } from './app/web-app.config';

bootstrapApplication(WebAppComponent, webAppConfig).catch((err) => {
  console.error('[Dyad:Web] Bootstrap failed:', err);
});
