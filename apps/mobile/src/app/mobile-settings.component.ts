import { ChangeDetectionStrategy, Component, NO_ERRORS_SCHEMA, inject, signal } from '@angular/core';
import { DpIconComponent } from '@dyad/ui';
import { MobileAppStateService } from './mobile-app-state.service';
import { pickAndroidFolderAsync } from './mobile-folder-picker';
import { animateRowTap, animateTapBounce } from './mobile-motion';

@Component({
  selector: 'dp-mobile-settings',
  standalone: true,
  imports: [DpIconComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <scroll class="m-scroll-fill">
      <div class="m-settings-inner">
        <!-- Appearance / 12 Built-in Themes -->
        <span class="m-settings-section-label" [style.color]="state.mutedText()">APPEARANCE</span>
        <div
          class="m-card"
          [style.backgroundColor]="state.surface2()"
          [style.borderColor]="state.borderColor()"
        >
          <span class="m-card-heading" [style.color]="state.primaryText()">Theme · {{ state.appearance.selectedTheme().name }}</span>
          <div class="m-theme-grid">
            @for (theme of state.appearance.themes(); track theme.name) {
              <div
                class="dp-btn m-theme-chip"
                [style.backgroundColor]="state.appearance.selectedTheme().name === theme.name ? state.accentSubtle() : 'transparent'"
                [style.borderColor]="state.appearance.selectedTheme().name === theme.name ? theme.coreColors.accentColor : state.borderDefault()"
                (tap)="selectTheme(theme.name, $event)"
              >
                <div class="m-theme-swatch" [style.backgroundColor]="theme.coreColors.accentColor"></div>
                <span
                  class="m-theme-name"
                  [style.color]="state.appearance.selectedTheme().name === theme.name ? state.accentColor() : state.primaryText()"
                >{{ theme.name }}</span>
              </div>
            }
          </div>

          <div class="m-hairline" [style.backgroundColor]="state.borderColor()"></div>

          <div class="m-toggle-list">
            <div class="m-switch-row">
              <span class="m-switch-label" [style.color]="state.primaryText()">Follow system dark/light theme</span>
              <M3Switch
                class="m-switch-control"
                [checked]="state.settings.settings().followSystemTheme"
                [activeTrackColor]="state.accentColor()"
                color="#ffffff"
                (checkedChange)="onFollowSystemThemeChange($event)"
              />
            </div>

            <div class="m-switch-row">
              <span
                class="m-switch-label"
                [style.color]="state.settings.settings().followSystemTheme ? state.mutedText() : state.primaryText()"
              >Use light background</span>
              <M3Switch
                class="m-switch-control"
                [checked]="state.settings.settings().useLightBackgroundTheme"
                [isEnabled]="!state.settings.settings().followSystemTheme"
                [activeTrackColor]="state.accentColor()"
                color="#ffffff"
                (checkedChange)="onLightBackgroundChange($event)"
              />
            </div>

            <div class="m-switch-row">
              <span class="m-switch-label" [style.color]="state.primaryText()">Wave playback progress bar</span>
              <M3Switch
                class="m-switch-control"
                [checked]="state.useWaveScrubber()"
                [activeTrackColor]="state.accentColor()"
                color="#ffffff"
                (checkedChange)="onWaveScrubberChange($event)"
              />
            </div>
          </div>
        </div>

        <!-- Audio & Equalizer -->
        <span class="m-settings-section-label" [style.color]="state.mutedText()">AUDIO &amp; PLAYBACK</span>
        <div
          class="m-card"
          [style.backgroundColor]="state.surface2()"
          [style.borderColor]="state.borderColor()"
        >
          <div class="dp-btn m-action-row" (tap)="openEqualizer($event)">
            <dp-icon name="las la-sliders-h" [size]="20" [color]="state.accentColor()" />
            <div class="m-track-info">
              <span class="m-row-title" [style.color]="state.primaryText()">10-Band Equalizer</span>
              <span class="m-row-sub" [style.color]="state.secondaryText()">
                {{ state.equalizer.isEnabled() ? 'Enabled · ' + state.equalizer.selectedPresetId() : 'Disabled' }}
              </span>
            </div>
            <dp-icon name="las la-angle-right" [size]="16" [color]="state.mutedText()" />
          </div>

          <div class="m-hairline" [style.backgroundColor]="state.borderColor()"></div>

          <div class="m-toggle-list">
            <div class="m-switch-row">
              <span class="m-switch-label" [style.color]="state.primaryText()">Gapless playback</span>
              <M3Switch
                class="m-switch-control"
                [checked]="state.settings.settings().useGaplessPlayback"
                [activeTrackColor]="state.accentColor()"
                color="#ffffff"
                (checkedChange)="onGaplessChange($event)"
              />
            </div>

            <div class="m-switch-row">
              <span class="m-switch-label" [style.color]="state.primaryText()">Crossfade between tracks</span>
              <M3Switch
                class="m-switch-control"
                [checked]="state.settings.settings().useCrossfade"
                [activeTrackColor]="state.accentColor()"
                color="#ffffff"
                (checkedChange)="onCrossfadeChange($event)"
              />
            </div>

            <div class="m-crossfade-row">
              <span class="m-row-sub" [style.color]="state.secondaryText()">Crossfade duration</span>
              <div class="m-crossfade-pills">
                @for (sec of crossfadeDurations; track sec) {
                  <div
                    class="dp-btn m-lang-pill"
                    [style.backgroundColor]="state.settings.settings().useCrossfade && state.settings.settings().crossfadeDuration === sec ? state.accentColor() : 'transparent'"
                    [style.borderColor]="state.settings.settings().crossfadeDuration === sec ? state.accentColor() : state.borderDefault()"
                    (tap)="selectCrossfadeDuration(sec, $event)"
                  >
                    <span
                      class="m-lang-text"
                      [style.color]="state.settings.settings().useCrossfade && state.settings.settings().crossfadeDuration === sec ? state.primaryButtonText() : state.primaryText()"
                    >{{ sec }}s</span>
                  </div>
                }
              </div>
            </div>

            <div class="m-switch-row">
              <span class="m-switch-label" [style.color]="state.primaryText()">ReplayGain volume normalization</span>
              <M3Switch
                class="m-switch-control"
                [checked]="state.settings.settings().useReplayGainNormalization"
                [activeTrackColor]="state.accentColor()"
                color="#ffffff"
                (checkedChange)="onReplayGainChange($event)"
              />
            </div>
          </div>
        </div>

        <!-- Language Selector -->
        <span class="m-settings-section-label" [style.color]="state.mutedText()">LANGUAGE · {{ state.translator.currentLanguage().localizedName }}</span>
        <div
          class="m-card"
          [style.backgroundColor]="state.surface2()"
          [style.borderColor]="state.borderColor()"
        >
          <div class="m-lang-wrap">
            @for (lang of state.translator.languages(); track lang.code) {
              <div
                class="dp-btn m-lang-pill"
                [style.backgroundColor]="state.translator.currentLanguage().code === lang.code ? state.accentColor() : 'transparent'"
                [style.borderColor]="state.translator.currentLanguage().code === lang.code ? state.accentColor() : state.borderDefault()"
                (tap)="selectLanguage(lang.code, $event)"
              >
                <span
                  class="m-lang-text"
                  [style.color]="state.translator.currentLanguage().code === lang.code ? state.primaryButtonText() : state.primaryText()"
                >{{ lang.localizedName }}</span>
              </div>
            }
          </div>
        </div>

        <!-- Library & Storage -->
        <span class="m-settings-section-label" [style.color]="state.mutedText()">LIBRARY</span>
        <div
          class="m-card"
          [style.backgroundColor]="state.surface2()"
          [style.borderColor]="state.borderColor()"
        >
          <span class="m-row-sub" [style.color]="state.secondaryText()">
            {{ state.tracks().length }} tracks · {{ state.albums().length }} albums · {{ state.artists().length }} artists
          </span>

          <!-- Watched Music Folders -->
          <span class="m-card-heading" [style.color]="state.primaryText()">Watched Folders ({{ state.watchedFolders().length }})</span>
          <div class="m-folder-list">
            @for (folder of state.watchedFolders(); track folder.folderId) {
              <div
                class="m-folder-row"
                [style.backgroundColor]="state.surface1()"
                [style.borderColor]="state.borderColor()"
              >
                <dp-icon name="las la-folder" [size]="16" [color]="state.accentColor()" />
                <span class="m-folder-path" [style.color]="state.primaryText()">{{ folder.path }}</span>
                @if (state.watchedFolders().length > 1) {
                  <div class="dp-btn m-folder-remove-btn" (tap)="removeFolder(folder.folderId, $event)">
                    <dp-icon name="las la-times" [size]="14" [color]="state.secondaryText()" />
                  </div>
                }
              </div>
            }
          </div>

          <div class="m-folder-input-row">
            <input
              class="m-text-input"
              type="text"
              placeholder="/storage/emulated/0/Download"
              [style.backgroundColor]="state.searchBoxBg()"
              [style.color]="state.primaryText()"
              [style.borderColor]="state.borderDefault()"
              [value]="customFolderPath()"
              (input)="onCustomFolderInput($event)"
            />
            <M3Button
              class="m-quick-m3-btn"
              variant="flat"
              text="Add"
              textTransform="none"
              [backgroundColor]="state.accentColor()"
              [color]="state.primaryButtonText()"
              (tap)="addCustomFolder()"
            />
          </div>

          <div class="m-drill-actions">
            <M3Button
              class="m-drill-m3-btn"
              variant="outline"
              text="Pick Folder"
              textTransform="none"
              [backgroundColor]="state.secondaryButtonBg()"
              [borderColor]="state.borderDefault()"
              borderWidth="1"
              [color]="state.primaryText()"
              (tap)="pickFolder()"
            />
            <M3Button
              class="m-drill-m3-btn"
              variant="flat"
              textTransform="none"
              [text]="state.indexer.isIndexing() ? 'Scanning...' : 'Scan Library'"
              [isEnabled]="!state.indexer.isIndexing()"
              [backgroundColor]="state.accentColor()"
              [color]="state.primaryButtonText()"
              (tap)="state.scanLibraryAsync(true)"
            />
          </div>
        </div>

        <!-- Runtime Info -->
        <span class="m-settings-section-label" [style.color]="state.mutedText()">RUNTIME</span>
        <div
          class="m-card"
          [style.backgroundColor]="state.surface2()"
          [style.borderColor]="state.borderColor()"
        >
          <span class="m-row-title" [style.color]="state.primaryText()">{{ state.runtimeSummary }}</span>
          <span class="m-row-sub" [style.color]="state.secondaryText()">Shared Rust audio · SQLite · lofty · image engine</span>
        </div>
      </div>
    </scroll>
  `,
})
export class MobileSettingsComponent {
  readonly state = inject(MobileAppStateService);
  readonly crossfadeDurations: readonly number[] = [2, 5, 8];
  readonly customFolderPath = signal<string>('');

  selectTheme(name: string, event?: unknown): void {
    animateTapBounce(event);
    this.state.appearance.selectThemeByName(name);
  }

  selectLanguage(code: string, event?: unknown): void {
    animateTapBounce(event);
    this.state.translator.applyLanguage(code);
  }

  openEqualizer(event?: unknown): void {
    animateRowTap(event);
    this.state.equalizerOpen.set(true);
  }

  onFollowSystemThemeChange(args: any): void {
    const next = Boolean(args?.value);
    if (next !== this.state.settings.settings().followSystemTheme) {
      this.state.appearance.setFollowSystemTheme(next);
    }
  }

  onLightBackgroundChange(args: any): void {
    const next = Boolean(args?.value);
    if (next !== this.state.settings.settings().useLightBackgroundTheme) {
      this.state.appearance.setUseLightBackgroundTheme(next);
    }
  }

  onWaveScrubberChange(args: any): void {
    const next = Boolean(args?.value);
    if (next !== this.state.useWaveScrubber()) {
      this.state.useWaveScrubber.set(next);
    }
  }

  onGaplessChange(args: any): void {
    const next = Boolean(args?.value);
    if (next !== this.state.settings.settings().useGaplessPlayback) {
      this.state.settings.set('useGaplessPlayback', next);
      if (next && this.state.settings.settings().useCrossfade) {
        this.state.settings.set('useCrossfade', false);
      }
      this.state.playback.syncTransitionMode();
    }
  }

  onCrossfadeChange(args: any): void {
    const next = Boolean(args?.value);
    if (next !== this.state.settings.settings().useCrossfade) {
      this.state.settings.set('useCrossfade', next);
      if (next && this.state.settings.settings().useGaplessPlayback) {
        this.state.settings.set('useGaplessPlayback', false);
      }
      this.state.playback.syncTransitionMode();
    }
  }

  selectCrossfadeDuration(seconds: number, event?: unknown): void {
    animateTapBounce(event);
    this.state.settings.set('crossfadeDuration', seconds);
    if (!this.state.settings.settings().useCrossfade) {
      this.state.settings.set('useCrossfade', true);
    }
    if (this.state.settings.settings().useGaplessPlayback) {
      this.state.settings.set('useGaplessPlayback', false);
    }
    this.state.playback.syncTransitionMode();
  }

  onCustomFolderInput(event: any): void {
    const val = event?.target?.value ?? event?.object?.value ?? event?.value ?? '';
    this.customFolderPath.set(String(val));
  }

  async addCustomFolder(): Promise<void> {
    const path = this.customFolderPath().trim();
    if (!path) return;
    const added = await this.state.addWatchedFolderAsync(path);
    if (added) {
      this.customFolderPath.set('');
    }
  }

  async removeFolder(folderId: number, event?: unknown): Promise<void> {
    animateTapBounce(event);
    await this.state.removeWatchedFolderAsync(folderId);
  }

  async pickFolder(): Promise<void> {
    const res = await pickAndroidFolderAsync();
    if (res.status === 'selected') {
      await this.state.addWatchedFolderAsync(res.path);
    } else if (res.status === 'unsupported') {
      await this.state.showToastAsync('Enter a folder path like /storage/emulated/0/Download', {
        icon: 'las la-folder',
        severity: 'info',
        autoDismissMs: 3000,
      });
    }
  }

  onReplayGainChange(args: any): void {
    const next = Boolean(args?.value);
    if (next !== this.state.settings.settings().useReplayGainNormalization) {
      this.state.settings.set('useReplayGainNormalization', next);
    }
  }
}
