import {
  bootstrapApplication,
  EmulatedRenderer,
  isKnownView,
  PageRouterOutlet,
  registerElement,
  runNativeScriptAngularApp,
  ɵViewUtil,
} from '@nativescript/angular';
import { installMason } from '@nativescript/core';

import { bootstrapLinuxNativeHost } from './adapters/linux/linux-native-bootstrap';
import { AppComponent } from './app/app.component';
import { appConfig } from './app/app.config';

bootstrapLinuxNativeHost();

// Strictly opt-in console capture & cross-platform self-test shell when DYAD_SELFTEST_OUT is set (Windows & Linux)
(() => {
  try {
    interface SelfTestShellLike {
      GetSelfTestOutputDir?: () => string;
      EnsureBackgroundNoActivate?: () => void;
      CaptureSelfTestPngAsync?: (path: string) => Promise<string>;
      AppendSelfTestConsoleLine?: (line: string) => void;
      ExitSelfTest?: (exitCode: number) => void;
    }
    const g = globalThis as unknown as {
      Dyad?: {
        Native?: {
          DyadDesktopShell?: {
            Instance?: SelfTestShellLike;
          };
        };
      };
      __dyadSelfTestShell?: SelfTestShellLike;
      __nsNoActivate?: boolean;
      process?: {
        env?: Record<string, string | undefined>;
        platform?: string;
        exit?: (code?: number) => void;
      };
    };

    const envOutDir = (g.process?.env?.['DYAD_SELFTEST_OUT'] ?? '').trim();
    let shell = g.Dyad?.Native?.DyadDesktopShell?.Instance ?? g.__dyadSelfTestShell;

    // On Linux / Node hosts where DyadDesktopShell (WinUI C#) is absent, install a clean
    // zero-focus-steal self-test shell backed by DYAD_SELFTEST_OUT so Linux mirrors Windows!
    if (!shell && envOutDir) {
      g.__nsNoActivate = true;
      const logLines: string[] = [];
      let fsMod: {
        mkdirSync?: (p: string, opts?: { recursive?: boolean }) => void;
        appendFileSync?: (p: string, data: string, enc?: string) => void;
      } | null = null;
      try {
        const req = (globalThis as { require?: (id: string) => unknown }).require;
        if (typeof req === 'function') {
          fsMod = req('node:fs') as typeof fsMod;
          fsMod?.mkdirSync?.(envOutDir, { recursive: true });
        }
      } catch {
        fsMod = null;
      }
      const sep = envOutDir.includes('\\') ? '\\' : '/';
      const logPath = `${envOutDir}${sep}selftest-console.log`;

      const linuxShell: SelfTestShellLike = {
        GetSelfTestOutputDir: () => envOutDir,
        EnsureBackgroundNoActivate: () => {
          g.__nsNoActivate = true;
        },
        AppendSelfTestConsoleLine: (line: string) => {
          const entry = `${new Date().toISOString()} ${line}\n`;
          logLines.push(entry);
          try {
            fsMod?.appendFileSync?.(logPath, entry, 'utf8');
          } catch {
            // Ignore log write failures in restricted hosts
          }
        },
        ExitSelfTest: (exitCode: number) => {
          g.process?.exit?.(exitCode);
        },
      };
      g.__dyadSelfTestShell = linuxShell;
      shell = linuxShell;
    }

    const outDir = shell?.GetSelfTestOutputDir?.()?.trim();
    if (!outDir || !shell?.AppendSelfTestConsoleLine) return;
    g.__nsNoActivate = true;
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
          shell?.AppendSelfTestConsoleLine?.(`[${level.toUpperCase()}] ${args.map(formatArg).join(' ')}`);
        } catch {
          // Ignore file logging errors
        }
        orig(...args);
      };
    }
  } catch {
    // Ignore outside desktop native host
  }
})();

installMason({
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
