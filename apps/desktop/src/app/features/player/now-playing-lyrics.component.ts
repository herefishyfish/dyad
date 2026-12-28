import {
  ChangeDetectionStrategy,
  Component,
  NO_ERRORS_SCHEMA,
  ViewEncapsulation,
  computed,
  effect,
  signal,
} from '@angular/core';
import {
  AppearanceService,
  FormatHelper,
  LyricsModel,
  LyricsParser,
  LyricsService,
  LyricsSourceType,
  PlaybackService,
  SettingsService,
  SyncedLyricLine,
  TrackModel,
  TranslatorService,
} from '@dyad/core';
import {
  DpIconComponent,
  DpIconTextButtonComponent,
} from '@dyad/ui';
import { PlayerMediaHelperService } from './player-media-helper.service';

interface DisplayedSyncedLine {
  readonly index: number;
  readonly line: SyncedLyricLine;
  readonly isActive: boolean;
  readonly distance: number;
}

/**
 * Now Playing Lyrics sub-page supporting both:
 * - Rich synced lyrics (.srt / .lrc / LRCLIB synced) with active-line highlight,
 *   configurable surrounding line count (`richLyricsLineCount`) & font scale (`richLyricsFontSize`),
 *   and click-to-seek directly to any timestamp.
 * - Plain lyrics view with scrollable text, source attribution, and reload/fetch button.
 */
@Component({
  selector: 'dp-now-playing-lyrics',
  standalone: true,
  imports: [DpIconComponent, DpIconTextButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: `
    <div class="dp-npl-root">
      <!-- Left Sidebar: Compact Track Cover, Source Badge, Reload Action -->
      <div class="dp-npl-sidebar">
        <div
          class="dp-npl-cover"
          [style.borderRadius.px]="settingsState().showSquareImages ? 0 : 8"
        >
          @if (coverArtPath()) {
            <img
              class="dp-npl-cover-img"
              [src]="coverArtPath()"
              [style.borderRadius.px]="settingsState().showSquareImages ? 0 : 8"
            />
          } @else {
            <dp-icon name="las la-music" [size]="42" [color]="secondaryTextColor()" />
          }
        </div>

        @if (currentTrack(); as track) {
          <div class="dp-npl-track-meta">
            <span class="dp-npl-track-title">{{ track.title || t('unknown-title', 'Unknown title') }}</span>
            <span class="dp-npl-track-artist">{{ track.artists.join(', ') }}</span>
          </div>
        }

        <!-- Source Attribution Pill -->
        <div class="dp-npl-source-row">
          <dp-icon [name]="sourceIcon()" [size]="14" [color]="secondaryTextColor()" />
          <span class="dp-npl-source-label">{{ sourceLabel() }}</span>
        </div>

        <!-- Reload / Mode Controls -->
        <div class="dp-npl-actions">
          <dp-icon-text-button
            icon="las la-sync-alt"
            [disabled]="isLoading() || !currentTrack()"
            (pressed)="reloadLyrics()"
          >{{ t('refresh', 'Refresh') }}</dp-icon-text-button>

          @if (hasSyncedLines()) {
            <div class="dp-btn dp-npl-mode-btn" (tap)="toggleShowAllSynced()">
              <span class="dp-npl-mode-btn-text">
                {{ showAllSyncedLines() ? 'Focused view' : 'All lines' }}
              </span>
            </div>
          }
        </div>
      </div>

      <!-- Right Lyrics Content -->
      <div class="dp-npl-content">
        @if (isLoading()) {
          <div class="dp-npl-center-state">
            <dp-icon name="las la-sync" [size]="28" [spin]="true" [color]="accentColor()" />
            <span class="dp-npl-state-text">{{ t('loading', 'Loading lyrics...') }}</span>
          </div>
        } @else if (useRichSyncedView()) {
          <!-- Rich Synced Lyrics (Click any line to seek!) -->
          <scroll class="dp-npl-scroll">
            <div class="dp-npl-synced-list" [class.dp-npl-synced-focused]="!showAllSyncedLines()">
              @for (item of visibleSyncedLines(); track item.index) {
                <div
                  class="dp-btn dp-npl-synced-row"
                  [class.dp-npl-synced-row-active]="item.isActive"
                  [style.opacity]="syncedLineOpacity(item)"
                  (tap)="seekToLine(item.line)"
                >
                  <span class="dp-npl-synced-time">{{ formatTimestamp(item.line.startTimeSeconds) }}</span>
                  <span
                    class="dp-npl-synced-text"
                    [style.fontSize.px]="item.isActive ? activeSyncedFontSize() : sideSyncedFontSize()"
                    [style.color]="item.isActive ? accentColor() : null"
                  >{{ item.line.text || '♪' }}</span>
                </div>
              }
            </div>
          </scroll>
        } @else if (hasPlainLyrics()) {
          <!-- Plain Lyrics Scroll View -->
          <scroll class="dp-npl-scroll">
            <div class="dp-npl-plain-wrap">
              @for (line of plainLines(); track $index) {
                <span
                  class="dp-npl-plain-line"
                  [style.fontSize.px]="plainFontSize()"
                >{{ line || ' ' }}</span>
              }
            </div>
          </scroll>
        } @else {
          <!-- Empty / Not Found State -->
          <div class="dp-npl-center-state">
            <dp-icon name="las la-frown" [size]="36" [color]="secondaryTextColor()" />
            <span class="dp-npl-state-text">{{ t('no-lyrics-found', 'No lyrics were found') }}</span>
            @if (!settingsState().downloadLyricsOnline) {
              <dp-icon-text-button
                icon="las la-globe"
                (pressed)="enableOnlineAndReload()"
              >{{ t('download-lyrics-online', 'Download lyrics online') }}</dp-icon-text-button>
            }
          </div>
        }
      </div>
    </div>
  `,
  styles: [
    `
      dp-now-playing-lyrics {
        display: flex;
        flex-direction: column;
        flex-grow: 1;
        width: 100%;
        height: 100%;
        min-height: 0;
      }

      .dp-npl-root {
        display: flex;
        flex-direction: row;
        flex-grow: 1;
        width: 100%;
        height: 100%;
        min-height: 0;
        padding: 24 44;
        gap: 36;
      }

      .dp-npl-sidebar {
        display: flex;
        flex-direction: column;
        width: 210;
        flex-shrink: 0;
        gap: 12;
      }

      .dp-npl-cover {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 196;
        height: 196;
        border-radius: 10;
        border-width: 1;
        border-color: var(--dp-border-default);
        background-color: var(--dp-surface-3);
        overflow: hidden;
      }

      .dp-npl-cover-img {
        width: 196;
        height: 196;
        object-fit: cover;
      }

      .dp-npl-track-meta {
        display: flex;
        flex-direction: column;
        gap: 2;
      }

      .dp-npl-track-title {
        font-size: 16;
        font-weight: 600;
        color: var(--theme-primary-text);
      }

      .dp-npl-track-artist {
        font-size: 13;
        color: var(--theme-secondary-text);
      }

      .dp-npl-source-row {
        display: flex;
        flex-direction: row;
        align-items: center;
        gap: 6;
      }

      .dp-npl-source-label {
        font-size: 12;
        color: var(--theme-secondary-text);
      }

      .dp-npl-actions {
        display: flex;
        flex-direction: row;
        flex-wrap: wrap;
        align-items: center;
        gap: 8;
        margin-top: 4;
      }

      .dp-npl-mode-btn {
        padding: 6 10;
        border-radius: 4;
        border-width: 1;
        border-color: var(--theme-button-border);
        background-color: transparent;
      }

      .dp-npl-mode-btn:hover {
        background-color: var(--theme-hovered-item-background);
      }

      .dp-npl-mode-btn-text {
        font-size: 12;
        color: var(--theme-primary-text);
      }

      .dp-npl-content {
        display: flex;
        flex-direction: column;
        flex-grow: 1;
        min-width: 0;
        min-height: 0;
      }

      .dp-npl-scroll {
        width: 100%;
        height: 100%;
        flex-grow: 1;
      }

      .dp-npl-synced-list {
        display: flex;
        flex-direction: column;
        width: 100%;
        gap: 10;
        padding: 12 8 40 8;
      }

      .dp-npl-synced-focused {
        justify-content: center;
        padding-top: 28;
      }

      .dp-npl-synced-row {
        display: flex;
        flex-direction: row;
        align-items: baseline;
        justify-content: flex-start;
        width: 100%;
        gap: 12;
        padding: 8 12;
        border-radius: 8;
        border-width: 1;
        border-color: transparent;
        background-color: transparent;
      }

      .dp-npl-synced-row:hover {
        background-color: var(--dp-hover-bg);
      }

      .dp-npl-synced-row-active {
        background-color: var(--dp-accent-soft);
        border-color: var(--dp-border-accent);
      }

      .dp-npl-synced-time {
        width: 46;
        flex-shrink: 0;
        font-size: 11;
        font-weight: 500;
        color: var(--dp-text-muted);
        text-align: right;
      }

      .dp-npl-synced-text {
        flex-grow: 1;
        font-weight: 500;
        color: var(--theme-primary-text);
      }

      .dp-npl-plain-wrap {
        display: flex;
        flex-direction: column;
        gap: 6;
        padding: 4 12 48 4;
      }

      .dp-npl-plain-line {
        color: var(--theme-primary-text);
      }

      .dp-npl-center-state {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        flex-grow: 1;
        gap: 12;
      }

      .dp-npl-state-text {
        font-size: 14;
        color: var(--theme-secondary-text);
      }
    `,
  ],
})
export class NowPlayingLyricsComponent {
  readonly isLoading = signal<boolean>(false);
  readonly lyrics = signal<LyricsModel | undefined>(undefined);
  readonly showAllSyncedLines = signal<boolean>(false);

  private loadToken = 0;

  readonly settingsState = computed(() => this.settings.settings());
  readonly playbackState = computed(() => this.playbackService.state());
  readonly currentTrack = computed(() => this.playbackState().currentTrack);

  readonly accentColor = computed(
    () => this.appearanceService.tokens()['--theme-accent-color'] ?? '#4883e0',
  );
  readonly secondaryTextColor = computed(
    () => this.appearanceService.tokens()['--theme-secondary-text'] ?? '#7f7f7f',
  );

  readonly coverArtPath = computed<string>(() =>
    this.mediaHelper.resolveTrackCoverArtPath(this.currentTrack()),
  );

  readonly hasSyncedLines = computed<boolean>(
    () => (this.lyrics()?.syncedLines.length ?? 0) > 0,
  );

  readonly useRichSyncedView = computed<boolean>(
    () => this.settingsState().showRichLyrics && this.hasSyncedLines(),
  );

  readonly hasPlainLyrics = computed<boolean>(
    () => Boolean(this.lyrics()?.plainText?.trim()),
  );

  readonly plainLines = computed<string[]>(() =>
    (this.lyrics()?.plainText ?? '').split(/\r?\n/),
  );

  readonly activeLineIndex = computed<number>(() => {
    const lines = this.lyrics()?.syncedLines ?? [];
    if (lines.length === 0) return -1;
    return LyricsParser.getActiveLineIndex(lines, this.playbackState().progress.progressSeconds);
  });

  readonly visibleSyncedLines = computed<DisplayedSyncedLine[]>(() => {
    const lines = this.lyrics()?.syncedLines ?? [];
    if (lines.length === 0) return [];
    const activeIdx = this.activeLineIndex();

    if (this.showAllSyncedLines()) {
      return lines.map((line, index) => ({
        index,
        line,
        isActive: index === activeIdx,
        distance: activeIdx >= 0 ? Math.abs(index - activeIdx) : 0,
      }));
    }

    const lineCount = Math.max(1, Math.floor(this.settingsState().richLyricsLineCount || 2));
    const anchor = activeIdx >= 0 ? activeIdx : 0;
    const total = lines.length;
    const availablePrev = Math.min(lineCount, anchor);
    const availableNext = Math.min(lineCount, total - 1 - anchor);
    const prevCount = Math.min(lineCount + (lineCount - availableNext), anchor);
    const nextCount = Math.min(lineCount + (lineCount - availablePrev), total - 1 - anchor);

    const start = Math.max(0, anchor - prevCount);
    const end = Math.min(total - 1, anchor + nextCount);
    const result: DisplayedSyncedLine[] = [];
    for (let i = start; i <= end; i++) {
      result.push({
        index: i,
        line: lines[i],
        isActive: i === activeIdx,
        distance: Math.abs(i - anchor),
      });
    }
    return result;
  });

  readonly activeSyncedFontSize = computed<number>(() => {
    const scale = Math.max(0.75, Math.min(3, Number(this.settingsState().richLyricsFontSize) || 1));
    return Math.round(22 * scale);
  });

  readonly sideSyncedFontSize = computed<number>(() => {
    const scale = Math.max(0.75, Math.min(3, Number(this.settingsState().richLyricsFontSize) || 1));
    return Math.round(16 * scale);
  });

  readonly plainFontSize = computed<number>(() => {
    const scale = Math.max(0.75, Math.min(3, Number(this.settingsState().richLyricsFontSize) || 1));
    return Math.round(15 * scale);
  });

  readonly sourceLabel = computed<string>(() => {
    const model = this.lyrics();
    if (!model || model.sourceType === LyricsSourceType.None) {
      return this.t('no-lyrics', 'No lyrics');
    }
    if (model.sourceType === LyricsSourceType.Embedded) {
      return this.t('embedded-lyrics', 'Embedded lyrics');
    }
    if (model.sourceType === LyricsSourceType.Lrc) {
      return this.t('lrc-lyrics', 'LRC file');
    }
    if (model.sourceType === LyricsSourceType.Srt) {
      return this.t('srt-lyrics', 'SRT file');
    }
    if (model.sourceName) {
      return model.sourceName;
    }
    return this.t('online-lyrics', 'Online lyrics');
  });

  readonly sourceIcon = computed<string>(() => {
    const model = this.lyrics();
    if (!model || model.sourceType === LyricsSourceType.None) return 'las la-frown';
    if (model.sourceType === LyricsSourceType.Embedded) return 'las la-check';
    if (model.sourceType === LyricsSourceType.Lrc || model.sourceType === LyricsSourceType.Srt) {
      return 'las la-file-alt';
    }
    return 'las la-globe';
  });

  constructor(
    private readonly playbackService: PlaybackService,
    private readonly lyricsService: LyricsService,
    private readonly settings: SettingsService,
    private readonly appearanceService: AppearanceService,
    private readonly translator: TranslatorService,
    private readonly mediaHelper: PlayerMediaHelperService,
  ) {
    effect(() => {
      const track = this.currentTrack();
      // Also re-evaluate when showRichLyrics or downloadLyricsOnline toggles
      void this.settingsState().showRichLyrics;
      void this.settingsState().downloadLyricsOnline;
      void this.loadForTrackAsync(track);
    });
  }

  t(key: string, fallback: string): string {
    const val = this.translator.get(key);
    return val === key ? fallback : val;
  }

  formatTimestamp(seconds: number): string {
    return FormatHelper.formatTrackDuration(seconds);
  }

  syncedLineOpacity(item: DisplayedSyncedLine): number {
    if (item.isActive) return 1;
    if (this.showAllSyncedLines()) return 0.72;
    return Math.max(0.32, 0.85 - item.distance * 0.16);
  }

  seekToLine(line: SyncedLyricLine): void {
    void this.playbackService.skipToSecondsAsync(line.startTimeSeconds);
  }

  toggleShowAllSynced(): void {
    this.showAllSyncedLines.update((v) => !v);
  }

  reloadLyrics(): void {
    void this.loadForTrackAsync(this.currentTrack());
  }

  enableOnlineAndReload(): void {
    this.settings.set('downloadLyricsOnline', true);
    void this.loadForTrackAsync(this.currentTrack());
  }

  private async loadForTrackAsync(track: TrackModel | undefined): Promise<void> {
    const token = ++this.loadToken;
    if (!track) {
      this.lyrics.set(undefined);
      this.isLoading.set(false);
      return;
    }

    this.isLoading.set(true);
    try {
      const result = await this.lyricsService.getLyricsAsync(track);
      if (token === this.loadToken) {
        this.lyrics.set(result);
      }
    } catch {
      if (token === this.loadToken) {
        this.lyrics.set(LyricsService.empty(track.path));
      }
    } finally {
      if (token === this.loadToken) {
        this.isLoading.set(false);
      }
    }
  }
}
