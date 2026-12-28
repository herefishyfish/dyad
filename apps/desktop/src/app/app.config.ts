import { ApplicationConfig, provideZonelessChangeDetection } from '@angular/core';
import { provideNativeScriptRouter } from '@nativescript/angular';
import { provideDesktopAdapters } from '../providers/desktop-adapters.providers';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideNativeScriptRouter(routes),
    provideZonelessChangeDetection(),
    provideDesktopAdapters(),
  ],
};
