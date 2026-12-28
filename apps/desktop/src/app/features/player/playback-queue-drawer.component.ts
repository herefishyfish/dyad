import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  NO_ERRORS_SCHEMA,
  Output,
  ViewChild,
  ViewEncapsulation,
  computed,
  signal,
} from '@angular/core';
import {
  AppearanceService,
  FormatHelper,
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
  DpSearchBoxComponent,
  DpVirtualListComponent,
  MasonPointerEventLike,
} from '@dyad/ui';
import { PlayerActionsService } from './player-actions.service';

export interface PlaybackQueueRowItem {
  readonly track: TrackModel;
  readonly queueIndex: number;
}

/**
 * Right-side slide-over Playback Queue drawer built over `<dp-drawer position="right">`
 * and `<dp-virtual-list>`. Supports filtering, jumping to the active track,
 * clearing & shuffling the queue, click-to-play, move-up/move-down reordering,
 * track removal, right-click context menu, and active `<dp-playback-indicator>`.
 */
@Component({
  selector: 'dp-playback-queue-drawer',
  standalone: true,
  imports: [
    DpDrawerComponent,
    DpVirtualListComponent,
    DpPlaybackIndicatorComponent,
    DpIconComponent,
    DpSearchBoxComponent,
  ],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: `
    <dp-drawer
      position="right"
      [open]="isDrawerOpen()"
      [size]="widthSignal()"
      [title]="t('playback-queue', 'Playback queue')"
      (openChange)="onDrawerOpenChange($event)"
    >
      <div class="dp-pq-root">
        <!-- Header Summary & Action Buttons -->
        <div class="dp-pq-header">
          <div class="dp-pq-meta">
            <span class="dp-pq-count">{{ filteredRows().length }} {{ trackCountLabel() }}</span>
            <span class="dp-pq-duration">{{ formattedTotalDuration() }}</span>
          </div>

          <div class="dp-pq-toolbar">
            <!-- Shuffle Queue -->
            <div
              class="dp-btn dp-pq-tool-btn"
              [class.dp-pq-tool-btn-active]="state().isShuffled"
              (tap)="onToggleShuffle()"
            >
              <dp-icon
                name="las la-random"
                [size]="15"
                [color]="state().isShuffled ? accentColor() : ''"
              />
            </div>

            <!-- Jump to Playing Song -->
            <div
              class="dp-btn dp-pq-tool-btn"
              [class.dp-btn-disabled]="playingRowIndex() < 0"
              (tap)="scrollToPlayingTrack()"
            >
              <dp-icon name="las la-crosshairs" [size]="15" />
            </div>

            <!-- Clear Queue -->
            <div
              class="dp-btn dp-pq-tool-btn"
              [class.dp-btn-disabled]="state().queue.length === 0"
              (tap)="onClearQueue()"
            >
              <dp-icon name="las la-trash" [size]="15" />
            </div>
          </div>
        </div>

        <!-- Filter Search Box -->
        <div class="dp-pq-search-wrap">
          <dp-search-box
            [value]="searchQuery()"
            [placeholder]="t('shortcut-search', 'Search queue...')"
            (valueChange)="searchQuery.set($event)"
            (cleared)="searchQuery.set('')"
          />
        </div>

        <!-- Virtualized Queue Track List -->
        @if (filteredRows().length === 0) {
          <div class="dp-pq-empty">
            <dp-icon name="las la-list" [size]="32" [color]="secondaryTextColor()" />
            <span class="dp-pq-empty-text">
              {{ state().queue.length === 0 ? t('nothing-is-playing', 'Playback queue is empty') : 'No matching tracks' }}
            </span>
          </div>
        } @else {
          <div class="dp-pq-list-wrap">
            <dp-virtual-list
              #queueVirtualList
              [items]="filteredRows()"
              [itemHeight]="52"
              [trackBy]="trackByQueueRow"
            >
              <ng-template let-row>
                <div
                  class="dp-btn dp-pq-row"
                  [class.dp-pq-row-active]="isCurrentTrack(row.track)"
                  (tap)="onPlayTrack(row.track)"
                  (pointerup)="onRowContextMenu($event, row)"
                >
                  <!-- Active Playing Indicator or Order Index -->
                  <div class="dp-pq-row-lead">
                    @if (isCurrentTrack(row.track)) {
                      <dp-playback-indicator
                        [playing]="isActivelyPlaying()"
                        [size]="14"
                        [color]="accentColor()"
                      />
                    } @else {
                      <span class="dp-pq-row-num">{{ row.queueIndex + 1 }}</span>
                    }
                  </div>

                  <!-- Track Title & Artist -->
                  <div class="dp-pq-row-info">
                    <span
                      class="dp-pq-row-title"
                      [style.color]="isCurrentTrack(row.track) ? accentColor() : null"
                    >{{ row.track.title }}</span>
                    <span class="dp-pq-row-artist">{{ row.track.artists.join(', ') }}</span>
                  </div>

                  <!-- Duration -->
                  <span class="dp-pq-row-dur">{{ formatDuration(row.track.durationInSeconds) }}</span>

                  <!-- Reorder & Remove Actions -->
                  <div class="dp-pq-row-actions">
                    @if (canReorder()) {
                      <div
                        class="dp-btn dp-pq-mini-btn"
                        [class.dp-btn-disabled]="row.queueIndex <= 0"
                        (tap)="onMoveUp($event, row.queueIndex)"
                      >
                        <dp-icon name="las la-angle-up" [size]="12" />
                      </div>
                      <div
                        class="dp-btn dp-pq-mini-btn"
                        [class.dp-btn-disabled]="row.queueIndex >= state().queue.length - 1"
                        (tap)="onMoveDown($event, row.queueIndex)"
                      >
                        <dp-icon name="las la-angle-down" [size]="12" />
                      </div>
                    }
                    <div
                      class="dp-btn dp-pq-mini-btn"
                      (tap)="onRemoveTrack($event, row.track)"
                    >
                      <dp-icon name="las la-times" [size]="12" />
                    </div>
                  </div>
                </div>
              </ng-template>
            </dp-virtual-list>
          </div>
        }
      </div>
    </dp-drawer>
  `,
  styles: [
    `
      .dp-pq-root {
        display: flex;
        flex-direction: column;
        width: 100%;
        height: 100%;
        min-height: 0;
        gap: 10;
      }

      .dp-pq-header {
        display: flex;
        flex-direction: row;
        align-items: center;
        justify-content: space-between;
        flex-shrink: 0;
        gap: 8;
      }

      .dp-pq-meta {
        display: flex;
        flex-direction: column;
        gap: 2;
      }

      .dp-pq-count {
        font-size: 13;
        font-weight: 700;
        color: var(--theme-primary-text);
      }

      .dp-pq-duration {
        font-size: 11;
        color: var(--theme-secondary-text);
      }

      .dp-pq-toolbar {
        display: flex;
        flex-direction: row;
        align-items: center;
        gap: 4;
        flex-shrink: 0;
      }

      .dp-pq-tool-btn {
        width: 30;
        height: 30;
        border-radius: 8;
        border-width: 1;
        border-color: transparent;
        background-color: transparent;
        color: var(--dp-text-primary);
      }

      .dp-pq-tool-btn:hover {
        background-color: var(--dp-hover-bg);
      }

      .dp-pq-tool-btn-active {
        background-color: var(--dp-accent-soft);
        border-color: var(--dp-border-accent);
      }

      .dp-pq-search-wrap {
        width: 100%;
        flex-shrink: 0;
      }

      .dp-pq-list-wrap {
        display: flex;
        flex-direction: column;
        flex-grow: 1;
        width: 100%;
        min-height: 0;
      }

      .dp-pq-empty {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        flex-grow: 1;
        gap: 8;
        padding: 32;
      }

      .dp-pq-empty-text {
        font-size: 13;
        color: var(--theme-secondary-text);
      }

      .dp-pq-row {
        display: flex;
        flex-direction: row;
        align-items: center;
        justify-content: flex-start;
        width: 100%;
        height: 52;
        padding: 0 8;
        gap: 8;
        border-radius: 8;
        border-width: 1;
        border-color: transparent;
        background-color: transparent;
      }

      .dp-pq-row:hover {
        background-color: var(--dp-hover-bg);
      }

      .dp-pq-row-active {
        background-color: var(--dp-accent-soft);
        border-color: var(--dp-border-accent);
      }

      .dp-pq-row-lead {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 22;
        flex-shrink: 0;
      }

      .dp-pq-row-num {
        font-size: 11;
        font-weight: 500;
        color: var(--dp-text-muted);
      }

      .dp-pq-row-info {
        display: flex;
        flex-direction: column;
        justify-content: center;
        flex-grow: 1;
        min-width: 0;
        gap: 2;
      }

      .dp-pq-row-title {
        font-size: 13;
        font-weight: 600;
        color: var(--dp-text-primary);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .dp-pq-row-artist {
        font-size: 11;
        color: var(--dp-text-secondary);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .dp-pq-row-dur {
        width: 40;
        font-size: 11;
        font-weight: 500;
        color: var(--dp-text-muted);
        text-align: right;
        flex-shrink: 0;
      }

      .dp-pq-row-actions {
        display: flex;
        flex-direction: row;
        align-items: center;
        gap: 2;
        flex-shrink: 0;
      }

      .dp-pq-mini-btn {
        width: 22;
        height: 22;
        border-radius: 11;
        background-color: transparent;
        color: var(--theme-secondary-text);
      }

      .dp-pq-mini-btn:hover {
        background-color: var(--theme-hovered-item-background);
        color: var(--theme-primary-text);
      }
    `,
  ],
})
export class PlaybackQueueDrawerComponent {
  @ViewChild('queueVirtualList') queueVirtualList?: DpVirtualListComponent<PlaybackQueueRowItem>;

  private readonly externalOpenSignal = signal<boolean | null>(null);
  readonly widthSignal = signal<number>(360);
  readonly searchQuery = signal<string>('');

  @Input()
  set open(value: boolean | null | undefined) {
    if (value === null || value === undefined) {
      this.externalOpenSignal.set(null);
    } else {
      const next = Boolean(value);
      this.externalOpenSignal.set(next);
      this.playerActions.setQueueDrawerOpen(next);
    }
  }

  @Input()
  set width(value: number) {
    const parsed = Number(value);
    this.widthSignal.set(Number.isFinite(parsed) && parsed > 0 ? parsed : 360);
  }

  @Output() readonly openChange = new EventEmitter<boolean>();

  readonly state = computed(() => this.playbackService.state());
  readonly settingsState = computed(() => this.settings.settings());
  readonly currentTrack = computed(() => this.state().currentTrack);
  readonly isActivelyPlaying = computed(() => this.state().isPlaying && this.state().canPause);

  readonly isDrawerOpen = computed<boolean>(() => {
    const ext = this.externalOpenSignal();
    return ext !== null ? ext : this.playerActions.queueDrawerOpen();
  });

  readonly accentColor = computed(
    () => this.appearanceService.tokens()['--theme-accent-color'] ?? '#4883e0',
  );
  readonly secondaryTextColor = computed(
    () => this.appearanceService.tokens()['--theme-secondary-text'] ?? '#7f7f7f',
  );

  readonly canReorder = computed<boolean>(() => this.searchQuery().trim().length === 0);

  readonly filteredRows = computed<PlaybackQueueRowItem[]>(() => {
    const queue = this.state().queue;
    const query = this.searchQuery().trim().toLowerCase();
    const rows: PlaybackQueueRowItem[] = [];
    for (let i = 0; i < queue.length; i++) {
      const track = queue[i];
      if (query) {
        const haystack = `${track.title} ${track.artists.join(' ')} ${track.albumTitle}`.toLowerCase();
        if (!haystack.includes(query)) {
          continue;
        }
      }
      rows.push({ track, queueIndex: i });
    }
    return rows;
  });

  readonly playingRowIndex = computed<number>(() => {
    const activePath = this.currentTrack()?.path;
    if (!activePath) return -1;
    return this.filteredRows().findIndex((r) => r.track.path === activePath);
  });

  readonly trackCountLabel = computed<string>(() =>
    this.filteredRows().length === 1
      ? this.t('track', 'Song')
      : this.t('tracks', 'Songs'),
  );

  readonly formattedTotalDuration = computed<string>(() => {
    const totalMs = this.filteredRows().reduce(
      (sum, row) => sum + (row.track.durationInMilliseconds || 0),
      0,
    );
    return FormatHelper.formatTotalDuration(
      totalMs,
      this.settingsState().useCompactTotalDuration,
    );
  });

  readonly trackByQueueRow = (_index: number, row: PlaybackQueueRowItem): string =>
    `${row.queueIndex}:${row.track.path}`;

  constructor(
    private readonly playbackService: PlaybackService,
    private readonly settings: SettingsService,
    private readonly appearanceService: AppearanceService,
    private readonly translator: TranslatorService,
    private readonly contextMenuService: DpContextMenuService,
    private readonly playerActions: PlayerActionsService,
  ) {}

  t(key: string, fallback: string): string {
    const val = this.translator.get(key);
    return val === key ? fallback : val;
  }

  formatDuration(seconds: number): string {
    return FormatHelper.formatTrackDuration(seconds);
  }

  isCurrentTrack(track: TrackModel): boolean {
    return this.currentTrack()?.path === track.path;
  }

  onDrawerOpenChange(open: boolean): void {
    if (this.externalOpenSignal() !== null) {
      this.externalOpenSignal.set(open);
    }
    this.playerActions.setQueueDrawerOpen(open);
    this.openChange.emit(open);
  }

  onToggleShuffle(): void {
    this.playbackService.toggleIsShuffled();
  }

  onClearQueue(): void {
    this.playbackService.clearQueue();
  }

  scrollToPlayingTrack(): void {
    const idx = this.playingRowIndex();
    if (idx >= 0) {
      this.queueVirtualList?.scrollToIndex(idx, 'center');
    }
  }

  onPlayTrack(track: TrackModel): void {
    void this.playbackService.playQueuedTrackAsync(track);
  }

  onMoveUp(event: { stopPropagation?: () => void }, queueIndex: number): void {
    event?.stopPropagation?.();
    if (!this.canReorder() || queueIndex <= 0) return;
    this.playbackService.reorderQueue(queueIndex, queueIndex - 1);
  }

  onMoveDown(event: { stopPropagation?: () => void }, queueIndex: number): void {
    event?.stopPropagation?.();
    if (!this.canReorder() || queueIndex >= this.state().queue.length - 1) return;
    this.playbackService.reorderQueue(queueIndex, queueIndex + 1);
  }

  onRemoveTrack(event: { stopPropagation?: () => void }, track: TrackModel): void {
    event?.stopPropagation?.();
    this.playbackService.removeFromQueue([track]);
  }

  onRowContextMenu(event: MasonPointerEventLike, row: PlaybackQueueRowItem): void {
    const items: DpContextMenuItem[] = [
      {
        id: 'play-track',
        label: this.t('play', 'Play'),
        icon: 'las la-play',
        action: () => this.onPlayTrack(row.track),
      },
      {
        id: 'move-up',
        label: 'Move up',
        icon: 'las la-angle-up',
        disabled: !this.canReorder() || row.queueIndex <= 0,
        action: () => this.playbackService.reorderQueue(row.queueIndex, row.queueIndex - 1),
      },
      {
        id: 'move-down',
        label: 'Move down',
        icon: 'las la-angle-down',
        disabled: !this.canReorder() || row.queueIndex >= this.state().queue.length - 1,
        action: () => this.playbackService.reorderQueue(row.queueIndex, row.queueIndex + 1),
      },
      { id: 'div-1', divider: true },
      {
        id: 'remove',
        label: this.t('remove-from-playback-queue', 'Remove from playback queue'),
        icon: 'las la-trash',
        danger: true,
        action: () => this.playbackService.removeFromQueue([row.track]),
      },
    ];
    this.contextMenuService.openFromRightClick(event, items);
  }
}
