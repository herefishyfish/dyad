import {
  ChangeDetectionStrategy,
  Component,
  NO_ERRORS_SCHEMA,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { Playlist, TrackModel } from '@dyad/core';
import { DpDrawerComponent, DpIconComponent } from '@dyad/ui';
import { MobileAppStateService } from './mobile-app-state.service';
import { animateRowTap } from './mobile-motion';

@Component({
  selector: 'dp-mobile-track-menu-sheet',
  standalone: true,
  imports: [DpDrawerComponent, DpIconComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dp-drawer
      position="bottom"
      [size]="drawerSize()"
      title="Track Options"
      [open]="isOpen()"
      (openChange)="onOpenChange($event)"
    >
      @if (track(); as t) {
        <scroll class="m-scroll-fill">
          <div class="m-tm-body">
            <!-- Track Header Summary -->
            <div class="m-tm-header" [style.borderBottomColor]="state.borderColor()">
              <div
                class="m-track-thumb"
                [style.backgroundColor]="state.colorForKey(t.albumKey || t.title)"
                [style.borderColor]="state.borderColor()"
              >
                @if (t.artworkId) {
                  <img class="m-mini-img" [src]="t.artworkId" />
                } @else {
                  <dp-icon name="las la-music" [size]="18" color="#ffffff" />
                }
              </div>
              <div class="m-track-info">
                <span class="m-row-title" [style.color]="state.primaryText()">{{ t.title }}</span>
                <span class="m-row-sub" [style.color]="state.secondaryText()">
                  {{ t.artists.join(', ') }} · {{ t.albumTitle }}
                </span>
              </div>
            </div>

            <!-- Action Rows -->
            <div class="m-tm-actions">
              <div class="dp-btn m-tm-row" (tap)="onPlayNext(t, $event)">
                <dp-icon name="las la-play" [size]="20" [color]="state.accentColor()" />
                <span class="m-tm-label" [style.color]="state.primaryText()">Play Next</span>
              </div>

              <div class="dp-btn m-tm-row" (tap)="onAddToQueue(t, $event)">
                <dp-icon name="las la-plus" [size]="20" [color]="state.primaryText()" />
                <span class="m-tm-label" [style.color]="state.primaryText()">Add to Queue</span>
              </div>

              <div class="dp-btn m-tm-row" (tap)="togglePlaylistsPanel($event)">
                <dp-icon name="las la-list-ul" [size]="20" [color]="showPlaylists() ? state.accentColor() : state.primaryText()" />
                <span class="m-tm-label" [style.color]="showPlaylists() ? state.accentColor() : state.primaryText()">Add to Playlist</span>
                <dp-icon
                  [name]="showPlaylists() ? 'las la-angle-up' : 'las la-angle-down'"
                  [size]="16"
                  [color]="state.secondaryText()"
                />
              </div>

              @if (showPlaylists()) {
                <div
                  class="m-tm-playlist-box"
                  [style.backgroundColor]="state.surface1()"
                  [style.borderColor]="state.borderColor()"
                >
                  @if (staticPlaylists().length === 0) {
                    <span class="m-tm-empty" [style.color]="state.secondaryText()">
                      No static playlists yet. Create one in the Playlists tab.
                    </span>
                  } @else {
                    @for (pl of staticPlaylists(); track pl.path) {
                      <div class="dp-btn m-tm-playlist-row" (tap)="onAppendToPlaylist(pl, t, $event)">
                        <dp-icon name="las la-list" [size]="16" [color]="state.accentColor()" />
                        <span class="m-tm-playlist-name" [style.color]="state.primaryText()">{{ pl.name }}</span>
                        <dp-icon name="las la-plus" [size]="14" [color]="state.secondaryText()" />
                      </div>
                    }
                  }
                </div>
              }

              <div class="dp-btn m-tm-row" (tap)="onGoToAlbum(t, $event)">
                <dp-icon name="las la-compact-disc" [size]="20" [color]="state.primaryText()" />
                <span class="m-tm-label" [style.color]="state.primaryText()">Go to Album</span>
              </div>

              <div class="dp-btn m-tm-row" (tap)="onGoToArtist(t, $event)">
                <dp-icon name="las la-user" [size]="20" [color]="state.primaryText()" />
                <span class="m-tm-label" [style.color]="state.primaryText()">Go to Artist</span>
              </div>

              <div class="dp-btn m-tm-row" (tap)="onToggleLove(t, $event)">
                <dp-icon
                  [name]="t.love === 1 ? 'las la-heart' : 'lar la-heart'"
                  [size]="20"
                  [color]="t.love === 1 ? state.accentColor() : state.primaryText()"
                />
                <span class="m-tm-label" [style.color]="t.love === 1 ? state.accentColor() : state.primaryText()">
                  {{ t.love === 1 ? 'Remove Love' : 'Love Track' }}
                </span>
              </div>
            </div>
          </div>
        </scroll>
      }
    </dp-drawer>
  `,
})
export class MobileTrackMenuSheetComponent {
  readonly state = inject(MobileAppStateService);
  readonly showPlaylists = signal<boolean>(false);

  readonly track = computed<TrackModel | null>(() => this.state.trackMenuTrack());
  readonly isOpen = computed<boolean>(() => this.track() !== null);
  readonly staticPlaylists = computed<Playlist[]>(() =>
    this.state.playlists().filter((p) => !p.isSmartPlaylist)
  );
  readonly drawerSize = computed<number>(() => (this.showPlaylists() ? 520 : 420));

  constructor() {
    effect(() => {
      if (!this.track()) {
        this.showPlaylists.set(false);
      }
    });
  }

  onOpenChange(open: boolean): void {
    if (!open) {
      this.showPlaylists.set(false);
      this.state.closeTrackMenu();
    }
  }

  togglePlaylistsPanel(event?: unknown): void {
    animateRowTap(event);
    this.showPlaylists.update((v) => !v);
  }

  onPlayNext(track: TrackModel, event?: unknown): void {
    animateRowTap(event);
    this.state.playNext(track);
    this.state.closeTrackMenu();
  }

  onAddToQueue(track: TrackModel, event?: unknown): void {
    animateRowTap(event);
    this.state.addToQueue(track);
    this.state.closeTrackMenu();
  }

  async onAppendToPlaylist(playlist: Playlist, track: TrackModel, event?: unknown): Promise<void> {
    animateRowTap(event);
    await this.state.addTrackToPlaylistAsync(playlist, track);
    this.showPlaylists.set(false);
    this.state.closeTrackMenu();
  }

  onGoToAlbum(track: TrackModel, event?: unknown): void {
    animateRowTap(event);
    this.state.goToAlbumForTrack(track);
  }

  onGoToArtist(track: TrackModel, event?: unknown): void {
    animateRowTap(event);
    this.state.goToArtistForTrack(track);
  }

  onToggleLove(track: TrackModel, event?: unknown): void {
    animateRowTap(event);
    const nextLove = track.love === 1 ? 0 : 1;
    this.state.updateTrackLove(track, nextLove);
    this.state.closeTrackMenu();
  }
}
