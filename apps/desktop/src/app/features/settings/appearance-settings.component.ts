import {
  ChangeDetectionStrategy,
  Component,
  Inject,
  NO_ERRORS_SCHEMA,
  Optional,
  inject,
} from '@angular/core';
import {
  AudioVisualizerService,
  AudioVisualizerStyle,
  DYAD_CONSTANTS,
  DYAD_DESKTOP_WINDOW,
  DYAD_SYSTEM_INTEGRATION,
  IDesktopWindow,
  ISystemIntegration,
  SettingsService,
  ThemeTokenService,
} from '@dyad/core';
import {
  DpSliderComponent,
  DpToggleSwitchComponent,
  DpTransparentButtonComponent,
} from '@dyad/ui';
import { isWebPlatform } from '../chrome/runtime-capabilities.util';

@Component({
  selector: 'dp-appearance-settings',
  standalone: true,
  imports: [DpToggleSwitchComponent, DpSliderComponent, DpTransparentButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <scroll class="dp-page-scroll">
      <div class="dp-page-content">
        <div class="dp-page-column">
          <!-- Themes -->
          <div class="dp-section-card">
            <div class="dp-section-header">
              <div class="dp-section-heading-group">
                <span class="dp-section-title">Theme</span>
                <span class="dp-section-subtitle">
                  {{ isWeb ? 'Choose a color palette or follow your album art.' : 'Choose a color palette or follow your Windows theme and album art.' }}
                </span>
              </div>
              <div style="display: flex; flex-direction: row; gap: 8; flex-shrink: 0;">
                <dp-transparent-button (pressed)="themes.refreshThemes()">Refresh themes</dp-transparent-button>
                @if (!isWeb) {
                  <dp-transparent-button (pressed)="openThemesFolder()">Open themes folder</dp-transparent-button>
                }
              </div>
            </div>

            <div style="display: flex; flex-direction: row; flex-wrap: wrap; gap: 8;">
              @for (theme of themes.themes(); track theme.name) {
                <div
                  class="dp-btn dp-theme-swatch-card"
                  [class.dp-theme-swatch-card-active]="themes.selectedTheme().name === theme.name"
                  (tap)="themes.selectThemeByName(theme.name)"
                >
                  <div class="dp-theme-swatch-bar">
                    <div style="flex-grow: 1; height: 22;" [style.backgroundColor]="theme.coreColors.primaryColor"></div>
                    <div style="flex-grow: 1; height: 22;" [style.backgroundColor]="theme.coreColors.accentColor"></div>
                    <div style="flex-grow: 1; height: 22;" [style.backgroundColor]="theme.coreColors.secondaryColor"></div>
                  </div>
                  <span
                    class="dp-theme-swatch-name"
                    [class.dp-theme-swatch-name-active]="themes.selectedTheme().name === theme.name"
                  >{{ theme.name }}</span>
                </div>
              }
            </div>

            <div class="dp-divider"></div>

            @if (!isWeb) {
              <dp-toggle-switch
                label="Follow Windows dark/light theme"
                [checked]="settings.settings().followSystemTheme"
                [thick]="settings.settings().useThickSliders"
                (checkedChange)="themes.setFollowSystemTheme($event)"
              />
            }
            <dp-toggle-switch
              label="Use light background theme"
              [disabled]="!isWeb && settings.settings().followSystemTheme"
              [checked]="settings.settings().useLightBackgroundTheme"
              [thick]="settings.settings().useThickSliders"
              (checkedChange)="themes.setUseLightBackgroundTheme($event)"
            />
            @if (!isWeb) {
              <dp-toggle-switch
                label="Follow Windows accent color"
                [checked]="settings.settings().followSystemColor"
                [thick]="settings.settings().useThickSliders"
                (checkedChange)="themes.setFollowSystemColor($event)"
              />
            }
            <dp-toggle-switch
              label="Follow album cover accent color"
              [checked]="settings.settings().followAlbumCoverColor"
              [thick]="settings.settings().useThickSliders"
              (checkedChange)="themes.setFollowAlbumCoverColor($event)"
            />
          </div>

          <!-- Typography & Window -->
          <div class="dp-section-card">
            <span class="dp-section-title">{{ isWeb ? 'Font size' : 'Titlebar & Font size' }}</span>
            <div style="display: flex; flex-direction: row; align-items: center; gap: 8;">
              <span class="dp-section-subtitle" style="margin-right: 4;">Font size:</span>
              @for (sz of fontSizes; track sz) {
                <div
                  class="dp-btn dp-chip-btn"
                  [class.dp-chip-btn-active]="settings.settings().fontSize === sz"
                  (tap)="themes.setFontSize(sz)"
                >
                  <span
                    class="dp-chip-text"
                    [class.dp-chip-text-active]="settings.settings().fontSize === sz"
                  >{{ sz }}px</span>
                </div>
              }
            </div>

            @if (!isWeb) {
              <dp-toggle-switch
                label="Use system titlebar (restart or window refresh may be required)"
                [checked]="settings.settings().useSystemTitleBar"
                [thick]="settings.settings().useThickSliders"
                (checkedChange)="setSystemTitleBar($event)"
              />
            }
          </div>

          <!-- Collection tabs visibility -->
          <div class="dp-section-card">
            <span class="dp-section-title">Collection pages</span>
            <dp-toggle-switch label="Show Artists page" [checked]="settings.settings().showArtistsPage" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showArtistsPage', $event)" />
            <dp-toggle-switch label="Show Genres page" [checked]="settings.settings().showGenresPage" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showGenresPage', $event)" />
            <dp-toggle-switch label="Show Albums page" [checked]="settings.settings().showAlbumsPage" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showAlbumsPage', $event)" />
            <dp-toggle-switch label="Show Tracks page" [checked]="settings.settings().showTracksPage" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showTracksPage', $event)" />
            <dp-toggle-switch label="Show Playlists page" [checked]="settings.settings().showPlaylistsPage" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showPlaylistsPage', $event)" />
            <dp-toggle-switch label="Show Folders page" [checked]="settings.settings().showFoldersPage" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showFoldersPage', $event)" />
          </div>

          <!-- Sliders, Progress & Visualizer -->
          <div class="dp-section-card">
            <span class="dp-section-title">Playback UI & Visualizer</span>
            <dp-toggle-switch label="Show animated wave progress bar" [checked]="settings.settings().showWaveProgress" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showWaveProgress', $event)" />
            <dp-toggle-switch label="Smooth playback progress updates" [checked]="settings.settings().smoothPlaybackProgress" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('smoothPlaybackProgress', $event)" />
            <dp-toggle-switch label="Use thick sliders and switches" [checked]="settings.settings().useThickSliders" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('useThickSliders', $event)" />
            <dp-toggle-switch label="Show stop button in playback controls" [checked]="settings.settings().showStopButton" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showStopButton', $event)" />
            <dp-toggle-switch label="Show audio visualizer" [checked]="settings.settings().showAudioVisualizer" [thick]="settings.settings().useThickSliders" (checkedChange)="visualizer.showAudioVisualizer = $event" />

            <div style="display: flex; flex-direction: row; align-items: center; gap: 8;">
              <span class="dp-section-subtitle" style="margin-right: 4;">Visualizer style:</span>
              @for (st of visualizer.styles; track st) {
                <div
                  class="dp-btn dp-chip-btn"
                  [class.dp-chip-btn-active]="visualizer.selectedStyle === st"
                  (tap)="setVisualizerStyle(st)"
                >
                  <span
                    class="dp-chip-text"
                    [class.dp-chip-text-active]="visualizer.selectedStyle === st"
                  >{{ st }}</span>
                </div>
              }
            </div>

            <div class="dp-slider-row">
              <span class="dp-slider-label">
                Visualizer FPS ({{ settings.settings().audioVisualizerFrameRate }} fps)
              </span>
              <div style="flex-grow: 1; max-width: 260;">
                <dp-slider
                  [min]="5"
                  [max]="60"
                  [step]="5"
                  [alwaysShowThumb]="true"
                  [thick]="settings.settings().useThickSliders"
                  [value]="settings.settings().audioVisualizerFrameRate"
                  (valueChange)="visualizer.selectedFrameRate = $event"
                />
              </div>
            </div>
          </div>

          <!-- Collection Density, Images & Cover Sizes -->
          <div class="dp-section-card">
            <span class="dp-section-title">Collection Layout & Covers</span>
            <dp-toggle-switch label="Use compact track list view" [checked]="settings.settings().useCompactTrackListView" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('useCompactTrackListView', $event)" />
            <dp-toggle-switch label="Use compact year view on albums" [checked]="settings.settings().useCompactYearView" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('useCompactYearView', $event)" />
            <dp-toggle-switch label="Use compact total duration format" [checked]="settings.settings().useCompactTotalDuration" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('useCompactTotalDuration', $event)" />
            <dp-toggle-switch label="Show square artist & playlist images" [checked]="settings.settings().showSquareImages" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showSquareImages', $event)" />
            <dp-toggle-switch label="Show artist images in Artists list" [checked]="settings.settings().showArtistImages" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showArtistImages', $event)" />
            <dp-toggle-switch label="Show artist image as Now Playing background" [checked]="settings.settings().showArtistImagesAsBackground" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showArtistImagesAsBackground', $event)" />

            <div class="dp-slider-row">
              <span class="dp-slider-label">
                Album cover size ({{ settings.settings().albumCoverSize }}px)
              </span>
              <div style="flex-grow: 1; max-width: 260;">
                <dp-slider
                  [min]="80"
                  [max]="220"
                  [step]="10"
                  [alwaysShowThumb]="true"
                  [thick]="settings.settings().useThickSliders"
                  [value]="settings.settings().albumCoverSize"
                  (valueChange)="settings.set('albumCoverSize', $event)"
                />
              </div>
            </div>

            <div class="dp-slider-row">
              <span class="dp-slider-label">
                Playlist cover size ({{ settings.settings().playlistCoverSize }}px)
              </span>
              <div style="flex-grow: 1; max-width: 260;">
                <dp-slider
                  [min]="80"
                  [max]="220"
                  [step]="10"
                  [alwaysShowThumb]="true"
                  [thick]="settings.settings().useThickSliders"
                  [value]="settings.settings().playlistCoverSize"
                  (valueChange)="settings.set('playlistCoverSize', $event)"
                />
              </div>
            </div>
          </div>

          <!-- Now Playing, Rich Lyrics & Cover Player -->
          <div class="dp-section-card">
            <span class="dp-section-title">Now Playing, Rich Lyrics & Cover Player</span>
            <dp-toggle-switch label="Show album title on Now Playing page" [checked]="settings.settings().showAlbumOnNowPlayingPage" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showAlbumOnNowPlayingPage', $event)" />
            <dp-toggle-switch label="Show release year on Now Playing page" [checked]="settings.settings().showYearOnNowPlayingPage" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showYearOnNowPlayingPage', $event)" />
            <dp-toggle-switch label="Keep playback controls always visible on Now Playing" [checked]="settings.settings().keepPlaybackControlsVisibleOnNowPlayingPage" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('keepPlaybackControlsVisibleOnNowPlayingPage', $event)" />
            <dp-toggle-switch label="Enable Rich Lyrics view (synced lyrics)" [checked]="settings.settings().showRichLyrics" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showRichLyrics', $event)" />

            <div class="dp-slider-row">
              <span class="dp-slider-label">
                Rich lyrics lines ({{ settings.settings().richLyricsLineCount }})
              </span>
              <div style="flex-grow: 1; max-width: 260;">
                <dp-slider [min]="1" [max]="5" [step]="1" [alwaysShowThumb]="true" [thick]="settings.settings().useThickSliders" [value]="settings.settings().richLyricsLineCount" (valueChange)="settings.set('richLyricsLineCount', $event)" />
              </div>
            </div>

            <div class="dp-slider-row">
              <span class="dp-slider-label">
                Rich lyrics font scale ({{ settings.settings().richLyricsFontSize }}x)
              </span>
              <div style="flex-grow: 1; max-width: 260;">
                <dp-slider [min]="1" [max]="3" [step]="0.25" [alwaysShowThumb]="true" [thick]="settings.settings().useThickSliders" [value]="settings.settings().richLyricsFontSize" (valueChange)="settings.set('richLyricsFontSize', $event)" />
              </div>
            </div>

            @if (!isWeb) {
              <dp-toggle-switch label="Cover Player: always on top" [checked]="settings.settings().miniPlayerAlwaysOnTop" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('miniPlayerAlwaysOnTop', $event)" />
              <dp-toggle-switch label="Cover Player: lock window position" [checked]="settings.settings().miniPlayerLockPosition" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('miniPlayerLockPosition', $event)" />
            }
            <dp-toggle-switch label="Cover Player: always show song info" [checked]="settings.settings().miniPlayerAlwaysShowSong" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('miniPlayerAlwaysShowSong', $event)" />
          </div>
        </div>
      </div>
    </scroll>
  `,
})
export class AppearanceSettingsComponent {
  readonly settings = inject(SettingsService);
  readonly themes = inject(ThemeTokenService);
  readonly visualizer = inject(AudioVisualizerService);
  readonly fontSizes = DYAD_CONSTANTS.fontSizes;
  readonly isWeb: boolean;

  constructor(
    @Optional() @Inject(DYAD_DESKTOP_WINDOW) private readonly desktopWindow?: IDesktopWindow,
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
  ) {
    this.isWeb = isWebPlatform(desktopWindow);
  }

  setSystemTitleBar(useSystem: boolean): void {
    this.settings.set('useSystemTitleBar', useSystem);
    this.desktopWindow?.setUseSystemTitleBar(useSystem);
  }

  setVisualizerStyle(style: AudioVisualizerStyle): void {
    this.visualizer.selectedStyle = style;
  }

  openThemesFolder(): void {
    const dir = this.themes.themesDirectoryPath;
    if (dir && this.system) {
      void this.system.openPathAsync(dir);
    }
  }
}
