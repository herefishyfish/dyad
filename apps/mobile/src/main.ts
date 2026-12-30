import {
  bootstrapApplication,
  provideNativeScriptRouter,
  registerElement,
  runNativeScriptAngularApp,
} from '@nativescript/angular';
import { provideZonelessChangeDetection } from '@angular/core';
import { Color, NsCollectionView } from '@nativescript/core';
import { installMixins } from '@nativescript-community/ui-core';
import { Button as M3Button } from '@nativescript-community/ui-button';
import { SearchBar as M3SearchBar } from '@nativescript-community/ui-searchbar';
import { Slider as M3Slider } from '@nativescript-community/ui-slider';
import { Switch as M3Switch } from '@nativescript-community/ui-switch';
import { installMasonKit } from '@triniwiz/nativescript-masonkit/angular';

import { provideMobileAdapters } from './adapters';
import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';

/**
 * Angular template compiler disallows `[on*]` property bindings (`NG8002`/`NG5002`).
 * Alias `activeTrackColor` -> `onBackgroundColor` so MaterialSwitch track tint binds cleanly.
 */
class DyadM3Switch extends M3Switch {
  set activeTrackColor(value: string | Color | null) {
    this.onBackgroundColor = (typeof value === 'string' ? new Color(value) : value) as Color;
  }
}

installMixins();
registerElement('M3Switch', () => DyadM3Switch);
registerElement('M3Slider', () => M3Slider);
registerElement('M3SearchBar', () => M3SearchBar);
registerElement('M3Button', () => M3Button);
registerElement('NsCollectionView', () => NsCollectionView);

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
      'dp-mobile-track-menu-sheet',
      'dp-mobile-remote-sheet',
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
