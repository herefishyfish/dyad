import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Inject,
  Input,
  NO_ERRORS_SCHEMA,
  OnDestroy,
  Optional,
  ViewChild,
  ViewEncapsulation,
  computed,
  effect,
  signal,
} from '@angular/core';
import {
  AppearanceService,
  AudioVisualizerService,
  DYAD_AUDIO_ENGINE,
  EqualizerService,
  FormatHelper,
  IAudioEngine,
  LoopMode,
  PlaybackService,
  SettingsService,
  TranslatorService,
} from '@dyad/core';
import {
  DpIconComponent,
  DpLoveComponent,
  DpLoveState,
  DpSliderComponent,
  DpVisualizerComponent,
  DpWaveProgressComponent,
  VisualizerStyle,
  animateDyadEntrance,
  animateDyadPress,
} from '@dyad/ui';
import { PlayerActionsService } from './player-actions.service';
import { PlayerMediaHelperService } from './player-media-helper.service';

const SPEED_PRESETS: readonly number[] = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

/**
 * Reusable bottom playback dock for Collection, Highlights, and Now Playing.
 * Includes optional audio visualizer strip, full-width wave/flat seek progress bar,
 * track info + love, full transport controls, playback speed popover,
 * equalizer & queue drawer triggers, volume mute + slider, and cover-player switch.
 */
@Component({
  selector: 'dp-collection-playback-pane',
  standalone: true,
  imports: [
    DpWaveProgressComponent,
    DpVisualizerComponent,
    DpSliderComponent,
    DpLoveComponent,
    DpIconComponent,
  ],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: `
    <div
      class="dp-cpp-root"
      [class.dp-cpp-translucent]="translucentSignal()"
    >
      <!-- Optional Audio Visualizer Strip -->
      @if (shouldShowVisualizer()) {
        <div class="dp-cpp-visualizer-wrap">
          <dp-visualizer
            [style]="visualizerStyle()"
            [frameRate]="visualizerFrameRate()"
            [barCount]="48"
            [height]="visualizerHeightSignal()"
            [active]="isActivelyPlaying()"
            [getFrequencyData]="frequencyDataProvider"
            [accentColor]="accentColor()"
            [secondaryColor]="secondaryColor()"
            [cycleOnTap]="true"
            (styleChange)="onVisualizerStyleChange($event)"
          />
        </div>
      }

      <!-- Full-width Wave/Flat Progress Seek Bar -->
      <div class="dp-cpp-progress-wrap">
        <dp-wave-progress
          [progressSeconds]="displayProgressSeconds()"
          [totalSeconds]="state().progress.totalSeconds"
          [isPlaying]="isActivelyPlaying()"
          [showWave]="settingsState().showWaveProgress"
          [thick]="settingsState().useThickSliders"
          [disabled]="!currentTrack()"
          [accentColor]="accentColor()"
          (seekFraction)="onSeekFraction($event)"
        />
      </div>

      <!-- Main 3-column Playback Bar -->
      <div class="dp-cpp-bar">
        <!-- Left Section: Cover Art, Track Info, Love -->
        <div class="dp-cpp-left">
          <div
            class="dp-btn dp-cpp-cover"
            role="button"
            [attr.aria-label]="t('now-playing', 'Open Now Playing')"
            [class.dp-cpp-cover-square]="settingsState().showSquareImages"
            (tap)="onOpenNowPlaying()"
          >
            @if (coverArtPath()) {
              <img
                class="dp-cpp-cover-img"
                [src]="coverArtPath()"
              />
            } @else {
              <dp-icon name="las la-music" [size]="20" [color]="secondaryTextColor()" />
            }
          </div>

          <div class="dp-cpp-track-meta">
            <div class="dp-cpp-title-row">
              <span class="dp-cpp-title">{{ displayTrackTitle() }}</span>
            </div>
            <div class="dp-cpp-sub-row">
              <span class="dp-cpp-artist">{{ displayArtists() }}</span>
            </div>
            @if (currentTrack() && settingsState().showLove) {
              <div class="dp-cpp-feedback-row">
                <dp-love
                  [love]="trackLove()"
                  [size]="13"
                  [accentColor]="accentColor()"
                  (loveChange)="onLoveChange($event)"
                />
              </div>
            }
          </div>
        </div>

        <!-- Center Section: Transport Controls & Time Display -->
        <div class="dp-cpp-center">
          <div class="dp-cpp-transport">
            <!-- Shuffle -->
            <div
              class="dp-btn dp-cpp-ctrl-btn"
              role="button"
              [attr.aria-label]="t('shuffle', 'Toggle shuffle')"
              [class.dp-cpp-ctrl-btn-active]="state().isShuffled"
              (tap)="onToggleShuffle()"
            >
              <dp-icon
                name="las la-random"
                [size]="16"
                [color]="state().isShuffled ? accentColor() : ''"
              />
            </div>

            <!-- Previous -->
            <div
              class="dp-btn dp-cpp-ctrl-btn"
              role="button"
              [attr.aria-label]="t('previous', 'Previous track')"
              (tap)="onPrevious()"
            >
              <dp-icon name="las la-step-backward" [size]="18" />
            </div>

            <!-- Play / Pause Accent Circle -->
            <div
              #playBtn
              class="dp-btn dp-cpp-play-btn"
              role="button"
              [attr.aria-label]="isActivelyPlaying() ? t('pause', 'Pause') : t('play', 'Play')"
              [style.backgroundColor]="accentColor()"
              (tap)="onTogglePlayPause()"
            >
              <dp-icon
                [name]="isActivelyPlaying() ? 'las la-pause' : 'las la-play'"
                [size]="18"
                [color]="primaryButtonTextColor()"
              />
            </div>

            <!-- Optional Stop Button -->
            @if (settingsState().showStopButton) {
              <div
                class="dp-btn dp-cpp-ctrl-btn"
                role="button"
                [attr.aria-label]="t('stop', 'Stop')"
                (tap)="onStop()"
              >
                <dp-icon name="las la-stop" [size]="16" />
              </div>
            }

            <!-- Next -->
            <div
              class="dp-btn dp-cpp-ctrl-btn"
              role="button"
              [attr.aria-label]="t('next', 'Next track')"
              (tap)="onNext()"
            >
              <dp-icon name="las la-step-forward" [size]="18" />
            </div>

            <!-- Loop Mode (None -> All -> One) -->
            <div
              class="dp-btn dp-cpp-ctrl-btn dp-cpp-loop-btn"
              role="button"
              [attr.aria-label]="t('loop', 'Cycle repeat mode')"
              [class.dp-cpp-ctrl-btn-active]="state().loopMode !== loopModeNone"
              (tap)="onToggleLoop()"
            >
              <dp-icon
                name="las la-redo-alt"
                [size]="16"
                [color]="state().loopMode !== loopModeNone ? accentColor() : ''"
              />
              @if (state().loopMode === loopModeOne) {
                <span class="dp-cpp-loop-one-badge" [style.color]="accentColor()">1</span>
              }
            </div>
          </div>

          <!-- Elapsed / Remaining & Total Time -->
          <div class="dp-btn dp-cpp-time-btn" (tap)="toggleTimeDisplayMode()">
            <span class="dp-cpp-time-text dp-timer">{{ formattedPrimaryTime() }}</span>
            <span class="dp-cpp-time-sep">/</span>
            <span class="dp-cpp-time-text dp-cpp-time-total dp-timer">{{ formattedTotalTime() }}</span>
          </div>
        </div>

        <!-- Right Section: Speed Popover, Highlights, EQ, Volume, Queue, Cover Player -->
        <div class="dp-cpp-right">
          <!-- Playback Speed Trigger -->
          <div
            class="dp-btn dp-cpp-speed-trigger"
            role="button"
            [attr.aria-label]="t('playback-speed', 'Playback speed')"
            [class.dp-cpp-ctrl-btn-active]="state().playbackSpeed !== 1 || speedPopoverOpen()"
            (tap)="toggleSpeedPopover()"
          >
            <span
              class="dp-cpp-speed-label"
              [style.color]="state().playbackSpeed !== 1 ? accentColor() : null"
            >{{ formattedSpeed(state().playbackSpeed) }}x</span>
          </div>

          <!-- Optional Highlights Button -->
          @if (showHighlightsButtonSignal()) {
            <div
              class="dp-btn dp-cpp-ctrl-btn"
              role="button"
              [attr.aria-label]="t('highlights', 'Highlights')"
              (tap)="onOpenHighlights()"
            >
              <dp-icon name="las la-chart-pie" [size]="17" />
            </div>
          }

          <!-- Equalizer Button -->
          <div
            class="dp-btn dp-cpp-ctrl-btn"
            role="button"
            [attr.aria-label]="t('equalizer', 'Equalizer')"
            [class.dp-cpp-ctrl-btn-active]="equalizerEnabled()"
            (tap)="onOpenEqualizer()"
          >
            <dp-icon
              name="las la-sliders-h"
              [size]="17"
              [color]="equalizerEnabled() ? accentColor() : ''"
            />
          </div>

          <!-- Volume Mute Toggle + Slider -->
          <div class="dp-cpp-volume-group">
            <div
              class="dp-btn dp-cpp-ctrl-btn"
              role="button"
              [attr.aria-label]="state().isMuted ? t('unmute', 'Unmute') : t('mute', 'Mute')"
              (tap)="onToggleMute()"
            >
              <dp-icon [name]="volumeIconName()" [size]="17" />
            </div>
            <div class="dp-cpp-volume-slider">
              <dp-slider
                [min]="0"
                [max]="1"
                [step]="0.01"
                [mouseStepSize]="0.05"
                [value]="state().volume"
                [thick]="settingsState().useThickSliders"
                [accentColor]="accentColor()"
                (valueChange)="onVolumeChange($event)"
              />
            </div>
          </div>

          <!-- Playback Queue Drawer Toggle -->
          <div
            class="dp-btn dp-cpp-ctrl-btn"
            role="button"
            [attr.aria-label]="t('playback-queue', 'Playback queue')"
            [class.dp-cpp-ctrl-btn-active]="queueDrawerOpen()"
            (tap)="onToggleQueueDrawer()"
          >
            <dp-icon
              name="las la-tasks"
              [size]="17"
              [color]="queueDrawerOpen() ? accentColor() : ''"
            />
          </div>

          <!-- Switch to Cover Player -->
          <div
            class="dp-btn dp-cpp-ctrl-btn"
            role="button"
            [attr.aria-label]="t('switch-player', 'Switch to Cover Player')"
            (tap)="onSwitchToCoverPlayer()"
          >
            <dp-icon name="las la-compress-arrows-alt" [size]="17" />
          </div>
        </div>
      </div>

      <!-- Playback Speed Popover -->
      @if (speedPopoverOpen()) {
        <div class="dp-cpp-speed-backdrop" (tap)="closeSpeedPopover()">
          <div #speedPopover class="dp-cpp-speed-popover" (tap)="stopPropagation($event)">
            <div class="dp-cpp-speed-header">
              <span class="dp-cpp-speed-title">{{ t('playback-speed', 'Playback speed') }}</span>
              <span class="dp-cpp-speed-val" [style.color]="accentColor()">
                {{ formattedSpeed(state().playbackSpeed) }}x
              </span>
            </div>

            <div class="dp-cpp-speed-adjust">
              <div class="dp-btn dp-cpp-speed-step-btn" (tap)="adjustSpeed(-0.05)">
                <span class="dp-cpp-speed-step-glyph">-</span>
              </div>
              <div class="dp-cpp-speed-slider-wrap">
                <dp-slider
                  [min]="0.5"
                  [max]="3"
                  [step]="0.05"
                  [mouseStepSize]="0.05"
                  [value]="state().playbackSpeed"
                  [alwaysShowThumb]="true"
                  [thick]="settingsState().useThickSliders"
                  [accentColor]="accentColor()"
                  (valueChange)="onSpeedChange($event)"
                />
              </div>
              <div class="dp-btn dp-cpp-speed-step-btn" (tap)="adjustSpeed(0.05)">
                <span class="dp-cpp-speed-step-glyph">+</span>
              </div>
            </div>

            <div class="dp-cpp-speed-presets">
              @for (preset of speedPresets; track preset) {
                <div
                  class="dp-btn dp-cpp-speed-preset"
                  [class.dp-cpp-speed-preset-active]="state().playbackSpeed === preset"
                  [style.borderColor]="state().playbackSpeed === preset ? accentColor() : null"
                  (tap)="onSpeedChange(preset)"
                >
                  <span
                    class="dp-cpp-speed-preset-text"
                    [style.color]="state().playbackSpeed === preset ? accentColor() : null"
                  >{{ formattedSpeed(preset) }}x</span>
                </div>
              }
            </div>
          </div>
        </div>
      }
    </div>
  `,
  styles: [
    `
      dp-collection-playback-pane {
        display: flex;
        flex-direction: column;
        width: 100%;
        flex-shrink: 0;
      }

      .dp-cpp-root {
        position: relative;
        display: flex;
        flex-direction: column;
        width: 100%;
        flex-shrink: 0;
        background-color: var(--dp-surface-2);
        border-top-width: 1;
        border-top-color: var(--dp-border-subtle);
      }

      .dp-cpp-translucent {
        background-color: var(--dp-scrim-strong);
        border-top-color: var(--dp-border-default);
      }

      .dp-cpp-visualizer-wrap {
        width: 100%;
        padding: 4 14 0 14;
        flex-shrink: 0;
      }

      .dp-cpp-progress-wrap {
        width: 100%;
        flex-shrink: 0;
        padding: 0 0;
      }

      .dp-cpp-bar {
        display: flex;
        flex-direction: row;
        align-items: center;
        justify-content: space-between;
        width: 100%;
        height: 70;
        padding: 0 16;
        gap: 14;
        flex-shrink: 0;
      }

      .dp-cpp-left {
        display: flex;
        flex-direction: row;
        align-items: center;
        flex-grow: 1;
        flex-basis: 0;
        min-width: 0;
        gap: 12;
      }

      .dp-cpp-cover {
        width: 50;
        height: 50;
        border-radius: 7;
        border-width: 1;
        border-color: var(--dp-border-default);
        flex-shrink: 0;
        background-color: var(--dp-surface-3);
        overflow: hidden;
      }

      .dp-cpp-cover:hover {
        border-color: var(--dp-border-accent);
      }

      .dp-cpp-cover-square {
        border-radius: 0;
      }

      .dp-cpp-cover-img {
        width: 50;
        height: 50;
        object-fit: cover;
      }

      .dp-cpp-track-meta {
        display: flex;
        flex-direction: column;
        justify-content: center;
        flex-grow: 1;
        min-width: 0;
        gap: 2;
      }

      .dp-cpp-title-row,
      .dp-cpp-sub-row {
        display: flex;
        flex-direction: row;
        align-items: center;
        min-width: 0;
      }

      .dp-cpp-title {
        font-size: 13;
        font-weight: 600;
        color: var(--dp-text-primary);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .dp-cpp-artist {
        font-size: 12;
        color: var(--dp-text-secondary);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .dp-cpp-feedback-row {
        display: flex;
        flex-direction: row;
        align-items: center;
        gap: 8;
        margin-top: 2;
      }

      .dp-cpp-center {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        gap: 3;
      }

      .dp-cpp-transport {
        display: flex;
        flex-direction: row;
        align-items: center;
        justify-content: center;
        gap: 8;
      }

      .dp-cpp-ctrl-btn {
        width: 32;
        height: 32;
        border-radius: 16;
        border-width: 1;
        border-color: transparent;
        background-color: transparent;
        color: var(--dp-text-primary);
      }

      .dp-cpp-ctrl-btn:hover {
        background-color: var(--dp-hover-bg);
      }

      .dp-cpp-ctrl-btn-active {
        background-color: var(--dp-accent-soft);
        border-color: var(--dp-border-accent);
      }

      .dp-cpp-play-btn {
        width: 40;
        height: 40;
        border-radius: 20;
        background-color: var(--theme-accent-color);
      }

      .dp-cpp-play-btn:hover {
        opacity: 0.92;
      }

      .dp-cpp-loop-btn {
        position: relative;
      }

      .dp-cpp-loop-one-badge {
        position: absolute;
        right: 3;
        bottom: 2;
        font-size: 9;
        font-weight: 700;
      }

      .dp-cpp-time-btn {
        display: flex;
        flex-direction: row;
        align-items: center;
        justify-content: center;
        gap: 4;
        padding: 1 8;
        border-radius: 5;
        background-color: transparent;
      }

      .dp-cpp-time-btn:hover {
        background-color: var(--dp-hover-bg);
      }

      .dp-cpp-time-text {
        min-width: 36;
        font-size: 11;
        font-weight: 500;
        color: var(--dp-text-muted);
      }

      .dp-cpp-time-total {
        text-align: left;
      }

      .dp-cpp-time-sep {
        font-size: 10;
        color: var(--dp-text-muted);
        opacity: 0.6;
      }

      .dp-cpp-right {
        display: flex;
        flex-direction: row;
        align-items: center;
        justify-content: flex-end;
        flex-grow: 1;
        flex-basis: 0;
        min-width: 0;
        gap: 6;
      }

      .dp-cpp-speed-trigger {
        height: 28;
        padding: 0 9;
        border-radius: 6;
        border-width: 1;
        border-color: transparent;
        background-color: transparent;
      }

      .dp-cpp-speed-trigger:hover {
        background-color: var(--dp-hover-bg);
      }

      .dp-cpp-speed-label {
        font-size: 12;
        font-weight: 600;
        color: var(--dp-text-primary);
      }

      .dp-cpp-volume-group {
        display: flex;
        flex-direction: row;
        align-items: center;
        gap: 4;
        flex-shrink: 0;
      }

      .dp-cpp-volume-slider {
        width: 88;
        flex-shrink: 0;
      }

      .dp-cpp-speed-backdrop {
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        background-color: transparent;
        z-index: 900;
      }

      .dp-cpp-speed-popover {
        position: absolute;
        right: 120;
        bottom: 84;
        width: 272;
        display: flex;
        flex-direction: column;
        gap: 10;
        padding: 14 16;
        border-radius: 10;
        background-color: var(--dp-surface-overlay);
        border-width: 1;
        border-color: var(--dp-border-default);
      }

      .dp-cpp-speed-header {
        display: flex;
        flex-direction: row;
        align-items: center;
        justify-content: space-between;
      }

      .dp-cpp-speed-title {
        font-size: 13;
        font-weight: 600;
        color: var(--dp-text-primary);
      }

      .dp-cpp-speed-val {
        font-size: 13;
        font-weight: 700;
        color: var(--theme-accent-color);
      }

      .dp-cpp-speed-adjust {
        display: flex;
        flex-direction: row;
        align-items: center;
        gap: 8;
      }

      .dp-cpp-speed-step-btn {
        width: 26;
        height: 26;
        border-radius: 13;
        background-color: var(--dp-surface-3);
        border-width: 1;
        border-color: var(--dp-border-subtle);
      }

      .dp-cpp-speed-step-glyph {
        font-size: 15;
        font-weight: 700;
        color: var(--dp-text-primary);
      }

      .dp-cpp-speed-slider-wrap {
        flex-grow: 1;
      }

      .dp-cpp-speed-presets {
        display: flex;
        flex-direction: row;
        flex-wrap: wrap;
        gap: 6;
      }

      .dp-cpp-speed-preset {
        padding: 4 9;
        border-radius: 6;
        border-width: 1;
        border-color: var(--dp-border-default);
        background-color: var(--dp-surface-2);
      }

      .dp-cpp-speed-preset:hover {
        background-color: var(--dp-hover-bg);
      }

      .dp-cpp-speed-preset-active {
        background-color: var(--dp-accent-soft);
        border-color: var(--dp-border-accent);
      }

      .dp-cpp-speed-preset-text {
        font-size: 11;
        font-weight: 600;
        color: var(--dp-text-primary);
      }
    `,
  ],
})
export class CollectionPlaybackPaneComponent implements OnDestroy {
  @ViewChild('playBtn') playBtnRef?: ElementRef<unknown>;
  @ViewChild('speedPopover') speedPopoverRef?: ElementRef<unknown>;

  readonly loopModeNone = LoopMode.None;
  readonly loopModeOne = LoopMode.One;
  readonly speedPresets = SPEED_PRESETS;

  readonly activeSignal = signal<boolean>(true);
  readonly showVisualizerInput = signal<boolean>(true);
  readonly visualizerHeightSignal = signal<number>(36);
  readonly showHighlightsButtonSignal = signal<boolean>(true);
  readonly translucentSignal = signal<boolean>(false);

  readonly showRemainingTime = signal<boolean>(false);
  readonly speedPopoverOpen = computed<boolean>(() => this.playerActions.speedPopoverOpen());
  private readonly trackLoveSignal = signal<number>(0);
  private readonly smoothOffsetSeconds = signal<number>(0);

  private smoothTimer: ReturnType<typeof setInterval> | null = null;
  private lastAnchorSeconds = 0;
  private lastAnchorTimestampMs = Date.now();

  @Input()
  set active(value: boolean) {
    this.activeSignal.set(Boolean(value));
  }

  @Input()
  set showVisualizer(value: boolean) {
    this.showVisualizerInput.set(Boolean(value));
  }

  @Input()
  set visualizerHeight(value: number) {
    const parsed = Number(value);
    this.visualizerHeightSignal.set(Number.isFinite(parsed) && parsed > 0 ? parsed : 36);
  }

  @Input()
  set showHighlightsButton(value: boolean) {
    this.showHighlightsButtonSignal.set(Boolean(value));
  }

  @Input()
  set translucent(value: boolean) {
    this.translucentSignal.set(Boolean(value));
  }

  readonly state = computed(() => this.playbackService.state());
  readonly settingsState = computed(() => this.settings.settings());
  readonly currentTrack = computed(() => this.state().currentTrack);
  readonly isActivelyPlaying = computed(() => this.state().isPlaying && this.state().canPause);
  readonly equalizerEnabled = computed(() => this.equalizerService.isEnabled());
  readonly queueDrawerOpen = computed(() => this.playerActions.queueDrawerOpen());

  readonly accentColor = computed(
    () => this.appearanceService.tokens()['--theme-accent-color'] ?? '#4883e0',
  );
  readonly secondaryColor = computed(
    () => this.appearanceService.tokens()['--theme-secondary-color'] ?? '#3fdcdd',
  );
  readonly primaryButtonTextColor = computed(
    () => this.appearanceService.tokens()['--theme-primary-button-text'] ?? '#ffffff',
  );
  readonly secondaryTextColor = computed(
    () => this.appearanceService.tokens()['--theme-secondary-text'] ?? '#7f7f7f',
  );

  private readonly smoothProgressSetting = computed<boolean>(
    () => this.settings.settings().smoothPlaybackProgress,
  );
  private readonly showVisualizerSetting = computed<boolean>(
    () => this.settings.settings().showAudioVisualizer,
  );

  // Only reserve visualizer strip height while actively playing & foregrounded (avoids empty 40px void when paused)
  readonly shouldShowVisualizer = computed(
    () =>
      this.activeSignal() &&
      this.showVisualizerInput() &&
      this.showVisualizerSetting() &&
      this.isActivelyPlaying(),
  );

  readonly visualizerStyle = computed<VisualizerStyle>(() => {
    const raw = this.settingsState().audioVisualizerStyle;
    if (raw === 'flames' || raw === 'lines' || raw === 'bars') {
      return raw;
    }
    return this.audioVisualizerService.selectedStyle;
  });

  readonly visualizerFrameRate = computed<number>(
    () => this.settingsState().audioVisualizerFrameRate || this.audioVisualizerService.selectedFrameRate,
  );

  readonly coverArtPath = computed<string>(() =>
    this.mediaHelper.resolveTrackCoverArtPath(this.currentTrack()),
  );

  readonly displayTrackTitle = computed<string>(() => {
    const track = this.currentTrack();
    if (!track) {
      return this.t('nothing-is-playing', 'Nothing is playing');
    }
    return track.title || this.t('unknown-title', 'Unknown title');
  });

  readonly displayArtists = computed<string>(() => {
    const track = this.currentTrack();
    if (!track) {
      return '';
    }
    return track.artists.length > 0
      ? track.artists.join(', ')
      : this.t('unknown-artist', 'Unknown artist');
  });

  readonly trackLove = computed<number>(() => this.trackLoveSignal());

  readonly displayProgressSeconds = computed<number>(() => {
    const prog = this.state().progress;
    if (!this.settingsState().smoothPlaybackProgress) {
      return Math.floor(prog.progressSeconds);
    }
    const interpolated = prog.progressSeconds + this.smoothOffsetSeconds();
    return Math.max(0, Math.min(prog.totalSeconds || interpolated, interpolated));
  });

  readonly formattedPrimaryTime = computed<string>(() => {
    const prog = this.state().progress;
    if (this.showRemainingTime()) {
      const rem = Math.max(0, prog.totalSeconds - prog.progressSeconds);
      return `-${FormatHelper.formatTrackDuration(rem)}`;
    }
    return FormatHelper.formatTrackDuration(prog.progressSeconds);
  });

  readonly formattedTotalTime = computed<string>(() =>
    FormatHelper.formatTrackDuration(this.state().progress.totalSeconds),
  );

  readonly volumeIconName = computed<string>(() => {
    const vol = this.state().volume;
    if (this.state().isMuted || vol <= 0) {
      return 'las la-volume-mute';
    }
    if (vol < 0.33) {
      return 'las la-volume-off';
    }
    if (vol < 0.66) {
      return 'las la-volume-down';
    }
    return 'las la-volume-up';
  });

  readonly frequencyDataProvider = (): Uint8Array | null => {
    return this.audioEngine ? this.audioEngine.getFrequencyData() : null;
  };

  constructor(
    private readonly playbackService: PlaybackService,
    private readonly equalizerService: EqualizerService,
    private readonly audioVisualizerService: AudioVisualizerService,
    private readonly settings: SettingsService,
    private readonly appearanceService: AppearanceService,
    private readonly translator: TranslatorService,
    private readonly playerActions: PlayerActionsService,
    private readonly mediaHelper: PlayerMediaHelperService,
    @Optional() @Inject(DYAD_AUDIO_ENGINE) private readonly audioEngine?: IAudioEngine,
  ) {
    effect(() => {
      const track = this.currentTrack();
      this.trackLoveSignal.set(track?.love ?? 0);
    });

    effect(() => {
      const s = this.state();
      const smooth = this.smoothProgressSetting();
      const isForeground = this.activeSignal();
      this.lastAnchorSeconds = s.progress.progressSeconds;
      this.lastAnchorTimestampMs = Date.now();
      this.smoothOffsetSeconds.set(0);

      if (isForeground && smooth && s.isPlaying && s.canPause) {
        this.startSmoothTimer(s.playbackSpeed);
      } else {
        this.stopSmoothTimer();
      }
    });

    effect(() => {
      if (this.speedPopoverOpen()) {
        animateDyadEntrance(this.speedPopoverRef, 'micro', { deferFrame: true });
      }
    });
  }

  ngOnDestroy(): void {
    this.stopSmoothTimer();
    this.playerActions.closeSpeedPopover();
  }

  t(key: string, fallback: string): string {
    const translated = this.translator.get(key);
    return translated === key ? fallback : translated;
  }

  formattedSpeed(speed: number): string {
    return Number(speed.toFixed(2)).toString();
  }

  onSeekFraction(fraction: number): void {
    void this.playbackService.skipByFractionAsync(fraction);
  }

  onVisualizerStyleChange(style: VisualizerStyle): void {
    this.audioVisualizerService.selectedStyle = style;
  }

  onOpenNowPlaying(): void {
    this.playerActions.navigateToNowPlaying();
  }

  onOpenHighlights(): void {
    this.playerActions.navigateToHighlights();
  }

  onToggleShuffle(): void {
    this.playbackService.toggleIsShuffled();
  }

  onPrevious(): void {
    void this.playbackService.playPreviousAsync();
  }

  onTogglePlayPause(): void {
    animateDyadPress(this.playBtnRef);
    void this.playbackService.togglePlaybackAsync();
  }

  onStop(): void {
    this.playbackService.stopPlayback();
  }

  onNext(): void {
    void this.playbackService.playNextAsync();
  }

  onToggleLoop(): void {
    this.playbackService.toggleLoopMode();
  }

  toggleTimeDisplayMode(): void {
    this.showRemainingTime.update((v) => !v);
  }

  toggleSpeedPopover(): void {
    this.playerActions.toggleSpeedPopover();
  }

  closeSpeedPopover(): void {
    this.playerActions.closeSpeedPopover();
  }

  adjustSpeed(delta: number): void {
    this.playbackService.setPlaybackSpeed(this.state().playbackSpeed + delta);
  }

  onSpeedChange(speed: number): void {
    this.playbackService.setPlaybackSpeed(speed);
  }

  onOpenEqualizer(): void {
    this.playerActions.openEqualizer();
  }

  onToggleMute(): void {
    this.playbackService.toggleMute();
  }

  onVolumeChange(volume: number): void {
    this.playbackService.setVolume(volume);
  }

  onToggleQueueDrawer(): void {
    this.playerActions.toggleQueueDrawer();
  }

  onSwitchToCoverPlayer(): void {
    this.playerActions.switchPlayerMode('cover');
  }

  onLoveChange(love: DpLoveState): void {
    const track = this.currentTrack();
    if (!track) return;
    this.trackLoveSignal.set(love);
    this.mediaHelper.updateTrackLove(track, love);
  }

  stopPropagation(event: { stopPropagation?: () => void }): void {
    event?.stopPropagation?.();
  }

  private startSmoothTimer(speed: number): void {
    if (this.smoothTimer !== null) {
      return;
    }
    this.smoothTimer = setInterval(() => {
      const elapsedSec = (Date.now() - this.lastAnchorTimestampMs) / 1000;
      const delta = Math.min(1.5, Math.max(0, elapsedSec * (speed || 1)));
      if (this.lastAnchorSeconds + delta >= 0) {
        this.smoothOffsetSeconds.set(delta);
      }
    }, 60);
  }

  private stopSmoothTimer(): void {
    if (this.smoothTimer !== null) {
      clearInterval(this.smoothTimer);
      this.smoothTimer = null;
    }
  }
}
