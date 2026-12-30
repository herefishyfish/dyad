import {
  bootstrapApplication,
  EmulatedRenderer,
  isKnownView,
  PageRouterOutlet,
  registerElement,
  runNativeScriptAngularApp,
  ɵViewUtil,
} from '@nativescript/angular';
import { installMasonV2 } from '@nativescript/core';

import { bootstrapLinuxNativeHost } from './adapters/linux/linux-native-bootstrap';
import { AppComponent } from './app/app.component';
import { appConfig } from './app/app.config';

bootstrapLinuxNativeHost();

// Strictly opt-in console capture when DYAD_SELFTEST_OUT is set on Windows
(() => {
  try {
    const g = globalThis as unknown as {
      Dyad?: {
        Native?: {
          DyadDesktopShell?: {
            Instance?: {
              GetSelfTestOutputDir?: () => string;
              AppendSelfTestConsoleLine?: (line: string) => void;
            };
          };
        };
      };
    };
    const shell = g.Dyad?.Native?.DyadDesktopShell?.Instance;
    const outDir = shell?.GetSelfTestOutputDir?.()?.trim();
    if (!outDir || !shell?.AppendSelfTestConsoleLine) return;
    const formatArg = (a: unknown): string => {
      if (typeof a === 'string') return a;
      if (a instanceof Error) return a.stack || a.message;
      try {
        return JSON.stringify(a);
      } catch {
        return String(a);
      }
    };
    for (const level of ['log', 'warn', 'error'] as const) {
      const orig = console[level].bind(console);
      console[level] = (...args: unknown[]) => {
        try {
          shell.AppendSelfTestConsoleLine?.(`[${level.toUpperCase()}] ${args.map(formatArg).join(' ')}`);
        } catch {
          // Ignore file logging errors
        }
        orig(...args);
      };
    }
  } catch {
    // Ignore outside Windows native host
  }
})();

installMasonV2({
  angular: {
    registerElement,
    isKnownView,
    EmulatedRenderer,
    PageRouterOutlet,
    ɵViewUtil,
  },
  componentHosts: {
    passthrough: [
      // All 9 routed page roots so they expand cleanly on first render
      'dp-loading-page',
      'dp-welcome-page',
      'dp-collection-page',
      'dp-now-playing',
      'dp-highlights',
      'dp-cover-player',
      'dp-manage-collection-page',
      'dp-settings-page',
      'dp-information-page',
      /-page$/,
      // Full-height collection & playback hosts so child flex containers fill 100% cleanly
      'dp-collection',
      'dp-collection-artists',
      'dp-collection-genres',
      'dp-collection-albums',
      'dp-collection-tracks',
      'dp-collection-playlists',
      'dp-collection-folders',
      'dp-collection-playback-pane',
      // Global overlay hosts (produce zero native boxes when closed so pointer events pass through)
      'dp-playback-queue-drawer',
      'dp-drawer',
      'dp-modal-host',
      'dp-context-menu-host',
      'dp-notification-bar',
    ],
  },
});

runNativeScriptAngularApp({
  appModuleBootstrap: () => bootstrapApplication(AppComponent, appConfig),
});
