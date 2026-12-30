import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  NO_ERRORS_SCHEMA,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Playlist, TrackModel } from '@dyad/core';
import {
  DYAD_MOTION_DURATION,
  DpAccentButtonComponent,
  DpIconComponent,
  DpPlaybackIndicatorComponent,
  DpVirtualListComponent,
} from '@dyad/ui';
import { MobileAppStateService } from './mobile-app-state.service';
import { animateRowTap, animateSlideFadeIn, animateTapBounce } from './mobile-motion';

@Component({
  selector: 'dp-mobile-playlists',
  standalone: true,
  imports: [
    DpIconComponent,
    DpAccentButtonComponent,
    DpPlaybackIndicatorComponent,
    DpVirtualListComponent,
  ],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="m-page">
      @if (selectedPlaylist(); as playlist) {
        <div
          class="m-drill-hero"
          [style.backgroundColor]="state.surface1()"
          [style.borderBottomColor]="state.borderColor()"
        >
          <div class="m-drill-hero-top">
            <div class="dp-btn m-icon-touch" (tap)="tapBackToList($event)">
              <dp-icon name="las la-arrow-left" [size]="20" [color]="state.primaryText()" />
            </div>
            <div
              class="m-genre-badge"
              [style.backgroundColor]="state.colorForKey(playlist.name)"
              [style.borderColor]="state.borderDefault()"
            >
              <dp-icon [name]="playlist.isSmartPlaylist ? 'las la-certificate' : 'las la-list'" [size]="20" color="#ffffff" />
            </div>
            <div class="m-drill-meta">
              <span class="m-drill-title" [style.color]="state.primaryText()">{{ playlist.name }}</span>
              <span class="m-drill-sub" [style.color]="state.secondaryText()">
                {{ playlistTracks().length }} tracks · {{ state.formatTotalDuration(playlistTracks()) }}
              </span>
            </div>
          </div>

          <div class="m-drill-actions">
            <M3Button
              class="m-drill-m3-btn"
              variant="flat"
              text="Play"
              textTransform="none"
              [backgroundColor]="state.accentColor()"
              [color]="state.primaryButtonText()"
              (tap)="playAll($event)"
            />
            <M3Button
              class="m-drill-m3-btn"
              variant="outline"
              text="Shuffle"
              textTransform="none"
              [backgroundColor]="state.secondaryButtonBg()"
              [borderColor]="state.borderDefault()"
              borderWidth="1"
              [color]="state.primaryText()"
              (tap)="shuffleAll($event)"
            />
          </div>
        </div>

        <div class="m-list-fill" #playlistTrackList>
          <dp-virtual-list [items]="playlistTracks()" [itemHeight]="62" [trackBy]="trackByPath">
            <ng-template let-track>
              <div
                class="m-track-row"
                [style.backgroundColor]="isCurrentTrack(track) ? state.selectedBg() : 'transparent'"
              >
                <div class="dp-btn m-track-row-main" (tap)="playTrack(track, $event)">
                  <div
                    class="m-track-thumb"
                    [style.backgroundColor]="state.colorForKey(track.albumKey || track.title)"
                    [style.borderColor]="state.borderColor()"
                  >
                    @if (track.artworkId) {
                      <img class="m-mini-img" [src]="track.artworkId" />
                    } @else if (isCurrentTrack(track)) {
                      <dp-playback-indicator [playing]="state.isBackgroundPlaybackIndicatorActive() && state.activeTab() === 'playlists'" color="#ffffff" />
                    } @else {
                      <dp-icon name="las la-music" [size]="16" color="#ffffff" />
                    }
                  </div>
                  <div class="m-track-info">
                    <span class="m-row-title" [style.color]="isCurrentTrack(track) ? state.accentColor() : state.primaryText()">{{ track.title }}</span>
                    <span class="m-row-sub" [style.color]="state.secondaryText()">{{ track.artists.join(', ') }}</span>
                  </div>
                  @if (isCurrentTrack(track)) {
                    <dp-playback-indicator [playing]="state.isBackgroundPlaybackIndicatorActive() && state.activeTab() === 'playlists'" [color]="state.accentColor()" />
                  }
                  <span class="m-row-dur" [style.color]="state.secondaryText()">{{ state.formatDuration(track.durationInSeconds) }}</span>
                </div>
                <div class="dp-btn m-track-more-btn" (tap)="openTrackMenu(track, $event)">
                  <dp-icon name="las la-ellipsis-v" [size]="18" [color]="state.secondaryText()" />
                </div>
              </div>
            </ng-template>
          </dp-virtual-list>
        </div>
      } @else {
        <div class="m-playlist-toolbar" [style.borderBottomColor]="state.borderColor()">
          <input
            class="m-text-input"
            type="text"
            placeholder="New playlist name..."
            [style.backgroundColor]="state.searchBoxBg()"
            [style.color]="state.primaryText()"
            [style.borderColor]="state.borderDefault()"
            [value]="newPlaylistName()"
            (input)="onNameInput($event)"
          />
          <dp-accent-button (pressed)="createPlaylist()">Create</dp-accent-button>
        </div>

        @if (state.playlists().length === 0) {
          <div class="m-empty-state">
            <div
              class="m-empty-circle"
              [style.backgroundColor]="state.surface2()"
              [style.borderColor]="state.borderColor()"
            >
              <dp-icon name="las la-list" [size]="36" [color]="state.accentColor()" />
            </div>
            <span class="m-empty-title" [style.color]="state.primaryText()">No Playlists Yet</span>
            <span class="m-empty-sub" [style.color]="state.secondaryText()">
              Create a playlist above or place .m3u / .m3u8 / .dspl files in Dyad/Playlists.
            </span>
          </div>
        } @else {
          <div class="m-list-fill">
            <dp-virtual-list [items]="state.playlists()" [itemHeight]="66" [trackBy]="trackByPlaylistPath">
              <ng-template let-pl>
                <div class="dp-btn m-entity-row" (tap)="openPlaylist(pl, $event)">
                  <div
                    class="m-genre-badge"
                    [style.backgroundColor]="state.colorForKey(pl.name)"
                    [style.borderColor]="state.borderColor()"
                  >
                    <dp-icon [name]="pl.isSmartPlaylist ? 'las la-certificate' : 'las la-list'" [size]="18" color="#ffffff" />
                  </div>
                  <div class="m-track-info">
                    <span class="m-row-title" [style.color]="state.primaryText()">{{ pl.name }}</span>
                    <span class="m-row-sub" [style.color]="state.secondaryText()">{{ pl.folderName }} · {{ pl.isSmartPlaylist ? 'Smart Playlist' : 'Playlist' }}</span>
                  </div>
                  <dp-icon name="las la-angle-right" [size]="16" [color]="state.mutedText()" />
                </div>
              </ng-template>
            </dp-virtual-list>
          </div>
        }
      }
    </div>
  `,
})
export class MobilePlaylistsComponent implements OnInit, OnDestroy {
  readonly state = inject(MobileAppStateService);

  private readonly playlistTrackListRef = viewChild<ElementRef>('playlistTrackList');
  private lastOpenedPlaylistPath = '';

  readonly trackByPath = (_index: number, item: TrackModel): string => item.path;
  readonly trackByPlaylistPath = (_index: number, item: Playlist): string => item.path;

  readonly newPlaylistName = signal<string>('');
  readonly selectedPlaylist = signal<Playlist | null>(null);
  readonly playlistTracks = signal<TrackModel[]>([]);
  readonly currentTrackPath = computed(() => this.state.playback.state().currentTrack?.path ?? '');

  constructor() {
    effect(() => {
      const pl = this.selectedPlaylist();
      const listEl = this.playlistTrackListRef();
      if (pl && pl.path !== this.lastOpenedPlaylistPath && listEl) {
        this.lastOpenedPlaylistPath = pl.path;
        animateSlideFadeIn(listEl, 14, DYAD_MOTION_DURATION.normal);
      } else if (!pl) {
        this.lastOpenedPlaylistPath = '';
      }
    });
  }

  ngOnInit(): void {
    this.state.registerPlaylistBackHandler(() => {
      if (this.selectedPlaylist()) {
        this.backToList();
        return true;
      }
      return false;
    });
  }

  ngOnDestroy(): void {
    this.state.registerPlaylistBackHandler(null);
  }

  isCurrentTrack(track: TrackModel): boolean {
    return this.currentTrackPath() === track.path;
  }

  onNameInput(event: any): void {
    const val = event?.target?.value ?? event?.object?.value ?? event?.value ?? '';
    this.newPlaylistName.set(String(val));
  }

  async createPlaylist(): Promise<void> {
    const name = this.newPlaylistName().trim();
    if (!name) return;
    await this.state.createQuickPlaylistAsync(name);
    this.newPlaylistName.set('');
  }

  async openPlaylist(playlist: Playlist, event?: unknown): Promise<void> {
    if (event) {
      animateRowTap(event);
    }
    this.selectedPlaylist.set(playlist);
    const tracks = await this.state.getTracksForPlaylistAsync(playlist);
    this.playlistTracks.set(tracks);
  }

  tapBackToList(event?: unknown): void {
    animateTapBounce(event);
    this.backToList();
  }

  backToList(): void {
    this.selectedPlaylist.set(null);
    this.playlistTracks.set([]);
  }

  playAll(event?: unknown): void {
    animateTapBounce(event);
    const list = this.playlistTracks();
    if (list.length > 0) {
      void this.state.playTrackFromListAsync(list, list[0]);
    }
  }

  shuffleAll(event?: unknown): void {
    animateTapBounce(event);
    void this.state.shuffleTracksAsync(this.playlistTracks());
  }

  playTrack(track: TrackModel, event?: unknown): void {
    if (event) {
      animateRowTap(event);
    }
    this.state.handleTrackTap(this.playlistTracks(), track, event);
  }

  openTrackMenu(track: TrackModel, event?: any): void {
    event?.stopPropagation?.();
    animateTapBounce(event);
    this.state.openTrackMenu(track);
  }
}
