import { ApplicationConfig, provideZonelessChangeDetection } from '@angular/core';
import { RouteReuseStrategy } from '@angular/router';
import { provideNativeScriptRouter } from '@nativescript/angular';
import { provideDesktopAdapters } from '../providers/desktop-adapters.providers';
import { routes } from './app.routes';
import { DyadRouteReuseStrategy } from './dyad-route-reuse.strategy';

export const appConfig: ApplicationConfig = {
  providers: [
    provideNativeScriptRouter(routes),
    { provide: RouteReuseStrategy, useClass: DyadRouteReuseStrategy },
    provideZonelessChangeDetection(),
    provideDesktopAdapters(),
  ],
};
