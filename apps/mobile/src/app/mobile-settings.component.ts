import { ChangeDetectionStrategy, Component, NO_ERRORS_SCHEMA, inject } from '@angular/core';
import { DpIconComponent } from '@dyad/ui';
import { MobileAppStateService } from './mobile-app-state.service';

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
        <span class="m-section-label" [style.color]="state.secondaryText()">APPEARANCE</span>
        <div class="m-card" [style.backgroundColor]="state.cardBg()" [style.borderColor]="state.borderColor()">
          <span class="m-card-heading" [style.color]="state.primaryText()">Theme ({{ state.appearance.selectedTheme().name }})</span>
          <div class="m-theme-grid">
            @for (theme of state.appearance.themes(); track theme.name) {
              <div
                class="dp-btn m-theme-chip"
                [style.borderColor]="state.appearance.selectedTheme().name === theme.name ? theme.coreColors.accentColor : state.borderColor()"
                (tap)="state.appearance.selectThemeByName(theme.name)"
              >
                <div class="m-theme-swatch" [style.backgroundColor]="theme.coreColors.accentColor"></div>
                <span class="m-theme-name" [style.color]="state.primaryText()">{{ theme.name }}</span>
              </div>
            }
          </div>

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
                [style.color]="state.settings.settings().followSystemTheme ? state.secondaryText() : state.primaryText()"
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
        <span class="m-section-label" [style.color]="state.secondaryText()">AUDIO &amp; PLAYBACK</span>
        <div class="m-card" [style.backgroundColor]="state.cardBg()" [style.borderColor]="state.borderColor()">
          <div class="dp-btn m-action-row" (tap)="state.equalizerOpen.set(true)">
            <dp-icon name="las la-sliders-h" [size]="20" [color]="state.accentColor()" />
            <div class="m-track-info">
              <span class="m-row-title" [style.color]="state.primaryText()">10-Band Equalizer</span>
              <span class="m-row-sub" [style.color]="state.secondaryText()">
                {{ state.equalizer.isEnabled() ? 'Enabled · ' + state.equalizer.selectedPresetId() : 'Disabled' }}
              </span>
            </div>
            <dp-icon name="las la-angle-right" [size]="16" [color]="state.secondaryText()" />
          </div>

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
        <span class="m-section-label" [style.color]="state.secondaryText()">LANGUAGE ({{ state.translator.currentLanguage().localizedName }})</span>
        <div class="m-card" [style.backgroundColor]="state.cardBg()" [style.borderColor]="state.borderColor()">
          <div class="m-lang-wrap">
            @for (lang of state.translator.languages(); track lang.code) {
              <div
                class="dp-btn m-lang-pill"
                [style.backgroundColor]="state.translator.currentLanguage().code === lang.code ? state.accentColor() : 'transparent'"
                [style.borderColor]="state.borderColor()"
                (tap)="state.translator.applyLanguage(lang.code)"
              >
                <span
                  class="m-lang-text"
                  [style.color]="state.translator.currentLanguage().code === lang.code ? '#ffffff' : state.primaryText()"
                >{{ lang.localizedName }}</span>
              </div>
            }
          </div>
        </div>

        <!-- Library & Storage -->
        <span class="m-section-label" [style.color]="state.secondaryText()">LIBRARY</span>
        <div class="m-card" [style.backgroundColor]="state.cardBg()" [style.borderColor]="state.borderColor()">
          <span class="m-row-sub" [style.color]="state.secondaryText()">
            {{ state.tracks().length }} tracks · {{ state.albums().length }} albums · {{ state.artists().length }} artists
          </span>
          <M3Button
            class="m-scan-m3-btn"
            variant="flat"
            textTransform="none"
            [text]="state.indexer.isIndexing() ? 'Scanning Library...' : 'Scan Device Music Folder'"
            [isEnabled]="!state.indexer.isIndexing()"
            [backgroundColor]="state.accentColor()"
            color="#ffffff"
            (tap)="state.scanLibraryAsync(true)"
          />
        </div>

        <!-- Runtime Info -->
        <span class="m-section-label" [style.color]="state.secondaryText()">RUNTIME</span>
        <div class="m-card" [style.backgroundColor]="state.cardBg()" [style.borderColor]="state.borderColor()">
          <span class="m-row-title" [style.color]="state.primaryText()">{{ state.runtimeSummary }}</span>
          <span class="m-row-sub" [style.color]="state.secondaryText()">Shared Rust audio · SQLite · lofty · image engine</span>
        </div>
      </div>
    </scroll>
  `,
})
export class MobileSettingsComponent {
  readonly state = inject(MobileAppStateService);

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
      this.state.playback.syncTransitionMode();
    }
  }

  onReplayGainChange(args: any): void {
    const next = Boolean(args?.value);
    if (next !== this.state.settings.settings().useReplayGainNormalization) {
      this.state.settings.set('useReplayGainNormalization', next);
    }
  }
}
