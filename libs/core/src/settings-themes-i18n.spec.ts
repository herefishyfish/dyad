import { readdirSync, readFileSync, statSync } from 'fs';
import { join, resolve } from 'path';
import { describe, expect, it } from 'vitest';
import {
  BUILT_IN_THEMES,
  BUNDLED_LANGUAGES,
  BUNDLED_TRANSLATIONS,
  DEFAULT_SETTINGS,
  InMemoryFileSystem,
  InMemorySettingsStore,
  MockImageService,
  MockSystemIntegration,
  SettingsService,
  ThemeTokenService,
  TranslatorService,
} from './index';

function collectSourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist' || entry === 'platforms') continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      collectSourceFiles(full, acc);
    } else if ((entry.endsWith('.ts') || entry.endsWith('.html')) && !entry.endsWith('.spec.ts')) {
      acc.push(full);
    }
  }
  return acc;
}

describe('SettingsService, ThemeTokenService & TranslatorService', () => {
  it('exposes all 126+ DEFAULT_SETTINGS and runs legacy key migrations', () => {
    expect(Object.keys(DEFAULT_SETTINGS).length).toBeGreaterThanOrEqual(124);

    const store = new InMemorySettingsStore({
      showArtistImages: true,
      artistSortPrefixes: '[the][el]',
      ignoreArtistSortPrefixes: true,
      ignoreAlbumSortPrefixes: true,
      ignoreGenreSortPrefixes: true,
      playbackControlsShuffle: 1,
    });

    const settings = new SettingsService(store);
    expect(settings.get('downloadArtistImages')).toBe(true);
    expect(settings.get('sortPrefixes')).toBe('[the][el]');
    expect(settings.get('playbackControlsShuffle')).toBe(true);
    expect(settings.get('theme')).toBe('Dyad');
    expect(settings.get('volume')).toBe(0.5);
    expect(store.get('artistSortPrefixes')).toBeUndefined();
    expect(store.get('ignoreArtistSortPrefixes')).toBeUndefined();

    settings.set('albumsDefinedByTitle', true);
    expect(settings.albumKeyIndex).toBe('2');
    settings.set('albumsDefinedByFolders', true);
    expect(settings.albumKeyIndex).toBe('3');
  });

  it('computes all 50 legacy + 24 semantic --dp-* CSS tokens across all 12 built-in themes + light/dark + system/album accent', async () => {
    expect(BUILT_IN_THEMES).toHaveLength(12);
    const fs = new InMemoryFileSystem();
    const system = new MockSystemIntegration();
    system.darkMode = true;
    system.accentColor = '#00aa88';
    const img = new MockImageService(fs);
    img.mockAccentColor = '#ff3366';

    const settings = new SettingsService(new InMemorySettingsStore());
    const themeService = new ThemeTokenService(settings, fs, system, img);

    expect(themeService.themes()).toHaveLength(12);
    for (const theme of BUILT_IN_THEMES) {
      themeService.selectThemeByName(theme.name);
      const tokens = themeService.tokens();
      expect(Object.keys(tokens).length).toBe(74);
      expect(tokens['--theme-accent-color']).toBe(theme.coreColors.accentColor);
      expect(tokens['--theme-accent-color-500']).toBe(theme.coreColors.accentColor.toLowerCase());
      expect(tokens['--theme-main-background']).toBe(theme.darkColors.mainBackground);
      expect(tokens['--dp-surface-0']).toBe(theme.darkColors.mainBackground);
      expect(tokens['--dp-surface-2']).toBe(theme.darkColors.headerBackground);
      expect(tokens['--dp-border-subtle']).toBe('rgba(255, 255, 255, 0.06)');
      expect(tokens['--dp-accent-soft']).toContain('rgba(');
    }

    // Dyad default obsidian & violet-cyan palette
    themeService.selectThemeByName('Dyad');
    expect(themeService.tokens()['--theme-primary-color']).toBe('#7c3aed');
    expect(themeService.tokens()['--theme-secondary-color']).toBe('#06b6d4');
    expect(themeService.tokens()['--theme-accent-color']).toBe('#6366f1');
    expect(themeService.tokens()['--theme-main-background']).toBe('#101218');

    // Light mode
    themeService.setUseLightBackgroundTheme(true);
    expect(themeService.isUsingLightTheme()).toBe(true);
    expect(themeService.tokens()['--theme-main-background']).toBe('#f6f7fb');

    // Follow system theme
    themeService.setFollowSystemTheme(true);
    expect(themeService.isUsingLightTheme()).toBe(false);
    system.nativeThemeUpdatedSubject.next(false);
    expect(themeService.isUsingLightTheme()).toBe(true);

    // Follow system accent color
    themeService.setFollowSystemColor(true);
    expect(themeService.tokens()['--theme-accent-color']).toBe('#00aa88');

    // Follow album cover color (mutually exclusive with system color)
    themeService.setFollowAlbumCoverColor(true);
    expect(settings.get('followSystemColor')).toBe(false);
    await themeService.updateAlbumCoverAccentFromImageAsync('/cover.jpg');
    expect(themeService.tokens()['--theme-accent-color']).toBe('#ff3366');

    // Custom .theme JSON file loading
    const customTheme = { ...BUILT_IN_THEMES[0], name: 'MyCustomTheme' };
    fs.writeText('/appData/Themes/MyCustomTheme.theme', JSON.stringify(customTheme));
    themeService.refreshThemes();
    expect(themeService.themes().some((t) => t.name === 'MyCustomTheme')).toBe(true);
  });

  it('loads all 6 MIT bundled locales, supports {{param}} interpolation and custom overrides', () => {
    expect(BUNDLED_LANGUAGES).toHaveLength(6);
    expect(Object.keys(BUNDLED_TRANSLATIONS)).toHaveLength(6);

    const fs = new InMemoryFileSystem();
    const system = new MockSystemIntegration();
    fs.writeText('/appData/CustomTranslations/en.json', JSON.stringify({ artists: 'Custom Artists {{count}}' }));

    const settings = new SettingsService(new InMemorySettingsStore());
    const translator = new TranslatorService(settings, fs, system);

    expect(translator.get('artists', { count: 42 })).toBe('Custom Artists 42');

    translator.applyLanguage('fr');
    expect(translator.currentLanguage().code).toBe('fr');
    expect(translator.get('artists')).toBe(BUNDLED_TRANSLATIONS['fr']['artists']);
    expect(translator.get('non-existent-key-xyz')).toBe('non-existent-key-xyz');
  });

  it('has 0 missing translation keys across all apps/ and libs/ and 100% key parity across locales', () => {
    const repoRoot = resolve(__dirname, '../../..');
    const sourceFiles = [
      ...collectSourceFiles(join(repoRoot, 'apps')),
      ...collectSourceFiles(join(repoRoot, 'libs')),
    ];
    const enKeys = new Set(Object.keys(BUNDLED_TRANSLATIONS['en']));
    const missingKeys: string[] = [];

    const patterns = [
      /(?:translator\.(?:get|getAsync)|getTranslation|\bt)\(\s*['"]([a-z][a-z0-9-]+)['"]/g,
      /(?:labelKey|titleKey|descriptionKey)\s*:\s*['"]([a-z][a-z0-9-]+)['"]/g,
      /(?:translator\.get|getTranslation|\bt)\([^);]{0,120}\?\s*['"]([a-z][a-z0-9-]+)['"]\s*:\s*['"]([a-z][a-z0-9-]+)['"]/g,
    ];
    for (const file of sourceFiles) {
      const content = readFileSync(file, 'utf-8');
      for (const pattern of patterns) {
        pattern.lastIndex = 0;
        let match: RegExpExecArray | null;
        while ((match = pattern.exec(content)) !== null) {
          for (let g = 1; g < match.length; g++) {
            const key = match[g];
            if (key && !enKeys.has(key)) {
              missingKeys.push(`${key} (${file})`);
            }
          }
        }
      }
    }

    expect(missingKeys).toEqual([]);

    for (const [code, dict] of Object.entries(BUNDLED_TRANSLATIONS)) {
      const keys = Object.keys(dict);
      const missingInLocale = [...enKeys].filter((k) => !dict[k]);
      expect(missingInLocale, `Missing keys in locale ${code}`).toEqual([]);
      expect(keys.length).toBe(enKeys.size);
    }
  });
});
