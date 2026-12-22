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

@Component({
  selector: 'dp-appearance-settings',
  standalone: true,
  imports: [DpToggleSwitchComponent, DpSliderComponent, DpTransparentButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <scroll style="flex-grow: 1; padding: 24 32;">
      <div style="display: flex; flex-direction: column; gap: 22; max-width: 760;">
        <!-- Themes -->
        <div style="display: flex; flex-direction: column; gap: 10;">
          <div style="display: flex; flex-direction: row; align-items: center; justify-content: space-between;">
            <span style="font-size: 18; font-weight: 600; color: var(--theme-primary-text);">Theme</span>
            <div style="display: flex; flex-direction: row; gap: 8;">
              <dp-transparent-button (pressed)="themes.refreshThemes()">Refresh themes</dp-transparent-button>
              <dp-transparent-button (pressed)="openThemesFolder()">Open themes folder</dp-transparent-button>
            </div>
          </div>

          <div style="display: flex; flex-direction: row; flex-wrap: wrap; gap: 8;">
            @for (theme of themes.themes(); track theme.name) {
              <div
                class="dp-btn"
                style="display: flex; flex-direction: column; align-items: center; gap: 6; width: 92; padding: 8; border-radius: 6; border-width: 2; background-color: transparent;"
                [style.borderColor]="themes.selectedTheme().name === theme.name ? 'var(--theme-accent-color)' : 'var(--theme-button-border)'"
                (tap)="themes.selectThemeByName(theme.name)"
              >
                <div style="display: flex; flex-direction: row; width: 60; height: 22; border-radius: 4; overflow: hidden;">
                  <div style="flex-grow: 1; height: 22;" [style.backgroundColor]="theme.coreColors.primaryColor"></div>
                  <div style="flex-grow: 1; height: 22;" [style.backgroundColor]="theme.coreColors.accentColor"></div>
                  <div style="flex-grow: 1; height: 22;" [style.backgroundColor]="theme.coreColors.secondaryColor"></div>
                </div>
                <span style="font-size: 11; color: var(--theme-primary-text);">{{ theme.name }}</span>
              </div>
            }
          </div>

          <dp-toggle-switch
            label="Follow Windows dark/light theme"
            [checked]="settings.settings().followSystemTheme"
            [thick]="settings.settings().useThickSliders"
            (checkedChange)="themes.setFollowSystemTheme($event)"
          />
          <dp-toggle-switch
            label="Use light background theme"
            [disabled]="settings.settings().followSystemTheme"
            [checked]="settings.settings().useLightBackgroundTheme"
            [thick]="settings.settings().useThickSliders"
            (checkedChange)="themes.setUseLightBackgroundTheme($event)"
          />
          <dp-toggle-switch
            label="Follow Windows accent color"
            [checked]="settings.settings().followSystemColor"
            [thick]="settings.settings().useThickSliders"
            (checkedChange)="themes.setFollowSystemColor($event)"
          />
          <dp-toggle-switch
            label="Follow album cover accent color"
            [checked]="settings.settings().followAlbumCoverColor"
            [thick]="settings.settings().useThickSliders"
            (checkedChange)="themes.setFollowAlbumCoverColor($event)"
          />
        </div>

        <div style="height: 1; background-color: var(--theme-settings-separators);"></div>

        <!-- Typography & Window -->
        <div style="display: flex; flex-direction: column; gap: 10;">
          <span style="font-size: 18; font-weight: 600; color: var(--theme-primary-text);">Titlebar & Font size</span>
          <div style="display: flex; flex-direction: row; align-items: center; gap: 10;">
            <span style="font-size: 13; color: var(--theme-secondary-text);">Font size:</span>
            @for (sz of fontSizes; track sz) {
              <div
                class="dp-btn"
                style="padding: 5 12; border-radius: 4; border-width: 1;"
                [style.borderColor]="settings.settings().fontSize === sz ? 'var(--theme-accent-color)' : 'var(--theme-button-border)'"
                [style.backgroundColor]="settings.settings().fontSize === sz ? 'var(--theme-accent-color)' : 'transparent'"
                (tap)="themes.setFontSize(sz)"
              >
                <span
                  style="font-size: 12;"
                  [style.color]="settings.settings().fontSize === sz ? 'var(--theme-primary-button-text)' : 'var(--theme-primary-text)'"
                >{{ sz }}px</span>
              </div>
            }
          </div>

          <dp-toggle-switch
            label="Use system titlebar (restart or window refresh may be required)"
            [checked]="settings.settings().useSystemTitleBar"
            [thick]="settings.settings().useThickSliders"
            (checkedChange)="setSystemTitleBar($event)"
          />
        </div>

        <div style="height: 1; background-color: var(--theme-settings-separators);"></div>

        <!-- Collection tabs visibility -->
        <div style="display: flex; flex-direction: column; gap: 8;">
          <span style="font-size: 18; font-weight: 600; color: var(--theme-primary-text);">Collection pages</span>
          <dp-toggle-switch label="Show Artists page" [checked]="settings.settings().showArtistsPage" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showArtistsPage', $event)" />
          <dp-toggle-switch label="Show Genres page" [checked]="settings.settings().showGenresPage" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showGenresPage', $event)" />
          <dp-toggle-switch label="Show Albums page" [checked]="settings.settings().showAlbumsPage" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showAlbumsPage', $event)" />
          <dp-toggle-switch label="Show Tracks page" [checked]="settings.settings().showTracksPage" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showTracksPage', $event)" />
          <dp-toggle-switch label="Show Playlists page" [checked]="settings.settings().showPlaylistsPage" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showPlaylistsPage', $event)" />
          <dp-toggle-switch label="Show Folders page" [checked]="settings.settings().showFoldersPage" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showFoldersPage', $event)" />
        </div>

        <div style="height: 1; background-color: var(--theme-settings-separators);"></div>

        <!-- Sliders, Progress & Visualizer -->
        <div style="display: flex; flex-direction: column; gap: 10;">
          <span style="font-size: 18; font-weight: 600; color: var(--theme-primary-text);">Playback UI & Visualizer</span>
          <dp-toggle-switch label="Show animated wave progress bar" [checked]="settings.settings().showWaveProgress" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showWaveProgress', $event)" />
          <dp-toggle-switch label="Smooth playback progress updates" [checked]="settings.settings().smoothPlaybackProgress" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('smoothPlaybackProgress', $event)" />
          <dp-toggle-switch label="Use thick sliders and switches" [checked]="settings.settings().useThickSliders" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('useThickSliders', $event)" />
          <dp-toggle-switch label="Show stop button in playback controls" [checked]="settings.settings().showStopButton" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showStopButton', $event)" />
          <dp-toggle-switch label="Show audio visualizer" [checked]="settings.settings().showAudioVisualizer" [thick]="settings.settings().useThickSliders" (checkedChange)="visualizer.showAudioVisualizer = $event" />

          <div style="display: flex; flex-direction: row; align-items: center; gap: 8;">
            <span style="font-size: 13; color: var(--theme-secondary-text);">Visualizer style:</span>
            @for (st of visualizer.styles; track st) {
              <div
                class="dp-btn"
                style="padding: 4 12; border-radius: 4; border-width: 1;"
                [style.borderColor]="visualizer.selectedStyle === st ? 'var(--theme-accent-color)' : 'var(--theme-button-border)'"
                [style.backgroundColor]="visualizer.selectedStyle === st ? 'var(--theme-accent-color)' : 'transparent'"
                (tap)="setVisualizerStyle(st)"
              >
                <span
                  style="font-size: 12;"
                  [style.color]="visualizer.selectedStyle === st ? 'var(--theme-primary-button-text)' : 'var(--theme-primary-text)'"
                >{{ st }}</span>
              </div>
            }
          </div>

          <div style="display: flex; flex-direction: row; align-items: center; gap: 12;">
            <span style="font-size: 13; color: var(--theme-secondary-text); width: 170; flex-shrink: 0;">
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

        <div style="height: 1; background-color: var(--theme-settings-separators);"></div>

        <!-- Collection Density, Images & Cover Sizes -->
        <div style="display: flex; flex-direction: column; gap: 10;">
          <span style="font-size: 18; font-weight: 600; color: var(--theme-primary-text);">Collection Layout & Covers</span>
          <dp-toggle-switch label="Use compact track list view" [checked]="settings.settings().useCompactTrackListView" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('useCompactTrackListView', $event)" />
          <dp-toggle-switch label="Use compact year view on albums" [checked]="settings.settings().useCompactYearView" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('useCompactYearView', $event)" />
          <dp-toggle-switch label="Use compact total duration format" [checked]="settings.settings().useCompactTotalDuration" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('useCompactTotalDuration', $event)" />
          <dp-toggle-switch label="Show square artist & playlist images" [checked]="settings.settings().showSquareImages" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showSquareImages', $event)" />
          <dp-toggle-switch label="Show artist images in Artists list" [checked]="settings.settings().showArtistImages" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showArtistImages', $event)" />
          <dp-toggle-switch label="Show artist image as Now Playing background" [checked]="settings.settings().showArtistImagesAsBackground" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showArtistImagesAsBackground', $event)" />

          <div style="display: flex; flex-direction: row; align-items: center; gap: 12;">
            <span style="font-size: 13; color: var(--theme-secondary-text); width: 170; flex-shrink: 0;">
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

          <div style="display: flex; flex-direction: row; align-items: center; gap: 12;">
            <span style="font-size: 13; color: var(--theme-secondary-text); width: 170; flex-shrink: 0;">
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

        <div style="height: 1; background-color: var(--theme-settings-separators);"></div>

        <!-- Now Playing, Rich Lyrics & Cover Player -->
        <div style="display: flex; flex-direction: column; gap: 10;">
          <span style="font-size: 18; font-weight: 600; color: var(--theme-primary-text);">Now Playing, Rich Lyrics & Cover Player</span>
          <dp-toggle-switch label="Show album title on Now Playing page" [checked]="settings.settings().showAlbumOnNowPlayingPage" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showAlbumOnNowPlayingPage', $event)" />
          <dp-toggle-switch label="Show release year on Now Playing page" [checked]="settings.settings().showYearOnNowPlayingPage" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showYearOnNowPlayingPage', $event)" />
          <dp-toggle-switch label="Keep playback controls always visible on Now Playing" [checked]="settings.settings().keepPlaybackControlsVisibleOnNowPlayingPage" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('keepPlaybackControlsVisibleOnNowPlayingPage', $event)" />
          <dp-toggle-switch label="Enable Rich Lyrics view (synced lyrics)" [checked]="settings.settings().showRichLyrics" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showRichLyrics', $event)" />

          <div style="display: flex; flex-direction: row; align-items: center; gap: 12;">
            <span style="font-size: 13; color: var(--theme-secondary-text); width: 170; flex-shrink: 0;">
              Rich lyrics lines ({{ settings.settings().richLyricsLineCount }})
            </span>
            <div style="flex-grow: 1; max-width: 260;">
              <dp-slider [min]="1" [max]="5" [step]="1" [alwaysShowThumb]="true" [thick]="settings.settings().useThickSliders" [value]="settings.settings().richLyricsLineCount" (valueChange)="settings.set('richLyricsLineCount', $event)" />
            </div>
          </div>

          <div style="display: flex; flex-direction: row; align-items: center; gap: 12;">
            <span style="font-size: 13; color: var(--theme-secondary-text); width: 170; flex-shrink: 0;">
              Rich lyrics font scale ({{ settings.settings().richLyricsFontSize }}x)
            </span>
            <div style="flex-grow: 1; max-width: 260;">
              <dp-slider [min]="1" [max]="3" [step]="0.25" [alwaysShowThumb]="true" [thick]="settings.settings().useThickSliders" [value]="settings.settings().richLyricsFontSize" (valueChange)="settings.set('richLyricsFontSize', $event)" />
            </div>
          </div>

          <dp-toggle-switch label="Cover Player: always on top" [checked]="settings.settings().miniPlayerAlwaysOnTop" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('miniPlayerAlwaysOnTop', $event)" />
          <dp-toggle-switch label="Cover Player: lock window position" [checked]="settings.settings().miniPlayerLockPosition" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('miniPlayerLockPosition', $event)" />
          <dp-toggle-switch label="Cover Player: always show song info" [checked]="settings.settings().miniPlayerAlwaysShowSong" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('miniPlayerAlwaysShowSong', $event)" />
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

  constructor(
    @Optional() @Inject(DYAD_DESKTOP_WINDOW) private readonly desktopWindow?: IDesktopWindow,
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
  ) {}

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
