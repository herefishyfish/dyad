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
  PlaybackService,
  SettingsService,
  TranslatorService,
} from '@dyad/core';
import {
  DpIconComponent,
  DpLoveComponent,
  DpLoveState,
  DpRatingComponent,
  DpRatingValue,
} from '@dyad/ui';
import { PlayerActionsService } from './player-actions.service';
import { PlayerMediaHelperService } from './player-media-helper.service';

/**
 * Now Playing Showcase sub-page: large album artwork with zoom preview,
 * prominent title/artist/album/year metadata, and interactive rating & love controls.
 */
@Component({
  selector: 'dp-now-playing-showcase',
  standalone: true,
  imports: [DpIconComponent, DpRatingComponent, DpLoveComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: `
    <div class="dp-nps-root">
      @if (currentTrack(); as track) {
        <div class="dp-nps-stage">
          <!-- Large Album Cover -->
          <div
            class="dp-btn dp-nps-cover-wrap"
            [style.borderRadius.px]="coverRadius()"
            (tap)="openCoverOverlay()"
          >
            @if (coverArtPath()) {
              <img
                class="dp-nps-cover-img"
                [src]="coverArtPath()"
                [style.borderRadius.px]="coverRadius()"
              />
            } @else {
              <div class="dp-nps-cover-placeholder" [style.borderRadius.px]="coverRadius()">
                <dp-icon name="las la-music" [size]="72" [color]="secondaryTextColor()" />
              </div>
            }
          </div>

          <!-- Track Details -->
          <div class="dp-nps-info">
            @if (settingsState().showYearOnNowPlayingPage && track.year > 0) {
              <span class="dp-nps-year">{{ track.year }}</span>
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

            @if (settingsState().showRating || settingsState().showLove) {
              <div class="dp-nps-feedback">
                @if (settingsState().showRating) {
                  <dp-rating
                    [rating]="trackRating()"
                    [size]="18"
                    [accentColor]="accentColor()"
                    (ratingChange)="onRatingChange($event)"
                  />
                }
                @if (settingsState().showLove) {
                  <dp-love
                    [love]="trackLove()"
                    [size]="18"
                    [accentColor]="accentColor()"
                    (loveChange)="onLoveChange($event)"
                  />
                }
              </div>
            }
          </div>
        </div>
      }

      <!-- Fullscreen Cover Art Zoom Overlay -->
      @if (coverOverlayOpen() && coverArtPath()) {
        <div class="dp-nps-overlay" (tap)="closeCoverOverlay()">
          <div class="dp-nps-overlay-frame" (tap)="stopPropagation($event)">
            <img
              class="dp-nps-overlay-img"
              [src]="coverArtPath()"
              [style.borderRadius.px]="settingsState().showSquareImages ? 0 : 14"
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
        align-items: flex-end;
        justify-content: center;
        max-width: 920;
        width: 100%;
        gap: 32;
      }

      .dp-nps-cover-wrap {
        width: 260;
        height: 260;
        flex-shrink: 0;
        background-color: var(--theme-album-cover-background);
        overflow: hidden;
      }

      .dp-nps-cover-img {
        width: 260;
        height: 260;
      }

      .dp-nps-cover-placeholder {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 260;
        height: 260;
        background-color: var(--theme-album-cover-background);
      }

      .dp-nps-info {
        display: flex;
        flex-direction: column;
        justify-content: flex-end;
        flex-grow: 1;
        min-width: 0;
        gap: 6;
        padding-bottom: 6;
      }

      .dp-nps-year {
        font-size: 14;
        font-weight: 600;
        color: var(--theme-accent-color);
      }

      .dp-nps-title {
        font-size: 32;
        font-weight: 300;
        color: var(--theme-primary-text);
      }

      .dp-nps-artists-row {
        display: flex;
        flex-direction: row;
        flex-wrap: wrap;
        align-items: center;
        gap: 2;
      }

      .dp-nps-artist-chip {
        padding: 2 4;
        border-radius: 4;
        background-color: transparent;
      }

      .dp-nps-artist-chip:hover {
        background-color: var(--theme-hovered-item-background);
      }

      .dp-nps-artist-text {
        font-size: 18;
        font-weight: 400;
        color: var(--theme-secondary-text);
      }

      .dp-nps-album {
        font-size: 14;
        color: var(--theme-secondary-text);
        margin-top: 2;
      }

      .dp-nps-feedback {
        display: flex;
        flex-direction: row;
        align-items: center;
        gap: 14;
        margin-top: 12;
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
        background-color: rgba(0, 0, 0, 0.82);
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
      }
    `,
  ],
})
export class NowPlayingShowcaseComponent {
  readonly coverOverlayOpen = signal<boolean>(false);
  private readonly ratingSignal = signal<number>(0);
  private readonly loveSignal = signal<number>(0);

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

  readonly trackRating = computed<number>(() => this.ratingSignal());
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
      this.ratingSignal.set(track?.rating ?? 0);
      this.loveSignal.set(track?.love ?? 0);
      this.coverOverlayOpen.set(false);
    });
  }

  t(key: string, fallback: string): string {
    const val = this.translator.get(key);
    return val === key ? fallback : val;
  }

  onArtistTap(artist: string): void {
    this.playerActions.navigateToArtist(artist);
  }

  onRatingChange(rating: DpRatingValue): void {
    const track = this.currentTrack();
    if (!track) return;
    this.ratingSignal.set(rating);
    void this.mediaHelper.updateTrackRatingAsync(track, rating);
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
