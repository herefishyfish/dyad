import { ApplicationConfig, provideZonelessChangeDetection } from '@angular/core';
import { EVENT_MANAGER_PLUGINS } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { WebTapEventPlugin } from '../bridge/web-tap-event.plugin';
import { provideWebAdapters } from '../providers/web-adapters.providers';
import { webRoutes } from './web-app.routes';

export const webAppConfig: ApplicationConfig = {
  providers: [
    provideRouter(webRoutes),
    provideZonelessChangeDetection(),
    provideWebAdapters(),
    {
      provide: EVENT_MANAGER_PLUGINS,
      useClass: WebTapEventPlugin,
      multi: true,
    },
  ],
};
