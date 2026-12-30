import '@angular/compiler';
import { describe, expect, it } from 'vitest';
import { DATABASE_MIGRATIONS, DatabaseMigrator } from '@dyad/core';
import { WebTapEventPlugin } from '../../bridge/web-tap-event.plugin';
import { provideWebAdapters } from '../../providers/web-adapters.providers';
import {
  WebAudioEngineAdapter,
  WebDatabaseAdapter,
  WebFileSystemAdapter,
  WebMetadataAdapter,
  WebPlatformInfoAdapter,
  WebSettingsStoreAdapter,
} from './index';

describe('apps/web platform adapters & DOM bridge', () => {
  it('supports NativeScript (tap) and (layoutChanged) events via WebTapEventPlugin including keyboard accessibility', () => {
    const plugin = new WebTapEventPlugin({} as Document);
    expect(plugin.supports('tap')).toBe(true);
    expect(plugin.supports('layoutChanged')).toBe(true);
    expect(plugin.supports('click')).toBe(false);

    // Interactive div receives tabindex="0", role="button", and Enter/Space activation
    const listeners = new Map<string, Function>();
    const attrs = new Map<string, string>();
    const buttonEl = {
      tagName: 'DIV',
      classList: { contains: (cls: string) => cls === 'dp-btn' },
      hasAttribute: (name: string) => attrs.has(name),
      getAttribute: (name: string) => attrs.get(name) ?? null,
      setAttribute: (name: string, val: string) => attrs.set(name, val),
      addEventListener: (ev: string, fn: Function) => listeners.set(ev, fn),
      removeEventListener: (ev: string) => listeners.delete(ev),
    } as unknown as HTMLElement;

    let count = 0;
    const teardown = plugin.addEventListener(buttonEl, 'tap', () => {
      count += 1;
    });
    expect(attrs.get('tabindex')).toBe('0');
    expect(attrs.get('role')).toBe('button');

    let prevented = false;
    let stopped = false;
    listeners.get('keydown')?.({
      key: 'Enter',
      code: 'Enter',
      preventDefault: () => { prevented = true; },
      stopPropagation: () => { stopped = true; },
    });
    expect(count).toBe(1);
    expect(prevented).toBe(true);
    expect(stopped).toBe(true);

    listeners.get('keydown')?.({
      key: ' ',
      code: 'Space',
      preventDefault: () => {},
      stopPropagation: () => {},
    });
    expect(count).toBe(2);
    teardown();
    expect(listeners.size).toBe(0);

    // Overlay backdrops are excluded from tab order
    const backdropAttrs = new Map<string, string>();
    const backdropEl = {
      tagName: 'DIV',
      classList: { contains: (cls: string) => cls === 'dp-modal-backdrop' },
      hasAttribute: (name: string) => backdropAttrs.has(name),
      setAttribute: (name: string, val: string) => backdropAttrs.set(name, val),
      addEventListener: () => {},
      removeEventListener: () => {},
    } as unknown as HTMLElement;
    plugin.addEventListener(backdropEl, 'tap', () => {});
    expect(backdropAttrs.has('tabindex')).toBe(false);
  });

  it('hydrates persisted settings synchronously on construction in WebSettingsStoreAdapter', () => {
    const storeMap = new Map<string, string>();
    const prevStorage = (globalThis as any).localStorage;
    (globalThis as any).localStorage = {
      getItem: (k: string) => storeMap.get(k) ?? null,
      setItem: (k: string, v: string) => storeMap.set(k, v),
      removeItem: (k: string) => storeMap.delete(k),
    };
    try {
      storeMap.set('dyad.settings.v1', JSON.stringify({ showWelcome: false, theme: 'Catppuccin' }));
      const adapter = new WebSettingsStoreAdapter();
      expect(adapter.getAll()).toEqual({ showWelcome: false, theme: 'Catppuccin' });
      expect(adapter.get('showWelcome')).toBe(false);
    } finally {
      (globalThis as any).localStorage = prevStorage;
    }
  });

  it('runs all 14 Dyad SQLite migrations in WebDatabaseAdapter', () => {
    const db = new WebDatabaseAdapter();
    db.open('/dyad/Dyad.db');
    const migrator = new DatabaseMigrator(db);
    const version = migrator.migrate(DATABASE_MIGRATIONS);
    expect(version).toBe(14);
    db.close();
  });

  it('registers, walks, reads, and writes virtual files in WebFileSystemAdapter', async () => {
    const fs = new WebFileSystemAdapter();
    fs.writeText('/music/Album/01 - Track.mp3', 'stub');
    fs.writeText('/music/Album/notes.txt', 'ignore');
    const walked = await fs.walkDirectoryAsync('/music', ['.mp3', '.flac']);
    expect(walked.filePaths).toEqual(['/music/Album/01 - Track.mp3']);
    expect(fs.readText('/music/Album/notes.txt')).toBe('ignore');
  });

  it('extracts fallback metadata cleanly in WebMetadataAdapter', async () => {
    const fs = new WebFileSystemAdapter();
    const meta = await new WebMetadataAdapter(fs).readMetadataAsync('/music/Midnight/Neon Horizon - Drift.mp3');
    expect(meta.artists[0]).toBe('Neon Horizon');
    expect(meta.title).toBe('Drift');
    expect(meta.album).toBe('Midnight');
  });

  it('persists settings in WebSettingsStoreAdapter and initializes WebAudioEngineAdapter', async () => {
    const store = new WebSettingsStoreAdapter();
    await store.initializeAsync();
    store.set('theme', 'Dracula');
    expect(store.get('theme')).toBe('Dracula');

    const fs = new WebFileSystemAdapter();
    const audio = new WebAudioEngineAdapter(fs);
    const devices = await audio.getOutputDevicesAsync();
    expect(devices.length).toBeGreaterThanOrEqual(1);
    expect(audio.getFrequencyData().length).toBe(128);
    expect(provideWebAdapters()).toBeTruthy();
  });

  it('converts NativeScript unitless DIP lengths in component styles, inline template styles, and Ivy consts while preserving unitless CSS properties', async () => {
    const { transformNsInlineCssForWeb } = await import('../../../ns-inline-css-to-web.loader.cjs');

    const rawComponentTs = `
      @Component({
        selector: 'test-comp',
        styles: [\`
          .box {
            width: 180;
            padding: 8 16;
            border-radius: 8;
            border-bottom-width: 1;
            flex-grow: 1;
            opacity: 0.5;
            font-weight: 700;
            line-height: 1.4;
          }
        \`],
        template: \`<div style="width: 72; padding: 8 12; border-radius: 6; border-width: 1; flex-grow: 1; opacity: 0.5; font-weight: 700;">Hi</div>\`
      })
      export class TestComp {}
    `;

    const convertedTs = transformNsInlineCssForWeb(rawComponentTs, 'test.component.ts');
    expect(convertedTs).toContain('width: 180px');
    expect(convertedTs).toContain('padding: 8px 16px');
    expect(convertedTs).toContain('border-radius: 8px');
    expect(convertedTs).toContain('border-bottom-width: 1px');
    expect(convertedTs).toContain('border-bottom-style: solid');
    expect(convertedTs).toContain('flex-grow: 1');
    expect(convertedTs).not.toContain('flex-grow: 1px');
    expect(convertedTs).toContain('opacity: 0.5');
    expect(convertedTs).not.toContain('opacity: 0.5px');
    expect(convertedTs).toContain('font-weight: 700');
    expect(convertedTs).not.toContain('font-weight: 700px');
    expect(convertedTs).toContain('line-height: 1.4');
    expect(convertedTs).not.toContain('line-height: 1.4px');
    expect(convertedTs).toContain('width: 72px');
    expect(convertedTs).toContain('padding: 8px 12px');
    expect(convertedTs).toContain('border-radius: 6px');
    expect(convertedTs).toContain('border-width: 1px');
    expect(convertedTs).toContain('border-style: solid');

    const compiledIvyJs = `
      class WelcomeComp {}
      WelcomeComp.ɵcmp = defineComponent({
        consts: [
          [1, "dp-btn", 2, "padding", "8 12", "border-radius", "6", "border-width", "1", "flex-grow", "1", "opacity", "0.5", "font-weight", "700", 3, "tap"]
        ],
        styles: [".dp-topbar { height: 46; padding: 0 14; gap: 12; border-bottom-width: 1; z-index: 10; }"]
      });
    `;

    const convertedIvy = transformNsInlineCssForWeb(compiledIvyJs, 'welcome.component.ts');
    expect(convertedIvy).toContain('"padding","8px 12px"');
    expect(convertedIvy).toContain('"border-radius","6px"');
    expect(convertedIvy).toContain('"border-width","1px","border-style","solid"');
    expect(convertedIvy).toContain('"flex-grow","1"');
    expect(convertedIvy).toContain('"opacity","0.5"');
    expect(convertedIvy).toContain('"font-weight","700"');
    expect(convertedIvy).toContain('height: 46px');
    expect(convertedIvy).toContain('padding: 0 14px');
    expect(convertedIvy).toContain('gap: 12px');
    expect(convertedIvy).toContain('border-bottom-width: 1px');
    expect(convertedIvy).toContain('border-bottom-style: solid');
    expect(convertedIvy).toContain('z-index: 10');
    expect(convertedIvy).not.toContain('z-index: 10px');

    const { default: postcssNsToWeb, transformCssText } = await import('../../../postcss-ns-to-web.cjs');
    const plugin = postcssNsToWeb();
    expect(plugin.postcssPlugin).toBe('ns-mason-v2-web');
    const convertedBorderVar = transformCssText('.card { border-width: var(--dp-border-width); padding: 8 12; }');
    expect(convertedBorderVar).toContain('border-width: var(--dp-border-width)');
    expect(convertedBorderVar).toContain('border-style: solid');
    expect(convertedBorderVar).toContain('padding: 8px 12px');

    const runtimeInfo = new WebPlatformInfoAdapter().getRuntimeInfo();
    expect(runtimeInfo.platform).toBe('web');
  });
});
