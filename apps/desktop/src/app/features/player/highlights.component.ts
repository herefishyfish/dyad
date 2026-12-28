import {
  ChangeDetectionStrategy,
  Component,
  Inject,
  NO_ERRORS_SCHEMA,
  OnDestroy,
  Optional,
  ViewEncapsulation,
  computed,
  signal,
} from '@angular/core';
import { Subscription } from 'rxjs';
import {
  AppearanceService,
  DYAD_DESKTOP_WINDOW,
  IDesktopWindow,
  PlaybackService,
  SettingsService,
  TranslatorService,
} from '@dyad/core';
import {
  DpIconComponent,
  DpWindowControlsComponent,
} from '@dyad/ui';
import { CollectionPlaybackPaneComponent } from './collection-playback-pane.component';
import { PlayerActionsService } from './player-actions.service';
import { HighlightAlbumItem, PlayerMediaHelperService } from './player-media-helper.service';
import { DpWindowDragRegionDirective } from '../chrome/window-drag-region.directive';

/**
 * Highlights page (`/highlights`):
 * Top window chrome + responsive visual collage grid of the top 12 most-played albums
 * (with album art, play count badge, hover play overlay, click to play album)
 * + bottom `<dp-collection-playback-pane>`.
 */
@Component({
  selector: 'dp-highlights',
  standalone: true,
  imports: [
    DpIconComponent,
    DpWindowControlsComponent,
    CollectionPlaybackPaneComponent,
    DpWindowDragRegionDirective,
  ],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: `
    <div class="dp-hl-root">
      <!-- Top Bar -->
      <div class="dp-hl-header">
        <div class="dp-btn dp-hl-back-btn" (tap)="onNavigateBack()">
          <dp-icon name="las la-arrow-left" [size]="18" />
        </div>

        <div class="dp-hl-title-group">
          <span class="dp-hl-title">{{ t('highlights', 'Highlights') }}</span>
          <span class="dp-hl-subtitle">Top {{ mostPlayedAlbums().length }} {{ t('albums', 'Albums') }}</span>
        </div>

        <div
          class="dp-hl-drag-spacer"
          dpWindowDragRegion
          [dpDragRightInset]="8"
        ></div>

        <div class="dp-btn dp-hl-header-btn" (tap)="refreshAlbums()">
          <dp-icon name="las la-sync-alt" [size]="15" />
        </div>

        <div class="dp-btn dp-hl-header-btn" (tap)="onSwitchToCoverPlayer()">
          <dp-icon name="las la-compress-arrows-alt" [size]="16" />
        </div>

        @if (!settingsState().useSystemTitleBar) {
          <dp-window-controls
            [isMaximized]="isMaximized()"
            (minimizeClick)="onMinimize()"
            (maximizeRestoreClick)="onToggleMaximize()"
            (closeClick)="onClose()"
          />
        }
      </div>

      <!-- Responsive Top 12 Most-Played Collage Grid -->
      <scroll class="dp-hl-scroll">
        <div class="dp-hl-body">
          @if (mostPlayedAlbums().length === 0) {
            <div class="dp-hl-empty">
              <dp-icon name="las la-chart-pie" [size]="48" [color]="secondaryTextColor()" />
              <span class="dp-hl-empty-title">{{ t('highlights', 'Highlights') }}</span>
              <span class="dp-hl-empty-sub">Play music in your collection to populate your top 12 albums.</span>
            </div>
          } @else {
            <!-- Featured Top 2 Row + Collage Grid of Remaining Albums -->
            <div class="dp-hl-collage">
              @for (item of mostPlayedAlbums(); track item.album.albumKey; let idx = $index) {
                <div
                  class="dp-btn dp-hl-card"
                  [class.dp-hl-card-featured]="idx < 2"
                  [style.borderRadius.px]="settingsState().showSquareImages ? 0 : 10"
                  (tap)="onPlayAlbum(item)"
                  (pointerenter)="hoveredKey.set(item.album.albumKey)"
                  (pointerleave)="onCardPointerLeave(item.album.albumKey)"
                >
                  <!-- Album Cover or Tinted Placeholder -->
                  <div
                    class="dp-hl-cover-box"
                    [style.backgroundColor]="item.coverPath ? null : item.fallbackTint"
                    [style.borderRadius.px]="settingsState().showSquareImages ? 0 : 10"
                  >
                    @if (item.coverPath) {
                      <img
                        class="dp-hl-cover-img"
                        [src]="item.coverPath"
                        [style.borderRadius.px]="settingsState().showSquareImages ? 0 : 10"
                      />
                    } @else {
                      <dp-icon name="las la-compact-disc" [size]="idx < 2 ? 64 : 44" color="#ffffff" />
                    }

                    <!-- Rank & Play Count Badge -->
                    <div class="dp-hl-badge">
                      <span class="dp-hl-badge-rank">#{{ idx + 1 }}</span>
                      <span class="dp-hl-badge-plays">{{ item.album.playCount }} {{ t('plays', 'Plays') }}</span>
                    </div>

                    <!-- Hover Play Overlay -->
                    @if (hoveredKey() === item.album.albumKey) {
                      <div class="dp-hl-hover-overlay">
                        <div class="dp-hl-play-circle" [style.backgroundColor]="accentColor()">
                          <dp-icon name="las la-play" [size]="22" [color]="primaryButtonTextColor()" />
                        </div>
                      </div>
                    }

                    <!-- Bottom Scrim Caption -->
                    <div class="dp-hl-caption">
                      <span class="dp-hl-album-title">{{ item.album.albumTitle }}</span>
                      <span class="dp-hl-album-artist">{{ item.album.albumArtists.join(', ') }}</span>
                    </div>
                  </div>
                </div>
              }
            </div>
          }
        </div>
      </scroll>

      <!-- Bottom Playback Dock -->
      <dp-collection-playback-pane
        [showVisualizer]="true"
        [visualizerHeight]="36"
        [showHighlightsButton]="false"
      />
    </div>
  `,
  styles: [
    `
      dp-highlights {
        display: flex;
        flex-direction: column;
        width: 100%;
        height: 100%;
        flex-grow: 1;
        min-height: 0;
      }

      .dp-hl-root {
        display: flex;
        flex-direction: column;
        width: 100%;
        height: 100%;
        flex-grow: 1;
        min-height: 0;
        background-color: var(--theme-main-background);
      }

      .dp-hl-header {
        display: flex;
        flex-direction: row;
        align-items: center;
        width: 100%;
        height: 46;
        flex-shrink: 0;
        padding: 0 8;
        gap: 10;
        background-color: var(--dp-surface-2);
        border-bottom-width: 1;
        border-bottom-color: var(--dp-border-subtle);
      }

      .dp-hl-back-btn {
        width: 38;
        height: 36;
        border-radius: 6;
        background-color: transparent;
        color: var(--theme-primary-text);
      }

      .dp-hl-back-btn:hover {
        background-color: var(--theme-hovered-item-background);
      }

      .dp-hl-title-group {
        display: flex;
        flex-direction: row;
        align-items: baseline;
        gap: 10;
        flex-shrink: 0;
      }

      .dp-hl-title {
        font-size: 16;
        font-weight: 700;
        color: var(--theme-primary-text);
      }

      .dp-hl-subtitle {
        font-size: 12;
        color: var(--theme-secondary-text);
      }

      .dp-hl-drag-spacer {
        flex-grow: 1;
        height: 100%;
        background-color: transparent;
      }

      .dp-hl-header-btn {
        width: 34;
        height: 32;
        border-radius: 6;
        background-color: transparent;
        color: var(--theme-window-button-icon);
      }

      .dp-hl-header-btn:hover {
        background-color: var(--theme-hovered-item-background);
      }

      .dp-hl-scroll {
        flex-grow: 1;
        width: 100%;
        min-height: 0;
      }

      .dp-hl-body {
        display: flex;
        flex-direction: column;
        width: 100%;
        padding: 20 24 28 24;
      }

      .dp-hl-empty {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        padding: 80 24;
        gap: 10;
      }

      .dp-hl-empty-title {
        font-size: 20;
        font-weight: 400;
        color: var(--theme-primary-text);
      }

      .dp-hl-empty-sub {
        font-size: 13;
        color: var(--theme-secondary-text);
      }

      .dp-hl-collage {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 14;
        width: 100%;
      }

      .dp-hl-card {
        display: flex;
        flex-direction: column;
        align-items: stretch;
        justify-content: stretch;
        height: 186;
        background-color: transparent;
        overflow: hidden;
      }

      .dp-hl-card-featured {
        grid-column: span 2;
        height: 236;
      }

      .dp-hl-cover-box {
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        height: 100%;
        border-width: 1;
        border-color: var(--dp-border-default);
        background-color: var(--dp-surface-3);
        overflow: hidden;
      }

      .dp-hl-cover-img {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }

      .dp-hl-badge {
        position: absolute;
        top: 8;
        left: 8;
        display: flex;
        flex-direction: row;
        align-items: center;
        gap: 6;
        padding: 3 8;
        border-radius: 999;
        background-color: var(--dp-scrim-strong);
        border-width: 1;
        border-color: var(--dp-border-subtle);
      }

      .dp-hl-badge-rank {
        font-size: 11;
        font-weight: 700;
        color: var(--theme-accent-color);
      }

      .dp-hl-badge-plays {
        font-size: 11;
        font-weight: 600;
        color: #ffffff;
      }

      .dp-hl-hover-overlay {
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        background-color: rgba(0, 0, 0, 0.42);
      }

      .dp-hl-play-circle {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 52;
        height: 52;
        border-radius: 26;
        background-color: var(--theme-accent-color);
      }

      .dp-hl-caption {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        display: flex;
        flex-direction: column;
        gap: 2;
        padding: 8 10;
        background-color: rgba(0, 0, 0, 0.68);
      }

      .dp-hl-album-title {
        font-size: 13;
        font-weight: 700;
        color: #ffffff;
      }

      .dp-hl-album-artist {
        font-size: 11;
        color: #d0d0d0;
      }
    `,
  ],
})
export class HighlightsComponent implements OnDestroy {
  readonly mostPlayedAlbums = signal<HighlightAlbumItem[]>([]);
  readonly hoveredKey = signal<string | null>(null);
  readonly isMaximized = signal<boolean>(false);

  private readonly subs = new Subscription();

  readonly settingsState = computed(() => this.settings.settings());
  readonly accentColor = computed(
    () => this.appearanceService.tokens()['--theme-accent-color'] ?? '#4883e0',
  );
  readonly primaryButtonTextColor = computed(
    () => this.appearanceService.tokens()['--theme-primary-button-text'] ?? '#ffffff',
  );
  readonly secondaryTextColor = computed(
    () => this.appearanceService.tokens()['--theme-secondary-text'] ?? '#7f7f7f',
  );

  constructor(
    private readonly playbackService: PlaybackService,
    private readonly settings: SettingsService,
    private readonly appearanceService: AppearanceService,
    private readonly translator: TranslatorService,
    private readonly playerActions: PlayerActionsService,
    private readonly mediaHelper: PlayerMediaHelperService,
    @Optional() @Inject(DYAD_DESKTOP_WINDOW) private readonly desktopWindow?: IDesktopWindow,
  ) {
    this.refreshAlbums();

    this.subs.add(
      this.playbackService.playbackStarted$.subscribe(() => {
        this.refreshAlbums();
      }),
    );

    if (this.desktopWindow) {
      this.subs.add(
        this.desktopWindow.isMaximized$.subscribe((max) => this.isMaximized.set(max)),
      );
    }
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  t(key: string, fallback: string): string {
    const val = this.translator.get(key);
    return val === key ? fallback : val;
  }

  refreshAlbums(): void {
    this.mostPlayedAlbums.set(this.mediaHelper.getMostPlayedAlbums(12));
  }

  onCardPointerLeave(albumKey: string): void {
    if (this.hoveredKey() === albumKey) {
      this.hoveredKey.set(null);
    }
  }

  onPlayAlbum(item: HighlightAlbumItem): void {
    if (item.tracks.length === 0) return;
    void this.playbackService.enqueueAndPlayTracksAsync(item.tracks);
  }

  onNavigateBack(): void {
    this.playerActions.navigateBack();
  }

  onSwitchToCoverPlayer(): void {
    this.playerActions.switchPlayerMode('cover');
  }

  onMinimize(): void {
    this.desktopWindow?.minimize();
  }

  onToggleMaximize(): void {
    this.desktopWindow?.toggleMaximize();
  }

  onClose(): void {
    this.desktopWindow?.close();
  }
}
