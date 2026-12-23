import { ChangeDetectionStrategy, Component, NO_ERRORS_SCHEMA, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { Playlist, TrackModel } from '@dyad/core';
import { DpAccentButtonComponent, DpIconComponent, DpVirtualListComponent } from '@dyad/ui';
import { MobileAppStateService } from './mobile-app-state.service';

@Component({
  selector: 'dp-mobile-playlists',
  standalone: true,
  imports: [DpIconComponent, DpAccentButtonComponent, DpVirtualListComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="m-page">
      @if (selectedPlaylist(); as playlist) {
        <div class="m-drill-bar" [style.backgroundColor]="state.cardBg()" [style.borderBottomColor]="state.borderColor()">
          <div class="dp-btn m-icon-touch" (tap)="backToList()">
            <dp-icon name="las la-arrow-left" [size]="20" [color]="state.primaryText()" />
          </div>
          <div class="m-drill-meta">
            <span class="m-drill-title" [style.color]="state.primaryText()">{{ playlist.name }}</span>
            <span class="m-drill-sub" [style.color]="state.secondaryText()">{{ playlistTracks().length }} tracks</span>
          </div>
          <div class="dp-btn m-play-pill" [style.backgroundColor]="state.accentColor()" (tap)="playAll()">
            <dp-icon name="las la-play" [size]="16" color="#ffffff" />
            <span class="m-play-pill-text">Play</span>
          </div>
        </div>

        <div class="m-list-fill">
          <dp-virtual-list [items]="playlistTracks()" [itemHeight]="58">
            <ng-template let-track>
              <div class="m-track-row">
                <div class="dp-btn m-track-row-main" (tap)="playTrack(track, $event)">
                  <div class="m-track-thumb" [style.backgroundColor]="state.colorForKey(track.albumKey || track.title)">
                    @if (track.artworkId) {
                      <img class="m-mini-img" [src]="track.artworkId" />
                    } @else {
                      <dp-icon name="las la-music" [size]="16" color="#ffffff" />
                    }
                  </div>
                  <div class="m-track-info">
                    <span class="m-row-title" [style.color]="state.primaryText()">{{ track.title }}</span>
                    <span class="m-row-sub" [style.color]="state.secondaryText()">{{ track.artists.join(', ') }}</span>
                  </div>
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
            [value]="newPlaylistName()"
            (input)="onNameInput($event)"
          />
          <dp-accent-button (pressed)="createPlaylist()">Create</dp-accent-button>
        </div>

        @if (state.playlists().length === 0) {
          <div class="m-empty-state">
            <dp-icon name="las la-list" [size]="40" [color]="state.secondaryText()" />
            <span class="m-empty-title" [style.color]="state.primaryText()">No Playlists Yet</span>
            <span class="m-empty-sub" [style.color]="state.secondaryText()">
              Create a playlist above or place .m3u / .m3u8 / .dspl files in Dyad/Playlists.
            </span>
          </div>
        } @else {
          <div class="m-list-fill">
            <dp-virtual-list [items]="state.playlists()" [itemHeight]="64">
              <ng-template let-pl>
                <div class="dp-btn m-entity-row" (tap)="openPlaylist(pl)">
                  <div class="m-genre-badge" [style.backgroundColor]="state.colorForKey(pl.name)">
                    <dp-icon [name]="pl.isSmartPlaylist ? 'las la-certificate' : 'las la-list'" [size]="18" color="#ffffff" />
                  </div>
                  <div class="m-track-info">
                    <span class="m-row-title" [style.color]="state.primaryText()">{{ pl.name }}</span>
                    <span class="m-row-sub" [style.color]="state.secondaryText()">{{ pl.folderName }} · {{ pl.isSmartPlaylist ? 'Smart Playlist' : 'Playlist' }}</span>
                  </div>
                  <dp-icon name="las la-angle-right" [size]="16" [color]="state.secondaryText()" />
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

  readonly newPlaylistName = signal<string>('');
  readonly selectedPlaylist = signal<Playlist | null>(null);
  readonly playlistTracks = signal<TrackModel[]>([]);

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

  async openPlaylist(playlist: Playlist): Promise<void> {
    this.selectedPlaylist.set(playlist);
    const tracks = await this.state.getTracksForPlaylistAsync(playlist);
    this.playlistTracks.set(tracks);
  }

  backToList(): void {
    this.selectedPlaylist.set(null);
    this.playlistTracks.set([]);
  }

  playAll(): void {
    const list = this.playlistTracks();
    if (list.length > 0) {
      void this.state.playTrackFromListAsync(list, list[0]);
    }
  }

  playTrack(track: TrackModel, event?: unknown): void {
    this.state.handleTrackTap(this.playlistTracks(), track, event);
  }

  openTrackMenu(track: TrackModel, event?: any): void {
    event?.stopPropagation?.();
    this.state.openTrackMenu(track);
  }
}
