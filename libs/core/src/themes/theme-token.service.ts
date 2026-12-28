import { Inject, Injectable, Optional, computed, signal } from '@angular/core';
import {
  DYAD_FILE_SYSTEM,
  DYAD_IMAGE_SERVICE,
  DYAD_LOGGER,
  DYAD_SYSTEM_INTEGRATION,
  IFileSystem,
  IImageService,
  ILogger,
  ISystemIntegration,
} from '../adapters/platform-adapters';
import { MemoryLogger } from '../adapters/in-memory-adapters';
import { DYAD_CONSTANTS } from '../models/constants';
import { Theme, ThemeNeutralColors } from '../models/domain.models';
import { SettingsService } from '../settings/settings.service';
import { createBuiltInThemes } from './built-in-themes';
import { RgbColor, generateAccentPalette, parseColorToRgb, rgbToCsv } from './color-math';

export type ThemeCssTokens = Record<string, string>;

@Injectable({ providedIn: 'root' })
export class ThemeTokenService {
  private readonly logger: ILogger;
  private readonly themesSignal = signal<Theme[]>(createBuiltInThemes());
  private readonly selectedThemeSignal = signal<Theme>(createBuiltInThemes()[0]);
  private readonly albumCoverAccentSignal = signal<string>('');
  private readonly systemDarkSignal = signal<boolean>(true);
  private readonly systemAccentSignal = signal<string>('');

  readonly themes = this.themesSignal.asReadonly();
  readonly selectedTheme = this.selectedThemeSignal.asReadonly();
  readonly fontSizes = DYAD_CONSTANTS.fontSizes;

  readonly isUsingLightTheme = computed<boolean>(() => {
    const followSystem = this.settings.settings().followSystemTheme;
    const useLight = this.settings.settings().useLightBackgroundTheme;
    return (!followSystem && useLight) || (followSystem && !this.systemDarkSignal());
  });

  readonly tokens = computed<ThemeCssTokens>(() => this.computeTokens());

  constructor(
    private readonly settings: SettingsService,
    @Optional() @Inject(DYAD_FILE_SYSTEM) private readonly fs?: IFileSystem,
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
    @Optional() @Inject(DYAD_IMAGE_SERVICE) private readonly imageService?: IImageService,
    @Optional() @Inject(DYAD_LOGGER) logger?: ILogger
  ) {
    this.logger = logger ?? new MemoryLogger();
    if (this.system) {
      this.systemDarkSignal.set(this.system.shouldUseDarkColors());
      this.systemAccentSignal.set(this.normalizeHex(this.system.getSystemAccentColor()));
      this.system.nativeThemeUpdated$.subscribe((isDark) => this.systemDarkSignal.set(isDark));
      this.system.accentColorChanged$.subscribe((hex) => this.systemAccentSignal.set(this.normalizeHex(hex)));
    }
    this.refreshThemes();
  }

  get themesDirectoryPath(): string {
    if (!this.fs || !this.system) return '';
    return this.fs.combinePath([this.system.getApplicationDataDirectory(), 'Themes']);
  }

  get accentRgbColor(): RgbColor {
    return parseColorToRgb(this.tokens()['--theme-accent-color'] ?? '#4883e0');
  }

  get backgroundRgbColor(): RgbColor {
    return parseColorToRgb(this.tokens()['--theme-main-background'] ?? '#1b1b1b');
  }

  refreshThemes(): void {
    const builtIns = createBuiltInThemes();
    const byName = new Map<string, Theme>(builtIns.map((t) => [t.name, t]));

    if (this.fs && this.system) {
      try {
        const dir = this.themesDirectoryPath;
        this.fs.ensureDir(dir);
        for (const theme of builtIns) {
          const targetPath = this.fs.combinePath([dir, `${theme.name}.theme`]);
          if (!this.fs.exists(targetPath)) {
            this.fs.writeText(targetPath, JSON.stringify(theme, null, 2));
          }
        }
        const files = this.fs.getFilesInDirectory(dir);
        for (const file of files) {
          if (!file.toLowerCase().endsWith('.theme')) continue;
          try {
            const parsed = JSON.parse(this.fs.readText(file)) as Theme;
            if (parsed?.name && parsed?.coreColors && parsed?.darkColors && parsed?.lightColors) {
              byName.set(parsed.name, parsed);
            }
          } catch (err) {
            this.logger.warn(`Could not parse custom theme file ${file}`, 'ThemeTokenService', 'refreshThemes');
          }
        }
      } catch (err) {
        this.logger.error(err, 'Failed loading custom themes', 'ThemeTokenService', 'refreshThemes');
      }
    }

    const list = Array.from(byName.values());
    this.themesSignal.set(list);

    const savedName = this.settings.get('theme');
    const matched = list.find((t) => t.name === savedName) ?? list.find((t) => t.name === 'Dyad') ?? list[0];
    this.selectedThemeSignal.set(matched);
  }

  selectThemeByName(themeName: string): Theme {
    const matched =
      this.themesSignal().find((t) => t.name === themeName) ??
      this.themesSignal().find((t) => t.name === 'Dyad') ??
      this.themesSignal()[0];
    this.selectedThemeSignal.set(matched);
    this.settings.set('theme', matched.name);
    return matched;
  }

  setFollowSystemTheme(enabled: boolean): void {
    this.settings.set('followSystemTheme', enabled);
  }

  setUseLightBackgroundTheme(enabled: boolean): void {
    this.settings.set('useLightBackgroundTheme', enabled);
  }

  setFollowSystemColor(enabled: boolean): void {
    this.settings.set('followSystemColor', enabled);
    if (enabled) this.settings.set('followAlbumCoverColor', false);
  }

  setFollowAlbumCoverColor(enabled: boolean): void {
    this.settings.set('followAlbumCoverColor', enabled);
    if (enabled) this.settings.set('followSystemColor', false);
  }

  setFontSize(size: number): void {
    this.settings.set('fontSize', size);
  }

  setAlbumCoverAccentColor(hex: string): void {
    this.albumCoverAccentSignal.set(this.normalizeHex(hex));
  }

  async updateAlbumCoverAccentFromImageAsync(imagePath: string): Promise<string> {
    if (!this.imageService || !imagePath) {
      this.albumCoverAccentSignal.set('');
      return '';
    }
    try {
      const hex = this.normalizeHex(await this.imageService.extractAccentColorAsync(imagePath));
      this.albumCoverAccentSignal.set(hex);
      return hex;
    } catch (err) {
      this.logger.error(err, 'Could not extract album accent color', 'ThemeTokenService', 'updateAlbumCoverAccentFromImageAsync');
      this.albumCoverAccentSignal.set('');
      return '';
    }
  }

  private computeTokens(): ThemeCssTokens {
    const theme = this.selectedThemeSignal();
    const s = this.settings.settings();
    const isLight = this.isUsingLightTheme();
    const neutral: ThemeNeutralColors = isLight ? theme.lightColors : theme.darkColors;

    let primaryColor = theme.coreColors.primaryColor;
    let secondaryColor = theme.coreColors.secondaryColor;
    let accentColor = theme.coreColors.accentColor;
    let scrollBarColor = neutral.scrollBars;

    if (s.followSystemColor && this.systemAccentSignal()) {
      const c = this.systemAccentSignal();
      primaryColor = c;
      secondaryColor = c;
      accentColor = c;
      scrollBarColor = c;
    } else if (s.followAlbumCoverColor && this.albumCoverAccentSignal()) {
      const c = this.albumCoverAccentSignal();
      primaryColor = c;
      secondaryColor = c;
      accentColor = c;
      scrollBarColor = c;
    }

    const palette = generateAccentPalette(accentColor);
    const accentRgb = rgbToCsv(parseColorToRgb(accentColor));
    const baseRgb = rgbToCsv(parseColorToRgb(neutral.primaryText));

    return {
      '--theme-primary-color': primaryColor,
      '--theme-secondary-color': secondaryColor,
      '--theme-accent-color': accentColor,
      '--theme-rgb-accent': accentRgb,
      '--theme-accent-color-50': palette.color50,
      '--theme-accent-color-100': palette.color100,
      '--theme-accent-color-200': palette.color200,
      '--theme-accent-color-300': palette.color300,
      '--theme-accent-color-400': palette.color400,
      '--theme-accent-color-500': palette.color500,
      '--theme-accent-color-600': palette.color600,
      '--theme-accent-color-700': palette.color700,
      '--theme-accent-color-800': palette.color800,
      '--theme-accent-color-900': palette.color900,
      '--theme-accent-color-A100': palette.colorA100,
      '--theme-accent-color-A200': palette.colorA200,
      '--theme-accent-color-A400': palette.colorA400,
      '--theme-accent-color-A700': palette.colorA700,
      '--theme-rgb-base': baseRgb,
      '--theme-window-button-icon': neutral.windowButtonIcon,
      '--theme-hovered-item-background': neutral.hoveredItemBackground,
      '--theme-selected-item-background': neutral.selectedItemBackground,
      '--theme-tab-text': neutral.tabText,
      '--theme-selected-tab-text': neutral.selectedTabText,
      '--theme-main-background': neutral.mainBackground,
      '--theme-header-background': neutral.headerBackground,
      '--theme-footer-background': neutral.footerBackground,
      '--theme-side-pane-background': neutral.sidePaneBackground,
      '--theme-primary-text': neutral.primaryText,
      '--theme-secondary-text': neutral.secondaryText,
      '--theme-slider-background': neutral.sliderBackground,
      '--theme-slider-thumb-background': neutral.sliderThumbBackground,
      '--theme-album-cover-background': neutral.albumCoverBackground,
      '--theme-header-separator': neutral.headerSeparator,
      '--theme-pane-separators': neutral.paneSeparators,
      '--theme-settings-separators': neutral.settingsSeparators,
      '--theme-context-menu-separators': neutral.contextMenuSeparators,
      '--theme-scroll-bars': scrollBarColor,
      '--theme-search-box': neutral.searchBox,
      '--theme-search-box-text': neutral.searchBoxText,
      '--theme-search-box-icon': neutral.searchBoxIcon,
      '--theme-dialog-background': neutral.dialogBackground,
      '--theme-primary-button-text': neutral.primaryButtonText,
      '--theme-secondary-button-background': neutral.secondaryButtonBackground,
      '--theme-secondary-button-text': neutral.secondaryButtonText,
      '--theme-tooltip-text': neutral.tooltipText,
      '--theme-button-border': neutral.buttonBorder,
      '--theme-highlight-foreground': neutral.highlightForeground,
      '--theme-album-info-text-align': theme.options.centerAlbumInfoText ? 'center' : 'left',
      '--fontsize': `${s.fontSize}px`,

      // Unified Dyad Experience Layer Semantic Surface, Hairline & State Tokens
      '--dp-surface-0': neutral.mainBackground,
      '--dp-surface-1': neutral.sidePaneBackground,
      '--dp-surface-2': neutral.headerBackground,
      '--dp-surface-3': neutral.albumCoverBackground,
      '--dp-surface-overlay': neutral.dialogBackground,
      '--dp-scrim': isLight ? 'rgba(16, 18, 24, 0.40)' : 'rgba(8, 10, 15, 0.62)',
      '--dp-scrim-strong': isLight ? 'rgba(16, 18, 24, 0.56)' : 'rgba(8, 10, 15, 0.78)',
      '--dp-border-subtle': isLight ? 'rgba(16, 18, 24, 0.07)' : 'rgba(255, 255, 255, 0.06)',
      '--dp-border-default': isLight ? 'rgba(16, 18, 24, 0.12)' : 'rgba(255, 255, 255, 0.10)',
      '--dp-border-strong': isLight ? 'rgba(16, 18, 24, 0.20)' : 'rgba(255, 255, 255, 0.16)',
      '--dp-border-accent': `rgba(${accentRgb}, 0.45)`,
      '--dp-text-primary': neutral.primaryText,
      '--dp-text-secondary': neutral.secondaryText,
      '--dp-text-muted': isLight ? `rgba(${baseRgb}, 0.50)` : `rgba(${baseRgb}, 0.52)`,
      '--dp-hover-bg': neutral.hoveredItemBackground,
      '--dp-active-bg': neutral.selectedItemBackground,
      '--dp-pressed-bg': isLight ? 'rgba(16, 18, 24, 0.12)' : 'rgba(255, 255, 255, 0.14)',
      '--dp-accent-soft': `rgba(${accentRgb}, 0.16)`,
      '--dp-accent-subtle': `rgba(${accentRgb}, 0.10)`,
      '--dp-accent-hover': palette.color400,
      '--dp-accent-pressed': palette.color600,
      '--dp-danger': '#e5484d',
      '--dp-warning': '#e59322',
      '--dp-success': '#22a568',
    };
  }

  private normalizeHex(color: string): string {
    const trimmed = (color ?? '').trim();
    if (!trimmed) return '';
    const cleaned = trimmed.replace(/^#/, '');
    if (cleaned.length >= 6) {
      return `#${cleaned.slice(0, 6).toLowerCase()}`;
    }
    return '';
  }
}

export { ThemeTokenService as AppearanceService };
