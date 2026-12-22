import { readFileSync } from 'fs';
import { resolve } from 'path';
import { describe, expect, it } from 'vitest';
import {
  DP_ICON_REGISTRY,
  getRegisteredDpIconNames,
  resolveDpIcon,
} from '../icons/icon-registry';
import {
  DYAD_BUILTIN_THEMES,
  applyDpThemeTokens,
  buildDpThemeTokens,
  getDyadThemeByName,
} from '../theme/dyad-theme-tokens';

describe('icon-registry', () => {
  it('resolves upstream Line Awesome & Font Awesome class strings and short aliases', () => {
    expect(resolveDpIcon('las la-play').glyph).toBe('\uf04b');
    expect(resolveDpIcon('play').glyph).toBe('\uf04b');
    expect(resolveDpIcon('las la-pause accent-color').glyph).toBe('\uf04c');
    expect(resolveDpIcon('fas fa-star-half-alt').glyph).toBe('\uf5c0');
    expect(resolveDpIcon('star-half').glyph).toBe('\uf5c0');
    expect(resolveDpIcon('fas fa-heart-crack').glyph).toBe('\uf7a9');
    expect(resolveDpIcon('lab la-github').fontSet).toBe('lab');
    expect(resolveDpIcon('far fa-star').fontSet).toBe('far');
  });

  it('registers all core Dyad icons with non-empty glyphs and fallbacks', () => {
    const names = getRegisteredDpIconNames();
    expect(names.length).toBeGreaterThanOrEqual(80);
    for (const name of names) {
      const def = DP_ICON_REGISTRY[name];
      expect(def.glyph.length).toBeGreaterThan(0);
      expect(def.fallback.length).toBeGreaterThan(0);
      expect(def.fontFamily.length).toBeGreaterThan(0);
    }
  });
});

describe('dyad-theme-tokens & MasonKit CSS rules', () => {
  it('provides all 12 built-in Dyad themes with complete dark and light token maps', () => {
    expect(DYAD_BUILTIN_THEMES).toHaveLength(12);
    const names = DYAD_BUILTIN_THEMES.map((t) => t.name);
    expect(names).toEqual([
      'Dyad',
      'Adwaita',
      'Zune',
      'Beats',
      'Naughty',
      'Ubuntu',
      'Manjaro',
      'Palenight',
      'Catppuccin',
      'Dracula',
      'Kadbury',
      'Neon',
    ]);

    for (const theme of DYAD_BUILTIN_THEMES) {
      const dark = buildDpThemeTokens(theme, false);
      const light = buildDpThemeTokens(theme, true);
      expect(dark['--theme-accent-color']).toBe(theme.coreColors.accentColor);
      expect(dark['--theme-main-background']).toBe(theme.darkColors.mainBackground);
      expect(light['--theme-main-background']).toBe(theme.lightColors.mainBackground);
      expect(dark['--theme-accent-color-500']).toBe(theme.coreColors.accentColor);
      expect(Object.keys(dark).length).toBeGreaterThanOrEqual(45);
    }
  });

  it('supports accent color overrides and applies tokens onto style targets', () => {
    const theme = getDyadThemeByName('Dracula');
    const tokens = buildDpThemeTokens(theme, false, { accentOverride: '#ff0088', fontSize: 15 });
    expect(tokens['--theme-accent-color']).toBe('#ff0088');
    expect(tokens['--theme-primary-color']).toBe('#ff0088');
    expect(tokens['--fontsize']).toBe('15');

    const applied: Record<string, string> = {};
    applyDpThemeTokens(
      { style: { setProperty: (k, v) => { applied[k] = v; } } },
      tokens,
    );
    expect(applied['--theme-accent-color']).toBe('#ff0088');
    expect(applied['--theme-main-background']).toBe('#282a36');
  });

  it('enforces strict MasonKit Windows CSS rules in dyad-theme.css', () => {
    const cssPath = resolve(__dirname, '../../styles/dyad-theme.css');
    const css = readFileSync(cssPath, 'utf-8');
    // Strip block comments before checking selectors/properties
    const uncommented = css.replace(/\/\*[\s\S]*?\*\//g, '');

    expect(uncommented).not.toMatch(/:root\b/);
    expect(uncommented).not.toMatch(/::before\b/);
    expect(uncommented).not.toMatch(/::after\b/);
    expect(uncommented).not.toMatch(/:nth-child\s*\(/);
    expect(uncommented).not.toMatch(/\btransition(-[a-z]+)?\s*:/);
    expect(uncommented).toMatch(/\.ns-root/);
  });
});
