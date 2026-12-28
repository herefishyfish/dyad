import {
  ChangeDetectionStrategy,
  Component,
  Inject,
  NO_ERRORS_SCHEMA,
  Optional,
  ViewEncapsulation,
  computed,
  effect,
  signal,
} from '@angular/core';
import {
  AppearanceService,
  ArtistInformation,
  ArtistInformationService,
  DYAD_SYSTEM_INTEGRATION,
  ISystemIntegration,
  LASTFM_API_CONFIG,
  PlaybackService,
  SettingsService,
  SimilarArtist,
  TranslatorService,
} from '@dyad/core';
import {
  DpIconComponent,
  DpIconTextButtonComponent,
  DpToggleSwitchComponent,
} from '@dyad/ui';
import { PlayerActionsService } from './player-actions.service';
import { PlayerMediaHelperService } from './player-media-helper.service';

/**
 * Now Playing Artist Information sub-page:
 * displays Last.fm biography, artist photo, external Last.fm link,
 * and clickable Similar Artists cards (jump to artist in collection or open link).
 */
@Component({
  selector: 'dp-now-playing-artist-info',
  standalone: true,
  imports: [DpIconComponent, DpIconTextButtonComponent, DpToggleSwitchComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: `
    <div class="dp-npai-root">
      @if (!settingsState().downloadArtistInformationFromLastFm) {
        <!-- Disabled prompt matching upstream Dyad -->
        <div class="dp-npai-disabled-wrap">
          <span class="dp-npai-disabled-title">{{ t('artist-information', 'Artist information') }}</span>
          <span class="dp-npai-disabled-desc">
            {{ t('downloading-of-artist-information-from-lastfm-disabled', 'Downloading of artist information from Last.fm is currently disabled. You can enable it here or in the settings.') }}
          </span>
          <div class="dp-npai-disabled-toggle">
            <dp-toggle-switch
              [checked]="settingsState().downloadArtistInformationFromLastFm"
              [thick]="settingsState().useThickSliders"
              [label]="t('download-artist-information-from-lastfm', 'Download artist information from Last.fm')"
              (checkedChange)="onEnableLastFm($event)"
            />
          </div>
        </div>
      } @else {
        <div class="dp-npai-layout">
          <!-- Left Artist Column -->
          <div class="dp-npai-artist-col">
            <div
              class="dp-npai-portrait"
              [style.borderRadius.px]="settingsState().showSquareImages ? 0 : 90"
            >
              @if (resolvedArtistImage()) {
                <img
                  class="dp-npai-portrait-img"
                  [src]="resolvedArtistImage()"
                  [style.borderRadius.px]="settingsState().showSquareImages ? 0 : 90"
                />
              } @else {
                <dp-icon name="las la-user" [size]="56" [color]="secondaryTextColor()" />
              }
            </div>

            <div class="dp-btn dp-npai-name-btn" (tap)="onJumpToArtist(displayArtistName())">
              <span class="dp-npai-artist-name">{{ displayArtistName() }}</span>
            </div>

            @if (artistInfo()?.url) {
              <dp-icon-text-button
                icon="las la-external-link-alt"
                (pressed)="openUrl(artistInfo()!.url)"
              >{{ t('read-more-on-lastfm', 'Read more on Last.fm') }}</dp-icon-text-button>
            }
          </div>

          <!-- Right Biography & Similar Artists -->
          <div class="dp-npai-body-col">
            @if (isLoading()) {
              <div class="dp-npai-center-state">
                <dp-icon name="las la-sync" [size]="28" [spin]="true" [color]="accentColor()" />
                <span class="dp-npai-muted">{{ t('loading', 'Loading artist information...') }}</span>
              </div>
            } @else {
              <scroll class="dp-npai-scroll">
                <div class="dp-npai-scroll-inner">
                  @if (biographyText()) {
                    <span class="dp-npai-bio">{{ biographyText() }}</span>
                  } @else {
                    <span class="dp-npai-muted">{{ t('no-biography-found', 'No biography was found') }}</span>
                  }

                  @if (similarArtists().length > 0) {
                    <div class="dp-npai-similar-section">
                      <span class="dp-npai-section-title">{{ t('similar', 'Similar') }}</span>
                      <div class="dp-npai-similar-grid">
                        @for (similar of similarArtists(); track similar.name) {
                          <div class="dp-btn dp-npai-similar-card" (tap)="onSimilarArtistTap(similar)">
                            <div
                              class="dp-npai-similar-thumb"
                              [style.borderRadius.px]="settingsState().showSquareImages ? 0 : 28"
                            >
                              @if (similar.imageUrl) {
                                <img
                                  class="dp-npai-similar-img"
                                  [src]="similar.imageUrl"
                                  [style.borderRadius.px]="settingsState().showSquareImages ? 0 : 28"
                                />
                              } @else {
                                <dp-icon name="las la-user" [size]="22" [color]="secondaryTextColor()" />
                              }
                            </div>
                            <span class="dp-npai-similar-name">{{ similar.name }}</span>
                            @if (similar.url) {
                              <div
                                class="dp-btn dp-npai-similar-ext"
                                (tap)="onSimilarExternalTap($event, similar)"
                              >
                                <dp-icon name="las la-external-link-alt" [size]="12" [color]="secondaryTextColor()" />
                              </div>
                            }
                          </div>
                        }
                      </div>
                    </div>
                  }
                </div>
              </scroll>
            }
          </div>
        </div>
      }
    </div>
  `,
  styles: [
    `
      dp-now-playing-artist-info {
        display: flex;
        flex-direction: column;
        flex-grow: 1;
        width: 100%;
        height: 100%;
        min-height: 0;
      }

      .dp-npai-root {
        display: flex;
        flex-direction: column;
        flex-grow: 1;
        width: 100%;
        height: 100%;
        min-height: 0;
        padding: 24 44;
      }

      .dp-npai-disabled-wrap {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        justify-content: center;
        flex-grow: 1;
        max-width: 520;
        align-self: center;
        gap: 12;
      }

      .dp-npai-disabled-title {
        font-size: 24;
        font-weight: 300;
        color: var(--theme-primary-text);
      }

      .dp-npai-disabled-desc {
        font-size: 13;
        color: var(--theme-secondary-text);
      }

      .dp-npai-disabled-toggle {
        margin-top: 6;
      }

      .dp-npai-layout {
        display: flex;
        flex-direction: row;
        flex-grow: 1;
        width: 100%;
        height: 100%;
        min-height: 0;
        gap: 36;
      }

      .dp-npai-artist-col {
        display: flex;
        flex-direction: column;
        align-items: center;
        width: 210;
        flex-shrink: 0;
        gap: 14;
      }

      .dp-npai-portrait {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 180;
        height: 180;
        border-width: 1;
        border-color: var(--dp-border-default);
        background-color: var(--dp-surface-3);
        overflow: hidden;
      }

      .dp-npai-portrait-img {
        width: 180;
        height: 180;
        object-fit: cover;
      }

      .dp-npai-name-btn {
        padding: 4 8;
        border-radius: 6;
        background-color: transparent;
      }

      .dp-npai-name-btn:hover {
        background-color: var(--theme-hovered-item-background);
      }

      .dp-npai-artist-name {
        font-size: 20;
        font-weight: 400;
        color: var(--theme-primary-text);
        text-align: center;
      }

      .dp-npai-body-col {
        display: flex;
        flex-direction: column;
        flex-grow: 1;
        min-width: 0;
        min-height: 0;
      }

      .dp-npai-center-state {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        flex-grow: 1;
        gap: 10;
      }

      .dp-npai-scroll {
        width: 100%;
        height: 100%;
        flex-grow: 1;
      }

      .dp-npai-scroll-inner {
        display: flex;
        flex-direction: column;
        gap: 20;
        padding: 4 12 48 4;
      }

      .dp-npai-bio {
        font-size: 14;
        color: var(--theme-primary-text);
      }

      .dp-npai-muted {
        font-size: 14;
        color: var(--theme-secondary-text);
      }

      .dp-npai-similar-section {
        display: flex;
        flex-direction: column;
        gap: 12;
      }

      .dp-npai-section-title {
        font-size: 18;
        font-weight: 400;
        color: var(--theme-primary-text);
      }

      .dp-npai-similar-grid {
        display: flex;
        flex-direction: row;
        flex-wrap: wrap;
        gap: 10;
      }

      .dp-npai-similar-card {
        display: flex;
        flex-direction: row;
        align-items: center;
        gap: 10;
        padding: 8 12;
        border-radius: 10;
        background-color: var(--dp-surface-2);
        border-width: 1;
        border-color: var(--dp-border-subtle);
      }

      .dp-npai-similar-card:hover {
        background-color: var(--dp-hover-bg);
        border-color: var(--dp-border-default);
      }

      .dp-npai-similar-thumb {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 40;
        height: 40;
        flex-shrink: 0;
        border-width: 1;
        border-color: var(--dp-border-subtle);
        background-color: var(--dp-surface-3);
        overflow: hidden;
      }

      .dp-npai-similar-img {
        width: 40;
        height: 40;
        object-fit: cover;
      }

      .dp-npai-similar-name {
        font-size: 13;
        font-weight: 600;
        color: var(--theme-primary-text);
      }

      .dp-npai-similar-ext {
        width: 24;
        height: 24;
        border-radius: 12;
        background-color: transparent;
      }

      .dp-npai-similar-ext:hover {
        background-color: var(--theme-hovered-item-background);
      }
    `,
  ],
})
export class NowPlayingArtistInfoComponent {
  readonly isLoading = signal<boolean>(false);
  readonly artistInfo = signal<ArtistInformation | undefined>(undefined);

  private loadToken = 0;

  readonly settingsState = computed(() => this.settings.settings());
  readonly currentTrack = computed(() => this.playbackService.state().currentTrack);

  readonly accentColor = computed(
    () => this.appearanceService.tokens()['--theme-accent-color'] ?? '#4883e0',
  );
  readonly secondaryTextColor = computed(
    () => this.appearanceService.tokens()['--theme-secondary-text'] ?? '#7f7f7f',
  );

  readonly activeArtistName = computed<string>(() => {
    const track = this.currentTrack();
    if (!track) return '';
    return (track.rawFirstArtist || track.artists[0] || '').trim();
  });

  readonly displayArtistName = computed<string>(() => {
    return (
      this.artistInfo()?.name ||
      this.activeArtistName() ||
      this.t('unknown-artist', 'Unknown artist')
    );
  });

  readonly resolvedArtistImage = computed<string>(() => {
    const remote = this.artistInfo()?.imageUrl;
    if (remote) return remote;
    return this.mediaHelper.resolveArtistImagePath(this.activeArtistName());
  });

  readonly biographyText = computed<string>(() => {
    const info = this.artistInfo();
    if (!info) return '';
    return (info.biographyContent || info.biographySummary || '').trim();
  });

  readonly similarArtists = computed<SimilarArtist[]>(
    () => this.artistInfo()?.similarArtists ?? [],
  );

  constructor(
    private readonly playbackService: PlaybackService,
    private readonly artistInformationService: ArtistInformationService,
    private readonly settings: SettingsService,
    private readonly appearanceService: AppearanceService,
    private readonly translator: TranslatorService,
    private readonly playerActions: PlayerActionsService,
    private readonly mediaHelper: PlayerMediaHelperService,
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
  ) {
    effect(() => {
      const enabled = this.settingsState().downloadArtistInformationFromLastFm;
      const artistName = this.activeArtistName();
      if (!enabled || !artistName) {
        this.artistInfo.set(undefined);
        this.isLoading.set(false);
        return;
      }
      void this.loadArtistInfoAsync(artistName);
    });
  }

  t(key: string, fallback: string): string {
    const val = this.translator.get(key);
    return val === key ? fallback : val;
  }

  onEnableLastFm(enabled: boolean): void {
    this.settings.set('downloadArtistInformationFromLastFm', enabled);
  }

  onJumpToArtist(name: string): void {
    this.playerActions.navigateToArtist(name);
  }

  onSimilarArtistTap(similar: SimilarArtist): void {
    if (similar.name) {
      this.playerActions.navigateToArtist(similar.name);
    } else if (similar.url) {
      this.openUrl(similar.url);
    }
  }

  onSimilarExternalTap(event: { stopPropagation?: () => void }, similar: SimilarArtist): void {
    event?.stopPropagation?.();
    if (similar.url) {
      this.openUrl(similar.url);
    }
  }

  openUrl(url: string): void {
    if (!url) return;
    void this.system?.openExternalUrlAsync(url);
  }

  private async loadArtistInfoAsync(artistName: string): Promise<void> {
    const token = ++this.loadToken;
    this.isLoading.set(true);
    try {
      const info = await this.artistInformationService.getArtistInformationAsync(artistName);
      if (token === this.loadToken) {
        this.artistInfo.set(info);
      }
    } catch {
      if (token === this.loadToken) {
        this.artistInfo.set(undefined);
      }
    } finally {
      if (token === this.loadToken) {
        this.isLoading.set(false);
      }
    }
  }
}
