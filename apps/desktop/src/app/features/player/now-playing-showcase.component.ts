import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  NO_ERRORS_SCHEMA,
  ViewChild,
  ViewEncapsulation,
  computed,
  effect,
  signal,
} from '@angular/core';
import {
  AppearanceService,
  PlaybackService,
  SettingsService,
  TranslatorService,
} from '@dyad/core';
import {
  DpIconComponent,
  DpLoveComponent,
  DpLoveState,
  animateDyadCrossfade,
  animateDyadEntrance,
} from '@dyad/ui';
import { PlayerActionsService } from './player-actions.service';
import { PlayerMediaHelperService } from './player-media-helper.service';

/**
 * Now Playing Showcase sub-page: large album artwork with zoom preview,
 * prominent title/artist/album/year metadata, and interactive love control.
 */
@Component({
  selector: 'dp-now-playing-showcase',
  standalone: true,
  imports: [DpIconComponent, DpLoveComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: `
    <div class="dp-nps-root">
      @if (currentTrack(); as track) {
        <div #showcaseStage class="dp-nps-stage">
          <!-- Large Framed Album Cover -->
          <div
            class="dp-btn dp-nps-cover-wrap"
            [class.dp-nps-cover-square]="settingsState().showSquareImages"
            (tap)="openCoverOverlay()"
          >
            @if (coverArtPath()) {
              <img
                class="dp-nps-cover-img"
                [src]="coverArtPath()"
              />
            } @else {
              <div class="dp-nps-cover-placeholder">
                <dp-icon name="las la-music" [size]="72" [color]="secondaryTextColor()" />
              </div>
            }
          </div>

          <!-- Track Details -->
          <div class="dp-nps-info">
            @if (settingsState().showYearOnNowPlayingPage && track.year > 0) {
              <div class="dp-nps-year-pill">
                <span class="dp-nps-year">{{ track.year }}</span>
              </div>
            }

            <span class="dp-nps-title">{{ track.title || t('unknown-title', 'Unknown title') }}</span>

            <div class="dp-nps-artists-row">
              @for (artist of displayArtists(); track artist; let isLast = $last) {
                <div class="dp-btn dp-nps-artist-chip" (tap)="onArtistTap(artist)">
                  <span class="dp-nps-artist-text">{{ artist }}{{ isLast ? '' : ', ' }}</span>
                </div>
              }
            </div>

            @if (settingsState().showAlbumOnNowPlayingPage && track.albumTitle) {
              <span class="dp-nps-album">{{ track.albumTitle }}</span>
            }

            @if (settingsState().showLove) {
              <div class="dp-nps-feedback">
                <dp-love
                  [love]="trackLove()"
                  [size]="18"
                  [accentColor]="accentColor()"
                  (loveChange)="onLoveChange($event)"
                />
              </div>
            }
          </div>
        </div>
      }

      <!-- Fullscreen Cover Art Zoom Overlay -->
      @if (coverOverlayOpen() && coverArtPath()) {
        <div class="dp-nps-overlay" (tap)="closeCoverOverlay()">
          <div #overlayFrame class="dp-nps-overlay-frame" (tap)="stopPropagation($event)">
            <img
              class="dp-nps-overlay-img"
              [class.dp-nps-cover-square]="settingsState().showSquareImages"
              [src]="coverArtPath()"
            />
          </div>
        </div>
      }
    </div>
  `,
  styles: [
    `
      dp-now-playing-showcase {
        display: flex;
        flex-direction: column;
        flex-grow: 1;
        width: 100%;
        height: 100%;
        min-height: 0;
      }

      .dp-nps-root {
        position: relative;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        flex-grow: 1;
        width: 100%;
        height: 100%;
        padding: 24 48;
      }

      .dp-nps-stage {
        display: flex;
        flex-direction: row;
        align-items: center;
        justify-content: center;
        max-width: 940;
        width: 100%;
        gap: 40;
      }

      .dp-nps-cover-wrap {
        width: 276;
        height: 276;
        border-radius: 12;
        border-width: 1;
        border-color: var(--dp-border-strong);
        flex-shrink: 0;
        background-color: var(--dp-surface-3);
        overflow: hidden;
      }

      .dp-nps-cover-wrap:hover {
        border-color: var(--dp-border-accent);
      }

      .dp-nps-cover-square {
        border-radius: 0;
      }

      .dp-nps-cover-img {
        width: 276;
        height: 276;
        object-fit: cover;
      }

      .dp-nps-cover-placeholder {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 276;
        height: 276;
        background-color: var(--dp-surface-3);
      }

      .dp-nps-info {
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: flex-start;
        flex-grow: 1;
        min-width: 0;
        gap: 8;
      }

      .dp-nps-year-pill {
        display: flex;
        flex-direction: row;
        align-items: center;
        padding: 3 10;
        border-radius: 999;
        background-color: var(--dp-accent-soft);
        border-width: 1;
        border-color: var(--dp-border-accent);
      }

      .dp-nps-year {
        font-size: 11;
        font-weight: 700;
        letter-spacing: 0.04em;
        color: var(--theme-accent-color);
      }

      .dp-nps-title {
        font-size: 30;
        font-weight: 700;
        letter-spacing: -0.025em;
        color: var(--dp-text-primary);
      }

      .dp-nps-artists-row {
        display: flex;
        flex-direction: row;
        flex-wrap: wrap;
        align-items: center;
        gap: 2;
      }

      .dp-nps-artist-chip {
        padding: 3 6;
        margin-left: -6;
        border-radius: 6;
        background-color: transparent;
      }

      .dp-nps-artist-chip:hover {
        background-color: var(--dp-hover-bg);
      }

      .dp-nps-artist-text {
        font-size: 18;
        font-weight: 500;
        color: var(--dp-text-secondary);
      }

      .dp-nps-album {
        font-size: 14;
        color: var(--dp-text-muted);
      }

      .dp-nps-feedback {
        display: flex;
        flex-direction: row;
        align-items: center;
        gap: 14;
        margin-top: 8;
      }

      .dp-nps-overlay {
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        background-color: var(--dp-scrim-strong);
        z-index: 950;
      }

      .dp-nps-overlay-frame {
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20;
      }

      .dp-nps-overlay-img {
        width: 440;
        height: 440;
        border-radius: 14;
        border-width: 1;
        border-color: var(--dp-border-strong);
        object-fit: cover;
      }
    `,
  ],
})
export class NowPlayingShowcaseComponent {
  @ViewChild('showcaseStage') showcaseStageRef?: ElementRef<unknown>;
  @ViewChild('overlayFrame') overlayFrameRef?: ElementRef<unknown>;

  readonly coverOverlayOpen = signal<boolean>(false);
  private readonly loveSignal = signal<number>(0);
  private lastTrackPath = '';

  readonly settingsState = computed(() => this.settings.settings());
  readonly currentTrack = computed(() => this.playbackService.state().currentTrack);

  readonly accentColor = computed(
    () => this.appearanceService.tokens()['--theme-accent-color'] ?? '#4883e0',
  );
  readonly secondaryTextColor = computed(
    () => this.appearanceService.tokens()['--theme-secondary-text'] ?? '#7f7f7f',
  );

  readonly coverRadius = computed<number>(() => (this.settingsState().showSquareImages ? 0 : 10));

  readonly coverArtPath = computed<string>(() =>
    this.mediaHelper.resolveTrackCoverArtPath(this.currentTrack()),
  );

  readonly displayArtists = computed<string[]>(() => {
    const track = this.currentTrack();
    if (!track || track.artists.length === 0) {
      return [this.t('unknown-artist', 'Unknown artist')];
    }
    return track.artists;
  });

  readonly trackLove = computed<number>(() => this.loveSignal());

  constructor(
    private readonly playbackService: PlaybackService,
    private readonly settings: SettingsService,
    private readonly appearanceService: AppearanceService,
    private readonly translator: TranslatorService,
    private readonly playerActions: PlayerActionsService,
    private readonly mediaHelper: PlayerMediaHelperService,
  ) {
    effect(() => {
      const track = this.currentTrack();
      this.loveSignal.set(track?.love ?? 0);
      this.coverOverlayOpen.set(false);
      const nextPath = track?.path ?? '';
      if (this.lastTrackPath && nextPath && nextPath !== this.lastTrackPath) {
        animateDyadCrossfade(this.showcaseStageRef, { fromY: 6 });
      }
      this.lastTrackPath = nextPath;
    });

    effect(() => {
      if (this.coverOverlayOpen()) {
        animateDyadEntrance(this.overlayFrameRef, 'modal', { deferFrame: true });
      }
    });
  }

  t(key: string, fallback: string): string {
    const val = this.translator.get(key);
    return val === key ? fallback : val;
  }

  onArtistTap(artist: string): void {
    this.playerActions.navigateToArtist(artist);
  }

  onLoveChange(love: DpLoveState): void {
    const track = this.currentTrack();
    if (!track) return;
    this.loveSignal.set(love);
    this.mediaHelper.updateTrackLove(track, love);
  }

  openCoverOverlay(): void {
    if (this.coverArtPath()) {
      this.coverOverlayOpen.set(true);
    }
  }

  closeCoverOverlay(): void {
    this.coverOverlayOpen.set(false);
  }

  stopPropagation(event: { stopPropagation?: () => void }): void {
    event?.stopPropagation?.();
  }
}
