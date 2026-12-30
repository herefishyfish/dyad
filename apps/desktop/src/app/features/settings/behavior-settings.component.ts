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
  DYAD_DESKTOP_WINDOW,
  DYAD_SYSTEM_INTEGRATION,
  IAudioEngine,
  IDesktopWindow,
  ISystemIntegration,
  SettingsService,
  TranslatorService,
} from '@dyad/core';
import {
  DpSliderComponent,
  DpToggleSwitchComponent,
  DpTransparentButtonComponent,
} from '@dyad/ui';
import { isWebPlatform } from '../chrome/runtime-capabilities.util';

export type PlaybackTransitionModeOption = 'standard' | 'gapless' | 'crossfade';

@Component({
  selector: 'dp-behavior-settings',
  standalone: true,
  imports: [DpToggleSwitchComponent, DpSliderComponent, DpTransparentButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <scroll class="dp-page-scroll">
      <div class="dp-page-content">
        <div class="dp-page-column">
          <!-- Language -->
          <div class="dp-section-card">
            <div class="dp-section-header">
              <span class="dp-section-title">Language</span>
              @if (!isWeb) {
                <dp-transparent-button (pressed)="openTranslationsFolder()">Open CustomTranslations folder</dp-transparent-button>
              }
            </div>
            <div style="display: flex; flex-direction: row; flex-wrap: wrap; gap: 6;">
              @for (lang of translator.languages(); track lang.code) {
                <div
                  class="dp-btn dp-chip-btn"
                  [class.dp-chip-btn-soft-active]="translator.currentLanguage().code === lang.code"
                  (tap)="translator.applyLanguage(lang.code)"
                >
                  <span class="dp-chip-text">{{ lang.localizedName }}</span>
                </div>
              }
            </div>
          </div>

          <!-- System Tray -->
          @if (!isWeb) {
            <div class="dp-section-card">
              <span class="dp-section-title">Notification area (System Tray)</span>
              <dp-toggle-switch label="Show Dyad icon in notification area" [checked]="settings.settings().showIconInNotificationArea" [thick]="settings.settings().useThickSliders" (checkedChange)="setShowTray($event)" />
              <dp-toggle-switch label="Minimize to notification area" [checked]="settings.settings().minimizeToNotificationArea" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('minimizeToNotificationArea', $event)" />
              <dp-toggle-switch label="Close to notification area" [checked]="settings.settings().closeToNotificationArea" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('closeToNotificationArea', $event)" />
              <dp-toggle-switch label="Invert notification area icon color" [checked]="settings.settings().invertNotificationAreaIconColor" [thick]="settings.settings().useThickSliders" (checkedChange)="setInvertTrayIcon($event)" />
            </div>
          }

          <!-- Playback & Audio Output -->
          <div class="dp-section-card">
            <span class="dp-section-title">Playback & Audio Output</span>
            <dp-toggle-switch label="Remember playback state after restart" [checked]="settings.settings().rememberPlaybackStateAfterRestart" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('rememberPlaybackStateAfterRestart', $event)" />

            <div style="display: flex; flex-direction: row; align-items: center; gap: 8;">
              <span class="dp-section-subtitle" style="margin-right: 4;">Playback transitions:</span>
              @for (mode of transitionModes; track mode.id) {
                <div
                  class="dp-btn dp-chip-btn"
                  [class.dp-chip-btn-active]="activeTransitionMode() === mode.id"
                  (tap)="setTransitionMode(mode.id)"
                >
                  <span
                    class="dp-chip-text"
                    [class.dp-chip-text-active]="activeTransitionMode() === mode.id"
                  >{{ mode.label }}</span>
                </div>
              }
            </div>

            @if (settings.settings().useCrossfade) {
              <div class="dp-slider-row">
                <span class="dp-slider-label">
                  Crossfade duration ({{ settings.settings().crossfadeDuration }}s)
                </span>
                <div style="flex-grow: 1; max-width: 260;">
                  <dp-slider [min]="1" [max]="12" [step]="1" [alwaysShowThumb]="true" [thick]="settings.settings().useThickSliders" [value]="settings.settings().crossfadeDuration" (valueChange)="settings.set('crossfadeDuration', $event)" />
                </div>
              </div>
            }

            <!-- Output devices -->
            <div style="display: flex; flex-direction: column; gap: 6;">
              <div class="dp-section-header">
                <span class="dp-section-subtitle">Audio output device:</span>
                <dp-transparent-button (pressed)="refreshOutputDevicesAsync()">Refresh devices</dp-transparent-button>
              </div>
              <div style="display: flex; flex-direction: column; gap: 6;">
                @for (dev of outputDevices(); track dev.deviceId) {
                  <div
                    class="dp-btn dp-row-card"
                    [class.dp-row-card-active]="isDeviceSelected(dev)"
                    style="justify-content: flex-start;"
                    (tap)="selectOutputDeviceAsync(dev)"
                  >
                    <span class="dp-type-body-sm" style="color: var(--dp-text-primary);">{{ dev.label }}{{ dev.isDefault ? ' (Default)' : '' }}</span>
                  </div>
                }
              </div>
            </div>
          </div>

          <!-- ReplayGain -->
          <div class="dp-section-card">
            <span class="dp-section-title">ReplayGain</span>
            <dp-toggle-switch label="Enable ReplayGain volume normalization" [checked]="settings.settings().useReplayGainNormalization" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('useReplayGainNormalization', $event)" />

            <div style="display: flex; flex-direction: row; align-items: center; gap: 8;">
              <span class="dp-section-subtitle" style="margin-right: 4;">Mode:</span>
              @for (m of ['track', 'album']; track m) {
                <div
                  class="dp-btn dp-chip-btn"
                  [class.dp-chip-btn-active]="settings.settings().replayGainMode === m"
                  (tap)="settings.set('replayGainMode', m)"
                >
                  <span
                    class="dp-chip-text"
                    [class.dp-chip-text-active]="settings.settings().replayGainMode === m"
                  >{{ m === 'track' ? 'Track' : 'Album' }}</span>
                </div>
              }
            </div>

            <div class="dp-slider-row">
              <span class="dp-slider-label">
                Pre-amp ({{ settings.settings().replayGainPreAmp }} dB)
              </span>
              <div style="flex-grow: 1; max-width: 260;">
                <dp-slider [min]="-15" [max]="15" [step]="0.5" [alwaysShowThumb]="true" [thick]="settings.settings().useThickSliders" [value]="settings.settings().replayGainPreAmp" (valueChange)="settings.set('replayGainPreAmp', $event)" />
              </div>
            </div>

            <dp-toggle-switch label="Prevent clipping using peak tag" [checked]="settings.settings().replayGainPreventClipping" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('replayGainPreventClipping', $event)" />
            <dp-toggle-switch label="Log ReplayGain calculation at track start" [checked]="settings.settings().logReplayGainAtTrackStart" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('logReplayGainAtTrackStart', $event)" />
          </div>

          <!-- Love -->
          <div class="dp-section-card">
            <span class="dp-section-title">Love</span>
            <dp-toggle-switch label="Show love (heart) indicator" [checked]="settings.settings().showLove" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showLove', $event)" />
          </div>

          <!-- Navigation, Artist Splitting & Sort Prefixes -->
          <div class="dp-section-card">
            <span class="dp-section-title">Collection Behavior & Sorting</span>
            <dp-toggle-switch label="Play track on single click" [checked]="settings.settings().playOnSingleClick" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('playOnSingleClick', $event)" />
            <dp-toggle-switch label="Automatically jump to playing song" [checked]="settings.settings().jumpToPlayingSong" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('jumpToPlayingSong', $event)" />
            <dp-toggle-switch label="Remember scroll position between tabs" [checked]="settings.settings().rememberScrollPosition" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('rememberScrollPosition', $event)" />
            <dp-toggle-switch label="Show all folders in collection" [checked]="settings.settings().showAllFoldersInCollection" [thick]="settings.settings().useThickSliders" (checkedChange)="settings.set('showAllFoldersInCollection', $event)" />

            <div style="display: flex; flex-direction: column; gap: 5;">
              <span class="dp-section-subtitle">Artist split separators (bracket format, e.g. [feat.][ft.])</span>
              <input type="text" class="dp-field-input" [value]="settings.settings().artistSplitSeparators" (input)="onTextSetting('artistSplitSeparators', $event)" />
            </div>

            <div style="display: flex; flex-direction: column; gap: 5;">
              <span class="dp-section-subtitle">Artist split exceptions (e.g. [Simon &amp; Garfunkel])</span>
              <input type="text" class="dp-field-input" [value]="settings.settings().artistSplitExceptions" (input)="onTextSetting('artistSplitExceptions', $event)" />
            </div>

            <div style="display: flex; flex-direction: column; gap: 5;">
              <span class="dp-section-subtitle">Sort prefixes to ignore (e.g. [the][le][les][a][and])</span>
              <input type="text" class="dp-field-input" [value]="settings.settings().sortPrefixes" (input)="onTextSetting('sortPrefixes', $event)" />
            </div>
          </div>
        </div>
      </div>
    </scroll>
  `,
})
export class BehaviorSettingsComponent implements OnInit {
  readonly settings = inject(SettingsService);
  readonly translator = inject(TranslatorService);

  readonly outputDevices = signal<AudioOutputDevice[]>([]);

  readonly transitionModes: ReadonlyArray<{ id: PlaybackTransitionModeOption; label: string }> = [
    { id: 'standard', label: 'Standard' },
    { id: 'gapless', label: 'Gapless' },
    { id: 'crossfade', label: 'Crossfade' },
  ];

  readonly isWeb: boolean;

  constructor(
    @Optional() @Inject(DYAD_AUDIO_ENGINE) private readonly audioEngine?: IAudioEngine,
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
    @Optional() @Inject(DYAD_DESKTOP_WINDOW) desktopWindow?: IDesktopWindow,
  ) {
    this.isWeb = isWebPlatform(desktopWindow);
  }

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
}
