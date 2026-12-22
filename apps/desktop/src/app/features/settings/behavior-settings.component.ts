import {
  ChangeDetectionStrategy,
  Component,
  Inject,
  NO_ERRORS_SCHEMA,
  OnInit,
  Optional,
  inject,
  signal,
} from '@angular/core';
import {
  AudioOutputDevice,
  DYAD_AUDIO_ENGINE,
  DYAD_SYSTEM_INTEGRATION,
  IAudioEngine,
  ISystemIntegration,
  RatingBackupService,
  SettingsService,
  TranslatorService,
} from '@dyad/core';
import {
  DpSliderComponent,
  DpToggleSwitchComponent,
  DpTransparentButtonComponent,
} from '@dyad/ui';

export type PlaybackTransitionModeOption = 'standard' | 'gapless' | 'crossfade';

@Component({
  selector: 'dp-behavior-settings',
  standalone: true,
  imports: [DpToggleSwitchComponent, DpSliderComponent, DpTransparentButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <scroll style="flex-grow: 1; padding: 24 32;">
      <div style="display: flex; flex-direction: column; gap: 22; max-width: 760;">
        <!-- Language -->
        <div style="display: flex; flex-direction: column; gap: 10;">
          <div style="display: flex; flex-direction: row; align-items: center; justify-content: space-between;">
            <span style="font-size: 18; font-weight: 600; color: var(--theme-primary-text);">Language</span>
            <dp-transparent-button (pressed)="openTranslationsFolder()">Open CustomTranslations folder</dp-transparent-button>
          </div>
          <div style="display: flex; flex-direction: row; flex-wrap: wrap; gap: 6;">
            @for (lang of translator.languages(); track lang.code) {
              <div
                class="dp-btn"
                style="padding: 5 10; border-radius: 4; border-width: 1;"
                [style.borderColor]="translator.currentLanguage().code === lang.code ? 'var(--theme-accent-color)' : 'var(--theme-button-border)'"
                [style.backgroundColor]="translator.currentLanguage().code === lang.code ? 'var(--theme-selected-item-background)' : 'transparent'"
                (tap)="translator.applyLanguage(lang.code)"
              >
                <span style="font-size: 12; color: var(--theme-primary-text);">{{ lang.localizedName }}</span>
              </div>
            }
          </div>
        </div>

        <div style="height: 1; background-color: var(--theme-settings-separators);"></div>

        <!-- System Tray -->
        <div style="display: flex; flex-direction: column; gap: 8;">
          <span style="font-size: 18; font-weight: 600; color: var(--theme-primary-text);">Notification area (System Tray)</span>
          <dp-toggle-switch label="Show Dyad icon in notification area" [checked]="settings.settings().showIconInNotificationArea" [thick]="settings.settings().useThickSliders" (checkedChange)="setShowTray($event)" />
          <dp-toggle-switch label="Minimize to notification area" [checked]="settings.settings().minimizeToNotificationArea" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('minimizeToNotificationArea', $event)" />
          <dp-toggle-switch label="Close to notification area" [checked]="settings.settings().closeToNotificationArea" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('closeToNotificationArea', $event)" />
          <dp-toggle-switch label="Invert notification area icon color" [checked]="settings.settings().invertNotificationAreaIconColor" [thick]="settings.settings().useThickSliders" (checkedChange)="setInvertTrayIcon($event)" />
        </div>

        <div style="height: 1; background-color: var(--theme-settings-separators);"></div>

        <!-- Playback & Audio Output -->
        <div style="display: flex; flex-direction: column; gap: 10;">
          <span style="font-size: 18; font-weight: 600; color: var(--theme-primary-text);">Playback & Audio Output</span>
          <dp-toggle-switch label="Remember playback state after restart" [checked]="settings.settings().rememberPlaybackStateAfterRestart" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('rememberPlaybackStateAfterRestart', $event)" />

          <div style="display: flex; flex-direction: row; align-items: center; gap: 8;">
            <span style="font-size: 13; color: var(--theme-secondary-text);">Playback transitions:</span>
            @for (mode of transitionModes; track mode.id) {
              <div
                class="dp-btn"
                style="padding: 5 12; border-radius: 4; border-width: 1;"
                [style.borderColor]="activeTransitionMode() === mode.id ? 'var(--theme-accent-color)' : 'var(--theme-button-border)'"
                [style.backgroundColor]="activeTransitionMode() === mode.id ? 'var(--theme-accent-color)' : 'transparent'"
                (tap)="setTransitionMode(mode.id)"
              >
                <span
                  style="font-size: 12;"
                  [style.color]="activeTransitionMode() === mode.id ? 'var(--theme-primary-button-text)' : 'var(--theme-primary-text)'"
                >{{ mode.label }}</span>
              </div>
            }
          </div>

          @if (settings.settings().useCrossfade) {
            <div style="display: flex; flex-direction: row; align-items: center; gap: 12;">
              <span style="font-size: 13; color: var(--theme-secondary-text); width: 170; flex-shrink: 0;">
                Crossfade duration ({{ settings.settings().crossfadeDuration }}s)
              </span>
              <div style="flex-grow: 1; max-width: 260;">
                <dp-slider [min]="1" [max]="12" [step]="1" [alwaysShowThumb]="true" [thick]="settings.settings().useThickSliders" [value]="settings.settings().crossfadeDuration" (valueChange)="settings.set('crossfadeDuration', $event)" />
              </div>
            </div>
          }

          <!-- Output devices -->
          <div style="display: flex; flex-direction: column; gap: 6;">
            <div style="display: flex; flex-direction: row; align-items: center; justify-content: space-between;">
              <span style="font-size: 13; color: var(--theme-secondary-text);">Audio output device:</span>
              <dp-transparent-button (pressed)="refreshOutputDevicesAsync()">Refresh devices</dp-transparent-button>
            </div>
            <div style="display: flex; flex-direction: column; gap: 4;">
              @for (dev of outputDevices(); track dev.deviceId) {
                <div
                  class="dp-btn"
                  style="justify-content: flex-start; padding: 7 12; border-radius: 4; border-width: 1;"
                  [style.borderColor]="isDeviceSelected(dev) ? 'var(--theme-accent-color)' : 'var(--theme-button-border)'"
                  [style.backgroundColor]="isDeviceSelected(dev) ? 'var(--theme-selected-item-background)' : 'transparent'"
                  (tap)="selectOutputDeviceAsync(dev)"
                >
                  <span style="font-size: 12; color: var(--theme-primary-text);">{{ dev.label }}{{ dev.isDefault ? ' (Default)' : '' }}</span>
                </div>
              }
            </div>
          </div>
        </div>

        <div style="height: 1; background-color: var(--theme-settings-separators);"></div>

        <!-- ReplayGain -->
        <div style="display: flex; flex-direction: column; gap: 10;">
          <span style="font-size: 18; font-weight: 600; color: var(--theme-primary-text);">ReplayGain</span>
          <dp-toggle-switch label="Enable ReplayGain volume normalization" [checked]="settings.settings().useReplayGainNormalization" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('useReplayGainNormalization', $event)" />

          <div style="display: flex; flex-direction: row; align-items: center; gap: 8;">
            <span style="font-size: 13; color: var(--theme-secondary-text);">Mode:</span>
            @for (m of ['track', 'album']; track m) {
              <div
                class="dp-btn"
                style="padding: 4 12; border-radius: 4; border-width: 1;"
                [style.borderColor]="settings.settings().replayGainMode === m ? 'var(--theme-accent-color)' : 'var(--theme-button-border)'"
                [style.backgroundColor]="settings.settings().replayGainMode === m ? 'var(--theme-accent-color)' : 'transparent'"
                (tap)="settings.set('replayGainMode', m)"
              >
                <span
                  style="font-size: 12;"
                  [style.color]="settings.settings().replayGainMode === m ? 'var(--theme-primary-button-text)' : 'var(--theme-primary-text)'"
                >{{ m === 'track' ? 'Track' : 'Album' }}</span>
              </div>
            }
          </div>

          <div style="display: flex; flex-direction: row; align-items: center; gap: 12;">
            <span style="font-size: 13; color: var(--theme-secondary-text); width: 170; flex-shrink: 0;">
              Pre-amp ({{ settings.settings().replayGainPreAmp }} dB)
            </span>
            <div style="flex-grow: 1; max-width: 260;">
              <dp-slider [min]="-15" [max]="15" [step]="0.5" [alwaysShowThumb]="true" [thick]="settings.settings().useThickSliders" [value]="settings.settings().replayGainPreAmp" (valueChange)="settings.set('replayGainPreAmp', $event)" />
            </div>
          </div>

          <dp-toggle-switch label="Prevent clipping using peak tag" [checked]="settings.settings().replayGainPreventClipping" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('replayGainPreventClipping', $event)" />
          <dp-toggle-switch label="Log ReplayGain calculation at track start" [checked]="settings.settings().logReplayGainAtTrackStart" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('logReplayGainAtTrackStart', $event)" />
        </div>

        <div style="height: 1; background-color: var(--theme-settings-separators);"></div>

        <!-- Rating & Love -->
        <div style="display: flex; flex-direction: column; gap: 10;">
          <span style="font-size: 18; font-weight: 600; color: var(--theme-primary-text);">Rating & Love</span>
          <dp-toggle-switch label="Show star ratings" [checked]="settings.settings().showRating" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showRating', $event)" />
          <dp-toggle-switch label="Save ratings directly into audio files (POPM/FMPS)" [checked]="settings.settings().saveRatingToAudioFiles" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('saveRatingToAudioFiles', $event)" />
          <dp-toggle-switch label="Show love (heart) indicator" [checked]="settings.settings().showLove" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showLove', $event)" />
          <div style="display: flex; flex-direction: row; gap: 8;">
            <dp-transparent-button (pressed)="backupRatings()">Backup ratings</dp-transparent-button>
            <dp-transparent-button (pressed)="restoreRatings()">Restore ratings</dp-transparent-button>
          </div>
          @if (backupStatus()) {
            <span style="font-size: 12; color: var(--theme-accent-color);">{{ backupStatus() }}</span>
          }
        </div>

        <div style="height: 1; background-color: var(--theme-settings-separators);"></div>

        <!-- Navigation, Artist Splitting & Sort Prefixes -->
        <div style="display: flex; flex-direction: column; gap: 10;">
          <span style="font-size: 18; font-weight: 600; color: var(--theme-primary-text);">Collection Behavior & Sorting</span>
          <dp-toggle-switch label="Play track on single click" [checked]="settings.settings().playOnSingleClick" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('playOnSingleClick', $event)" />
          <dp-toggle-switch label="Automatically jump to playing song" [checked]="settings.settings().jumpToPlayingSong" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('jumpToPlayingSong', $event)" />
          <dp-toggle-switch label="Remember scroll position between tabs" [checked]="settings.settings().rememberScrollPosition" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('rememberScrollPosition', $event)" />
          <dp-toggle-switch label="Show all folders in collection" [checked]="settings.settings().showAllFoldersInCollection" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showAllFoldersInCollection', $event)" />

          <div style="display: flex; flex-direction: column; gap: 4;">
            <span style="font-size: 12; color: var(--theme-secondary-text);">Artist split separators (bracket format, e.g. [feat.][ft.])</span>
            <input type="text" [value]="settings.settings().artistSplitSeparators" (input)="onTextSetting('artistSplitSeparators', $event)" style="height: 32; padding: 0 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text);" />
          </div>

          <div style="display: flex; flex-direction: column; gap: 4;">
            <span style="font-size: 12; color: var(--theme-secondary-text);">Artist split exceptions (e.g. [Simon &amp; Garfunkel])</span>
            <input type="text" [value]="settings.settings().artistSplitExceptions" (input)="onTextSetting('artistSplitExceptions', $event)" style="height: 32; padding: 0 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text);" />
          </div>

          <div style="display: flex; flex-direction: column; gap: 4;">
            <span style="font-size: 12; color: var(--theme-secondary-text);">Sort prefixes to ignore (e.g. [the][le][les][a][and])</span>
            <input type="text" [value]="settings.settings().sortPrefixes" (input)="onTextSetting('sortPrefixes', $event)" style="height: 32; padding: 0 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text);" />
          </div>
        </div>
      </div>
    </scroll>
  `,
})
export class BehaviorSettingsComponent implements OnInit {
  readonly settings = inject(SettingsService);
  readonly translator = inject(TranslatorService);
  private readonly ratingBackup = inject(RatingBackupService, { optional: true });

  readonly outputDevices = signal<AudioOutputDevice[]>([]);
  readonly backupStatus = signal<string>('');

  readonly transitionModes: ReadonlyArray<{ id: PlaybackTransitionModeOption; label: string }> = [
    { id: 'standard', label: 'Standard' },
    { id: 'gapless', label: 'Gapless' },
    { id: 'crossfade', label: 'Crossfade' },
  ];

  constructor(
    @Optional() @Inject(DYAD_AUDIO_ENGINE) private readonly audioEngine?: IAudioEngine,
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
  ) {}

  async ngOnInit(): Promise<void> {
    await this.refreshOutputDevicesAsync();
  }

  activeTransitionMode(): PlaybackTransitionModeOption {
    const s = this.settings.settings();
    if (s.useCrossfade) return 'crossfade';
    if (s.useGaplessPlayback) return 'gapless';
    return 'standard';
  }

  setTransitionMode(mode: PlaybackTransitionModeOption): void {
    this.settings.set('useGaplessPlayback', mode === 'gapless');
    this.settings.set('useCrossfade', mode === 'crossfade');
    this.audioEngine?.setTransitionMode(
      mode === 'standard' ? 'none' : mode,
      this.settings.get('crossfadeDuration'),
    );
  }

  setShowTray(visible: boolean): void {
    this.settings.set('showIconInNotificationArea', visible);
    this.system?.setTrayVisible(visible, this.settings.get('invertNotificationAreaIconColor'));
  }

  setInvertTrayIcon(invert: boolean): void {
    this.settings.set('invertNotificationAreaIconColor', invert);
    this.system?.updateTrayIcon(invert);
  }

  async refreshOutputDevicesAsync(): Promise<void> {
    if (!this.audioEngine) return;
    const list = await this.audioEngine.getOutputDevicesAsync();
    this.outputDevices.set(list);
  }

  isDeviceSelected(dev: AudioOutputDevice): boolean {
    const preferred = this.settings.get('preferredAudioOutputDeviceId');
    return preferred ? dev.deviceId === preferred : dev.isDefault;
  }

  async selectOutputDeviceAsync(dev: AudioOutputDevice): Promise<void> {
    this.settings.set('preferredAudioOutputDeviceId', dev.isDefault ? '' : dev.deviceId);
    await this.audioEngine?.setOutputDeviceAsync(dev.deviceId);
  }

  onTextSetting(key: 'artistSplitSeparators' | 'artistSplitExceptions' | 'sortPrefixes', event: any): void {
    const val = String(event?.target?.value ?? event?.object?.value ?? '');
    this.settings.set(key, val);
  }

  openTranslationsFolder(): void {
    const dir = this.translator.customTranslationsDirectoryPath;
    if (dir && this.system) {
      void this.system.openPathAsync(dir);
    }
  }

  backupRatings(): void {
    const count = this.ratingBackup?.backupRatings() ?? 0;
    this.backupStatus.set(`Backed up ${count} rated/loved tracks.`);
  }

  restoreRatings(): void {
    const count = this.ratingBackup?.restoreRatings() ?? 0;
    this.backupStatus.set(`Restored ${count} track ratings.`);
  }
}
