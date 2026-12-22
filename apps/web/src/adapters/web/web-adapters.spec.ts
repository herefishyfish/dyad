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
  WebSettingsStoreAdapter,
} from './index';

describe('apps/web platform adapters & DOM bridge', () => {
  it('supports NativeScript (tap) and (layoutChanged) events via WebTapEventPlugin', () => {
    const plugin = new WebTapEventPlugin({} as Document);
    expect(plugin.supports('tap')).toBe(true);
    expect(plugin.supports('layoutChanged')).toBe(true);
    expect(plugin.supports('click')).toBe(false);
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
  });
});
