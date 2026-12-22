import { ChangeDetectionStrategy, Component, NO_ERRORS_SCHEMA, inject } from '@angular/core';
import {
  DpAccentButtonComponent,
  DpIconComponent,
  DpToggleSwitchComponent,
} from '@dyad/ui';
import { MobileAppStateService } from './mobile-app-state.service';

@Component({
  selector: 'dp-mobile-settings',
  standalone: true,
  imports: [DpIconComponent, DpAccentButtonComponent, DpToggleSwitchComponent],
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
            <dp-toggle-switch
              label="Follow system dark/light theme"
              [checked]="state.settings.settings().followSystemTheme"
              (checkedChange)="state.appearance.setFollowSystemTheme($event)"
            />
            <dp-toggle-switch
              label="Use light background"
              [checked]="state.settings.settings().useLightBackgroundTheme"
              [disabled]="state.settings.settings().followSystemTheme"
              (checkedChange)="state.appearance.setUseLightBackgroundTheme($event)"
            />
            <dp-toggle-switch
              label="Wave playback progress bar"
              [checked]="state.settings.settings().showWaveProgress"
              (checkedChange)="state.settings.set('showWaveProgress', $event)"
            />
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
            <dp-toggle-switch
              label="Gapless playback"
              [checked]="state.settings.settings().useGaplessPlayback"
              (checkedChange)="setGapless($event)"
            />
            <dp-toggle-switch
              label="ReplayGain volume normalization"
              [checked]="state.settings.settings().useReplayGainNormalization"
              (checkedChange)="state.settings.set('useReplayGainNormalization', $event)"
            />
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
          <dp-accent-button
            [disabled]="state.indexer.isIndexing()"
            (pressed)="state.scanLibraryAsync(true)"
          >{{ state.indexer.isIndexing() ? 'Scanning Library...' : 'Scan Device Music Folder' }}</dp-accent-button>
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

  setGapless(enabled: boolean): void {
    this.state.settings.set('useGaplessPlayback', enabled);
    this.state.playback.syncTransitionMode();
  }
}
