import {
  ChangeDetectionStrategy,
  Component,
  Inject,
  NO_ERRORS_SCHEMA,
  Optional,
  ViewEncapsulation,
  computed,
  signal,
} from '@angular/core';
import {
  AppearanceService,
  AudioVisualizerService,
  DYAD_AUDIO_ENGINE,
  DYAD_CONSTANTS,
  DYAD_DESKTOP_WINDOW,
  FormatHelper,
  IAudioEngine,
  IDesktopWindow,
  LoopMode,
  PlaybackService,
  SettingsService,
  TrackModel,
  TranslatorService,
} from '@dyad/core';
import {
  DpContextMenuItem,
  DpContextMenuService,
  DpDrawerComponent,
  DpIconComponent,
  DpPlaybackIndicatorComponent,
  DpSliderComponent,
  DpVirtualListComponent,
  DpVisualizerComponent,
  DpWaveProgressComponent,
  DpWindowControlsComponent,
  MasonPointerEventLike,
  VisualizerStyle,
} from '@dyad/ui';
import { PlayerActionsService } from './player-actions.service';
import { PlayerMediaHelperService } from './player-media-helper.service';
import { DpWindowDragRegionDirective } from '../chrome/window-drag-region.directive';

interface CoverQueueEntry {
  readonly track: TrackModel;
  readonly index: number;
}

/**
 * Compact Cover Player (`/coverplayer`) crafted for Dyad's fixed 350×430 mini-player window.
 * Features edge-to-edge album artwork, draggable window header, hover/pinned song info overlay,
 * wave progress + mini visualizer, slide-up Queue & Volume bottom sheets, and right-click context menu.
 */
@Component({
  selector: 'dp-cover-player',
  standalone: true,
  imports: [
    DpIconComponent,
    DpWaveProgressComponent,
    DpVisualizerComponent,
    DpSliderComponent,
    DpDrawerComponent,
    DpVirtualListComponent,
    DpPlaybackIndicatorComponent,
    DpWindowControlsComponent,
    DpWindowDragRegionDirective,
  ],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: `
    <div
      class="dp-cp-root"
      (pointerenter)="isHovered.set(true)"
      (pointerleave)="isHovered.set(false)"
      (pointerup)="onContextMenuPointerUp($event)"
    >
      <!-- Top Square Edge-to-Edge Album Art Pane -->
      <div class="dp-cp-cover-pane">
        @if (coverArtPath()) {
          <img class="dp-cp-cover-img" [src]="coverArtPath()" />
        } @else {
          <div class="dp-cp-cover-placeholder">
            <dp-icon name="las la-music" [size]="72" [color]="secondaryTextColor()" />
          </div>
        }

        <!-- Floating Draggable Header Strip (kept mounted so drag region stays live even when unhovered) -->
        <div
          class="dp-cp-header-strip"
          [style.backgroundColor]="showHeaderOverlay() ? 'rgba(0, 0, 0, 0.56)' : 'transparent'"
        >
          <div
            class="dp-cp-drag-area"
            dpWindowDragRegion
            [dpDragHeaderHeight]="36"
            [dpDragHasMaximize]="false"
            [dpDragRightReserve]="96"
            [dpDragDisabled]="settingsState().miniPlayerLockPosition || activeSheet() !== 'none'"
          >
            @if (showHeaderOverlay()) {
              @if (settingsState().miniPlayerLockPosition) {
                <dp-icon name="las la-lock" [size]="12" color="#ffffff" />
              }
              @if (settingsState().miniPlayerAlwaysOnTop) {
                <dp-icon name="las la-thumbtack" [size]="12" [color]="accentColor()" />
              }
            }
          </div>

          @if (showHeaderOverlay() && !settingsState().useSystemTitleBar) {
            <div class="dp-cp-header-actions">
              <dp-window-controls
                [showMaximize]="false"
                [highContrast]="true"
                (minimizeClick)="onMinimize()"
                (closeClick)="onClose()"
              />
            </div>
          }
        </div>

        <!-- Hover / Pinned Song Info & Quick Overlay -->
        @if (showSongOverlay()) {
          <div class="dp-cp-song-overlay">
            <span class="dp-cp-song-title">{{ displayTrackTitle() }}</span>
            @if (displayArtists()) {
              <span class="dp-cp-song-artist">{{ displayArtists() }}</span>
            }
            @if (currentTrack()?.albumTitle) {
              <span class="dp-cp-song-album">{{ currentTrack()!.albumTitle }}</span>
            }
          </div>
        }
      </div>

      <!-- Bottom Compact Playback Control Deck -->
      <div class="dp-cp-deck">
        <!-- Wave / Flat Seek Progress -->
        <div class="dp-cp-progress-wrap">
          <dp-wave-progress
            [progressSeconds]="state().progress.progressSeconds"
            [totalSeconds]="state().progress.totalSeconds"
            [isPlaying]="isActivelyPlaying()"
            [showWave]="settingsState().showWaveProgress"
            [thick]="settingsState().useThickSliders"
            [disabled]="!currentTrack()"
            [accentColor]="accentColor()"
            (seekFraction)="onSeekFraction($event)"
          />
        </div>

        <!-- Mini Audio Visualizer Strip (only while actively playing) -->
        @if (settingsState().showAudioVisualizer && isActivelyPlaying()) {
          <div class="dp-cp-visualizer-wrap">
            <dp-visualizer
              [style]="visualizerStyle()"
              [frameRate]="visualizerFrameRate()"
              [barCount]="24"
              [height]="22"
              [active]="isActivelyPlaying()"
              [getFrequencyData]="frequencyDataProvider"
              [accentColor]="accentColor()"
              [secondaryColor]="secondaryColor()"
              [cycleOnTap]="true"
              (styleChange)="onVisualizerStyleChange($event)"
            />
          </div>
        }

        <!-- Transport & Sheet Triggers -->
        <div class="dp-cp-controls-row">
          <!-- Queue Sheet Trigger -->
          <div
            class="dp-btn dp-cp-ctrl-btn"
            role="button"
            [attr.aria-label]="t('playback-queue', 'Playback queue')"
            [attr.aria-pressed]="activeSheet() === 'queue'"
            [class.dp-cp-ctrl-btn-active]="activeSheet() === 'queue'"
            (tap)="toggleSheet('queue')"
          >
            <dp-icon
              name="las la-tasks"
              [size]="16"
              [color]="activeSheet() === 'queue' ? accentColor() : ''"
            />
          </div>

          <!-- Previous -->
          <div
            class="dp-btn dp-cp-ctrl-btn"
            role="button"
            [attr.aria-label]="t('previous', 'Previous')"
            (tap)="onPrevious()"
          >
            <dp-icon name="las la-step-backward" [size]="17" />
          </div>

          <!-- Play / Pause Accent Circle -->
          <div
            class="dp-btn dp-cp-play-btn"
            role="button"
            [attr.aria-label]="isActivelyPlaying() ? t('pause', 'Pause') : t('play', 'Play')"
            [style.backgroundColor]="accentColor()"
            (tap)="onTogglePlayPause()"
          >
            <dp-icon
              [name]="isActivelyPlaying() ? 'las la-pause' : 'las la-play'"
              [size]="17"
              [color]="primaryButtonTextColor()"
            />
          </div>

          <!-- Next -->
          <div
            class="dp-btn dp-cp-ctrl-btn"
            role="button"
            [attr.aria-label]="t('next', 'Next')"
            (tap)="onNext()"
          >
            <dp-icon name="las la-step-forward" [size]="17" />
          </div>

          <!-- Volume Sheet Trigger -->
          <div
            class="dp-btn dp-cp-ctrl-btn"
            role="button"
            [attr.aria-label]="t('volume', 'Volume')"
            [attr.aria-pressed]="activeSheet() === 'volume'"
            [class.dp-cp-ctrl-btn-active]="activeSheet() === 'volume'"
            (tap)="toggleSheet('volume')"
          >
            <dp-icon
              [name]="volumeIconName()"
              [size]="16"
              [color]="activeSheet() === 'volume' ? accentColor() : ''"
            />
          </div>

          <!-- Switch to Full Player -->
          <div
            class="dp-btn dp-cp-ctrl-btn"
            role="button"
            [attr.aria-label]="t('switch-player', 'Switch to full player')"
            (tap)="onSwitchToFullPlayer()"
          >
            <dp-icon name="las la-expand-arrows-alt" [size]="15" />
          </div>
        </div>
      </div>

      <!-- Slide-up Queue Bottom Sheet -->
      <dp-drawer
        position="bottom"
        [open]="activeSheet() === 'queue'"
        [size]="290"
        [title]="queueSheetTitle()"
        (openChange)="onSheetOpenChange('queue', $event)"
      >
        <div class="dp-cp-queue-sheet">
          <div class="dp-cp-queue-toolbar">
            <span class="dp-cp-queue-summary">{{ queueSummary() }}</span>
            <div class="dp-cp-queue-actions">
              <div
                class="dp-btn dp-cp-sheet-btn"
                role="button"
                [attr.aria-label]="t('shuffle', 'Shuffle')"
                [attr.aria-pressed]="state().isShuffled"
                [class.dp-cp-ctrl-btn-active]="state().isShuffled"
                (tap)="onToggleShuffle()"
              >
                <dp-icon
                  name="las la-random"
                  [size]="14"
                  [color]="state().isShuffled ? accentColor() : ''"
                />
              </div>
              <div
                class="dp-btn dp-cp-sheet-btn"
                role="button"
                [attr.aria-label]="t('loop', 'Repeat')"
                [attr.aria-pressed]="state().loopMode !== loopModeNone"
                [class.dp-cp-ctrl-btn-active]="state().loopMode !== loopModeNone"
                (tap)="onToggleLoop()"
              >
                <dp-icon
                  name="las la-redo-alt"
                  [size]="14"
                  [color]="state().loopMode !== loopModeNone ? accentColor() : ''"
                />
              </div>
              <div
                class="dp-btn dp-cp-sheet-btn"
                role="button"
                [attr.aria-label]="t('clear-queue', 'Clear queue')"
                (tap)="onClearQueue()"
              >
                <dp-icon name="las la-trash" [size]="14" />
              </div>
            </div>
          </div>

          @if (queueEntries().length === 0) {
            <div class="dp-cp-queue-empty">
              <span class="dp-cp-muted">{{ t('nothing-is-playing', 'Queue is empty') }}</span>
            </div>
          } @else {
            <dp-virtual-list
              [items]="queueEntries()"
              [itemHeight]="44"
              [viewportHeight]="200"
              [trackBy]="trackByQueueEntry"
            >
              <ng-template let-entry>
                <div
                  class="dp-btn dp-cp-q-row"
                  [class.dp-cp-q-row-active]="isCurrentTrack(entry.track)"
                  (tap)="onPlayQueueTrack(entry.track)"
                >
                  <div class="dp-cp-q-lead">
                    @if (isCurrentTrack(entry.track)) {
                      <dp-playback-indicator
                        [playing]="isActivelyPlaying()"
                        [size]="12"
                        [color]="accentColor()"
                      />
                    } @else {
                      <span class="dp-cp-q-idx">{{ entry.index + 1 }}</span>
                    }
                  </div>
                  <div class="dp-cp-q-meta">
                    <span
                      class="dp-cp-q-title"
                      [style.color]="isCurrentTrack(entry.track) ? accentColor() : null"
                    >{{ entry.track.title }}</span>
                    <span class="dp-cp-q-artist">{{ entry.track.artists.join(', ') }}</span>
                  </div>
                  <div
                    class="dp-btn dp-cp-q-remove"
                    role="button"
                    aria-label="Remove from queue"
                    (tap)="onRemoveQueueTrack($event, entry.track)"
                  >
                    <dp-icon name="las la-times" [size]="12" />
                  </div>
                </div>
              </ng-template>
            </dp-virtual-list>
          }
        </div>
      </dp-drawer>

      <!-- Slide-up Volume Bottom Sheet -->
      <dp-drawer
        position="bottom"
        [open]="activeSheet() === 'volume'"
        [size]="136"
        [title]="t('volume', 'Volume')"
        (openChange)="onSheetOpenChange('volume', $event)"
      >
        <div class="dp-cp-volume-sheet">
          <div
            class="dp-btn dp-cp-ctrl-btn"
            role="button"
            [attr.aria-label]="state().isMuted ? t('unmute', 'Unmute') : t('mute', 'Mute')"
            (tap)="onToggleMute()"
          >
            <dp-icon [name]="volumeIconName()" [size]="18" />
          </div>
          <div class="dp-cp-volume-slider-wrap">
            <dp-slider
              [min]="0"
              [max]="1"
              [step]="0.01"
              [mouseStepSize]="0.05"
              [value]="state().volume"
              [alwaysShowThumb]="true"
              [thick]="settingsState().useThickSliders"
              [accentColor]="accentColor()"
              (valueChange)="onVolumeChange($event)"
            />
          </div>
          <span class="dp-cp-volume-pct">{{ volumePercent() }}%</span>
        </div>
      </dp-drawer>
    </div>
  `,
  styles: [
    `
      dp-cover-player {
        display: flex;
        flex-direction: column;
        width: 100%;
        height: 100%;
        flex-grow: 1;
        min-height: 0;
      }

      .dp-cp-root {
        position: relative;
        display: flex;
        flex-direction: column;
        width: 100%;
        height: 100%;
        flex-grow: 1;
        min-height: 0;
        background-color: var(--theme-main-background);
        overflow: hidden;
      }

      .dp-cp-cover-pane {
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        flex-grow: 1;
        min-height: 0;
        background-color: var(--theme-album-cover-background);
        overflow: hidden;
      }

      .dp-cp-cover-img {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }

      .dp-cp-cover-placeholder {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        height: 100%;
        background-color: var(--theme-album-cover-background);
      }

      .dp-cp-header-strip {
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        height: 36;
        display: flex;
        flex-direction: row;
        align-items: center;
        justify-content: space-between;
        padding: 0 4 0 8;
        background-color: rgba(0, 0, 0, 0.56);
      }

      .dp-cp-drag-area {
        display: flex;
        flex-direction: row;
        align-items: center;
        gap: 6;
        flex-grow: 1;
        height: 100%;
        background-color: transparent;
      }

      .dp-cp-header-actions {
        display: flex;
        flex-direction: row;
        align-items: center;
        flex-shrink: 0;
      }

      .dp-cp-hc-btn {
        width: 30;
        height: 28;
        border-radius: 4;
        background-color: transparent;
      }

      .dp-cp-hc-btn:hover {
        background-color: rgba(255, 255, 255, 0.18);
      }

      .dp-cp-song-overlay {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        display: flex;
        flex-direction: column;
        gap: 2;
        padding: 12 14;
        background-color: rgba(0, 0, 0, 0.68);
      }

      .dp-cp-song-title {
        font-size: 16;
        font-weight: 700;
        color: #ffffff;
      }

      .dp-cp-song-artist {
        font-size: 13;
        color: #e0e0e0;
      }

      .dp-cp-song-album {
        font-size: 11;
        color: #b4b4b4;
      }

      .dp-cp-deck {
        display: flex;
        flex-direction: column;
        width: 100%;
        flex-shrink: 0;
        background-color: var(--dp-surface-2);
        border-top-width: 1;
        border-top-color: var(--dp-border-subtle);
      }

      .dp-cp-progress-wrap {
        width: 100%;
        flex-shrink: 0;
      }

      .dp-cp-visualizer-wrap {
        width: 100%;
        padding: 0 10;
        flex-shrink: 0;
      }

      .dp-cp-controls-row {
        display: flex;
        flex-direction: row;
        align-items: center;
        justify-content: space-between;
        height: 52;
        padding: 0 12;
        flex-shrink: 0;
      }

      .dp-cp-ctrl-btn {
        width: 32;
        height: 32;
        border-radius: 16;
        border-width: 1;
        border-color: transparent;
        background-color: transparent;
        color: var(--dp-text-primary);
      }

      .dp-cp-ctrl-btn:hover {
        background-color: var(--dp-hover-bg);
      }

      .dp-cp-ctrl-btn-active {
        background-color: var(--dp-accent-soft);
        border-color: var(--dp-border-accent);
      }

      .dp-cp-play-btn {
        width: 38;
        height: 38;
        border-radius: 19;
        background-color: var(--theme-accent-color);
      }

      .dp-cp-queue-sheet {
        display: flex;
        flex-direction: column;
        width: 100%;
        height: 100%;
        min-height: 0;
      }

      .dp-cp-queue-toolbar {
        display: flex;
        flex-direction: row;
        align-items: center;
        justify-content: space-between;
        padding: 0 4 8 4;
        flex-shrink: 0;
      }

      .dp-cp-queue-summary {
        font-size: 12;
        color: var(--theme-secondary-text);
      }

      .dp-cp-queue-actions {
        display: flex;
        flex-direction: row;
        align-items: center;
        gap: 4;
      }

      .dp-cp-sheet-btn {
        width: 28;
        height: 28;
        border-radius: 14;
        background-color: transparent;
        color: var(--theme-primary-text);
      }

      .dp-cp-sheet-btn:hover {
        background-color: var(--theme-hovered-item-background);
      }

      .dp-cp-queue-empty {
        display: flex;
        align-items: center;
        justify-content: center;
        flex-grow: 1;
        padding: 24;
      }

      .dp-cp-muted {
        font-size: 13;
        color: var(--theme-secondary-text);
      }

      .dp-cp-q-row {
        display: flex;
        flex-direction: row;
        align-items: center;
        justify-content: flex-start;
        width: 100%;
        height: 44;
        padding: 0 6;
        gap: 8;
        border-radius: 4;
        background-color: transparent;
      }

      .dp-cp-q-row:hover {
        background-color: var(--theme-hovered-item-background);
      }

      .dp-cp-q-row-active {
        background-color: var(--theme-selected-item-background);
      }

      .dp-cp-q-lead {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 20;
        flex-shrink: 0;
      }

      .dp-cp-q-idx {
        font-size: 11;
        color: var(--theme-secondary-text);
      }

      .dp-cp-q-meta {
        display: flex;
        flex-direction: column;
        flex-grow: 1;
        min-width: 0;
      }

      .dp-cp-q-title {
        font-size: 12;
        font-weight: 600;
        color: var(--theme-primary-text);
      }

      .dp-cp-q-artist {
        font-size: 11;
        color: var(--theme-secondary-text);
      }

      .dp-cp-q-remove {
        width: 24;
        height: 24;
        border-radius: 12;
        flex-shrink: 0;
        background-color: transparent;
        color: var(--theme-secondary-text);
      }

      .dp-cp-q-remove:hover {
        background-color: var(--theme-hovered-item-background);
      }

      .dp-cp-volume-sheet {
        display: flex;
        flex-direction: row;
        align-items: center;
        gap: 12;
        padding: 12 4;
      }

      .dp-cp-volume-slider-wrap {
        flex-grow: 1;
      }

      .dp-cp-volume-pct {
        width: 38;
        text-align: right;
        font-size: 12;
        font-weight: 600;
        color: var(--theme-primary-text);
      }
    `,
  ],
})
export class CoverPlayerComponent {
  readonly loopModeNone = LoopMode.None;
  readonly isHovered = signal<boolean>(false);
  readonly activeSheet = signal<'none' | 'queue' | 'volume'>('none');

  readonly state = computed(() => this.playbackService.state());
  readonly settingsState = computed(() => this.settings.settings());
  readonly currentTrack = computed(() => this.state().currentTrack);
  readonly isActivelyPlaying = computed(() => this.state().isPlaying && this.state().canPause);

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

  readonly coverArtPath = computed<string>(() =>
    this.mediaHelper.resolveTrackCoverArtPath(this.currentTrack()),
  );

  readonly showHeaderOverlay = computed<boolean>(
    () => this.isHovered() || this.activeSheet() !== 'none' || !this.currentTrack(),
  );

  readonly showSongOverlay = computed<boolean>(
    () => this.settingsState().miniPlayerAlwaysShowSong || this.isHovered() || !this.currentTrack(),
  );

  readonly displayTrackTitle = computed<string>(() => {
    const track = this.currentTrack();
    return track ? track.title : this.t('nothing-is-playing', 'Nothing is playing');
  });

  readonly displayArtists = computed<string>(() => {
    const track = this.currentTrack();
    return track ? track.artists.join(', ') : '';
  });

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

  readonly volumeIconName = computed<string>(() => {
    const vol = this.state().volume;
    if (this.state().isMuted || vol <= 0) return 'las la-volume-mute';
    if (vol < 0.33) return 'las la-volume-off';
    if (vol < 0.66) return 'las la-volume-down';
    return 'las la-volume-up';
  });

  readonly volumePercent = computed<number>(() => Math.round(this.state().volume * 100));

  readonly queueEntries = computed<CoverQueueEntry[]>(() =>
    this.state().queue.map((track, index) => ({ track, index })),
  );

  readonly queueSheetTitle = computed<string>(() => this.t('playback-queue', 'Playback queue'));

  readonly queueSummary = computed<string>(() => {
    const q = this.state().queue;
    const totalMs = q.reduce((acc, t) => acc + (t.durationInMilliseconds || 0), 0);
    const label = q.length === 1 ? this.t('track', 'Song') : this.t('tracks', 'Songs');
    return `${q.length} ${label} · ${FormatHelper.formatTotalDuration(totalMs, true)}`;
  });

  readonly frequencyDataProvider = (): Uint8Array | null => {
    return this.audioEngine ? this.audioEngine.getFrequencyData() : null;
  };

  readonly trackByQueueEntry = (_index: number, entry: CoverQueueEntry): string =>
    `${entry.index}:${entry.track.path}`;

  constructor(
    private readonly playbackService: PlaybackService,
    private readonly audioVisualizerService: AudioVisualizerService,
    private readonly settings: SettingsService,
    private readonly appearanceService: AppearanceService,
    private readonly translator: TranslatorService,
    private readonly contextMenuService: DpContextMenuService,
    private readonly playerActions: PlayerActionsService,
    private readonly mediaHelper: PlayerMediaHelperService,
    @Optional() @Inject(DYAD_AUDIO_ENGINE) private readonly audioEngine?: IAudioEngine,
    @Optional() @Inject(DYAD_DESKTOP_WINDOW) private readonly desktopWindow?: IDesktopWindow,
  ) {}

  t(key: string, fallback: string): string {
    const val = this.translator.get(key);
    return val === key ? fallback : val;
  }

  isCurrentTrack(track: TrackModel): boolean {
    return this.currentTrack()?.path === track.path;
  }

  onContextMenuPointerUp(event: MasonPointerEventLike): void {
    const size = this.desktopWindow?.getWindowSize() ?? {
      width: DYAD_CONSTANTS.coverPlayerWidth,
      height: DYAD_CONSTANTS.coverPlayerHeight,
    };
    const items: DpContextMenuItem[] = [
      {
        id: 'always-on-top',
        label: this.t('always-on-top', 'Always on top'),
        checked: this.settingsState().miniPlayerAlwaysOnTop,
        action: () => this.toggleAlwaysOnTop(),
      },
      {
        id: 'lock-position',
        label: this.t('lock-position', 'Lock position'),
        checked: this.settingsState().miniPlayerLockPosition,
        action: () => this.toggleLockPosition(),
      },
      {
        id: 'always-show-song',
        label: this.t('always-show-song', 'Always show song'),
        checked: this.settingsState().miniPlayerAlwaysShowSong,
        action: () => this.toggleAlwaysShowSong(),
      },
      { id: 'div-1', divider: true },
      {
        id: 'switch-full',
        label: this.t('switch-player', 'Switch to full player'),
        icon: 'las la-expand-arrows-alt',
        action: () => this.onSwitchToFullPlayer(),
      },
      {
        id: 'close',
        label: this.t('close', 'Close'),
        icon: 'las la-times',
        danger: true,
        action: () => this.onClose(),
      },
    ];
    this.contextMenuService.openFromRightClick(event, items, size);
  }

  toggleAlwaysOnTop(): void {
    const next = !this.settingsState().miniPlayerAlwaysOnTop;
    this.settings.set('miniPlayerAlwaysOnTop', next);
    this.desktopWindow?.setAlwaysOnTop(next);
  }

  toggleLockPosition(): void {
    this.settings.set('miniPlayerLockPosition', !this.settingsState().miniPlayerLockPosition);
  }

  toggleAlwaysShowSong(): void {
    this.settings.set('miniPlayerAlwaysShowSong', !this.settingsState().miniPlayerAlwaysShowSong);
  }

  toggleSheet(sheet: 'queue' | 'volume'): void {
    this.activeSheet.update((curr) => (curr === sheet ? 'none' : sheet));
  }

  onSheetOpenChange(sheet: 'queue' | 'volume', open: boolean): void {
    if (!open && this.activeSheet() === sheet) {
      this.activeSheet.set('none');
    }
  }

  onSeekFraction(fraction: number): void {
    void this.playbackService.skipByFractionAsync(fraction);
  }

  onVisualizerStyleChange(style: VisualizerStyle): void {
    this.audioVisualizerService.selectedStyle = style;
  }

  onPrevious(): void {
    void this.playbackService.playPreviousAsync();
  }

  onTogglePlayPause(): void {
    void this.playbackService.togglePlaybackAsync();
  }

  onNext(): void {
    void this.playbackService.playNextAsync();
  }

  onToggleMute(): void {
    this.playbackService.toggleMute();
  }

  onVolumeChange(volume: number): void {
    this.playbackService.setVolume(volume);
  }

  onToggleShuffle(): void {
    this.playbackService.toggleIsShuffled();
  }

  onToggleLoop(): void {
    this.playbackService.toggleLoopMode();
  }

  onClearQueue(): void {
    this.playbackService.clearQueue();
  }

  onPlayQueueTrack(track: TrackModel): void {
    void this.playbackService.playQueuedTrackAsync(track);
  }

  onRemoveQueueTrack(event: { stopPropagation?: () => void }, track: TrackModel): void {
    event?.stopPropagation?.();
    this.playbackService.removeFromQueue([track]);
  }

  onSwitchToFullPlayer(): void {
    this.activeSheet.set('none');
    this.playerActions.switchPlayerMode('full');
  }

  onMinimize(): void {
    this.desktopWindow?.minimize();
  }

  onClose(): void {
    this.desktopWindow?.close();
  }
}
