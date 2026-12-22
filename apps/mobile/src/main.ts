import {
  bootstrapApplication,
  provideNativeScriptRouter,
  runNativeScriptAngularApp,
} from '@nativescript/angular';
import { provideZonelessChangeDetection } from '@angular/core';
import { installMasonKit } from '@triniwiz/nativescript-masonkit/angular';

import { provideMobileAdapters } from './adapters';
import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';

installMasonKit({
  componentHosts: {
    passthrough: [
      'dyad-mobile-home',
      'dp-mobile-shell',
      'dp-mobile-library',
      'dp-mobile-search',
      'dp-mobile-playlists',
      'dp-mobile-settings',
      'dp-mobile-now-playing-sheet',
      'dp-mobile-equalizer-sheet',
      'dp-drawer',
      'dp-modal-host',
      'dp-notification-bar',
    ],
  },
});

runNativeScriptAngularApp({
  appModuleBootstrap: () =>
    bootstrapApplication(AppComponent, {
      providers: [
        provideNativeScriptRouter(routes),
        provideZonelessChangeDetection(),
        provideMobileAdapters(),
      ],
    }),
});
