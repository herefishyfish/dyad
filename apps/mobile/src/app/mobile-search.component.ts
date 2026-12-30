import { ChangeDetectionStrategy, Component, NO_ERRORS_SCHEMA, computed, inject } from '@angular/core';
import { Album, Artist, TrackModel } from '@dyad/core';
import { DpIconComponent, DpPlaybackIndicatorComponent } from '@dyad/ui';
import { MobileAppStateService } from './mobile-app-state.service';
import { animateRowTap, animateTapBounce } from './mobile-motion';

@Component({
  selector: 'dp-mobile-search',
  standalone: true,
  imports: [DpIconComponent, DpPlaybackIndicatorComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="m-page">
      <div class="m-search-header" [style.borderBottomColor]="state.borderColor()">
        <M3SearchBar
          class="m-search-bar"
          variant="filled"
          hint="Search artists, albums, tracks..."
          [text]="state.searchService.searchText()"
          [backgroundColor]="state.searchBoxBg()"
          [color]="state.primaryText()"
          [textFieldHintColor]="state.secondaryText()"
          (textChange)="onSearchTextChange($event)"
          (submit)="onSearchSubmit($event)"
          (clear)="state.searchService.clear()"
        />
      </div>

      <scroll class="m-scroll-fill">
        <div class="m-scroll-inner">
          @if (!hasQuery()) {
            <div class="m-empty-state">
              <div
                class="m-empty-circle"
                [style.backgroundColor]="state.surface2()"
                [style.borderColor]="state.borderColor()"
              >
                <dp-icon name="las la-search" [size]="36" [color]="state.accentColor()" />
              </div>
              <span class="m-empty-title" [style.color]="state.primaryText()">Instant Library Search</span>
              <span class="m-empty-sub" [style.color]="state.secondaryText()">
                Type to filter {{ state.tracks().length }} tracks, {{ state.albums().length }} albums, and {{ state.artists().length }} artists.
              </span>
            </div>
          } @else if (totalHits() === 0) {
            <div class="m-empty-state">
              <div
                class="m-empty-circle"
                [style.backgroundColor]="state.surface2()"
                [style.borderColor]="state.borderColor()"
              >
                <dp-icon name="las la-music" [size]="34" [color]="state.secondaryText()" />
              </div>
              <span class="m-empty-title" [style.color]="state.primaryText()">No results found</span>
              <span class="m-empty-sub" [style.color]="state.secondaryText()">Try another artist, album, or song title.</span>
            </div>
          } @else {
            @if (results().artists.length > 0) {
              <span class="m-section-label" [style.color]="state.mutedText()">ARTISTS ({{ results().artists.length }})</span>
              @for (artist of results().artists.slice(0, 8); track artist.name) {
                <div class="dp-btn m-entity-row" (tap)="playArtist(artist, $event)">
                  <div
                    class="m-avatar"
                    [style.backgroundColor]="state.colorForKey(artist.name)"
                    [style.borderColor]="state.borderColor()"
                  >
                    <span class="m-avatar-text">{{ artist.displayName.slice(0, 1).toUpperCase() }}</span>
                  </div>
                  <div class="m-track-info">
                    <span class="m-row-title" [style.color]="state.primaryText()">{{ artist.displayName }}</span>
                    <span class="m-row-sub" [style.color]="state.secondaryText()">{{ artist.trackCount || 0 }} tracks</span>
                  </div>
                  <dp-icon name="las la-play" [size]="16" [color]="state.accentColor()" />
                </div>
              }
            }

            @if (results().albums.length > 0) {
              <span class="m-section-label" [style.color]="state.mutedText()">ALBUMS ({{ results().albums.length }})</span>
              @for (album of results().albums.slice(0, 8); track album.albumKey) {
                <div class="dp-btn m-entity-row" (tap)="playAlbum(album, $event)">
                  <div
                    class="m-track-thumb"
                    [style.backgroundColor]="state.colorForKey(album.albumKey)"
                    [style.borderColor]="state.borderColor()"
                  >
                    @if (album.artworkId) {
                      <img class="m-mini-img" [src]="album.artworkId" />
                    } @else {
                      <dp-icon name="las la-compact-disc" [size]="18" color="#ffffff" />
                    }
                  </div>
                  <div class="m-track-info">
                    <span class="m-row-title" [style.color]="state.primaryText()">{{ album.albumTitle }}</span>
                    <span class="m-row-sub" [style.color]="state.secondaryText()">{{ album.albumArtists.join(', ') }}</span>
                  </div>
                  <dp-icon name="las la-play" [size]="16" [color]="state.accentColor()" />
                </div>
              }
            }

            @if (results().tracks.length > 0) {
              <span class="m-section-label" [style.color]="state.mutedText()">TRACKS ({{ results().tracks.length }})</span>
              @for (track of results().tracks.slice(0, 30); track track.path) {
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
                        <dp-playback-indicator [playing]="state.isBackgroundPlaybackIndicatorActive() && state.activeTab() === 'search'" color="#ffffff" />
                      } @else {
                        <dp-icon name="las la-music" [size]="16" color="#ffffff" />
                      }
                    </div>
                    <div class="m-track-info">
                      <span class="m-row-title" [style.color]="isCurrentTrack(track) ? state.accentColor() : state.primaryText()">{{ track.title }}</span>
                      <span class="m-row-sub" [style.color]="state.secondaryText()">{{ track.artists.join(', ') }} · {{ track.albumTitle }}</span>
                    </div>
                    @if (isCurrentTrack(track)) {
                      <dp-playback-indicator [playing]="state.isBackgroundPlaybackIndicatorActive() && state.activeTab() === 'search'" [color]="state.accentColor()" />
                    }
                    <span class="m-row-dur" [style.color]="state.secondaryText()">{{ state.formatDuration(track.durationInSeconds) }}</span>
                  </div>
                  <div class="dp-btn m-track-more-btn" (tap)="openTrackMenu(track, $event)">
                    <dp-icon name="las la-ellipsis-v" [size]="18" [color]="state.secondaryText()" />
                  </div>
                </div>
              }
            }
          }
        </div>
      </scroll>
    </div>
  `,
})
export class MobileSearchComponent {
  readonly state = inject(MobileAppStateService);

  readonly hasQuery = computed(() => this.state.searchService.searchText().trim().length > 0);
  readonly results = computed(() => this.state.searchLibrary(this.state.searchService.searchText()));
  readonly totalHits = computed(() => {
    const r = this.results();
    return r.artists.length + r.albums.length + r.tracks.length;
  });
  readonly currentTrackPath = computed(() => this.state.playback.state().currentTrack?.path ?? '');

  isCurrentTrack(track: TrackModel): boolean {
    return this.currentTrackPath() === track.path;
  }

  onSearchTextChange(args: any): void {
    const next = String(args?.value ?? args?.object?.text ?? '');
    if (next !== this.state.searchService.searchText()) {
      this.state.searchService.setSearchText(next);
    }
  }

  onSearchSubmit(args: any): void {
    try {
      args?.object?.dismissSoftInput?.();
    } catch {
      // Ignore outside native runtime
    }
  }

  playArtist(artist: Artist, event?: unknown): void {
    if (event) {
      animateRowTap(event);
    }
    const tracks = this.state.getTracksForArtist(artist.name);
    if (tracks.length > 0) {
      void this.state.playTrackFromListAsync(tracks, tracks[0]);
    }
  }

  playAlbum(album: Album, event?: unknown): void {
    if (event) {
      animateRowTap(event);
    }
    void this.state.playAlbumAsync(album);
  }

  playTrack(track: TrackModel, event?: unknown): void {
    if (event) {
      animateRowTap(event);
    }
    this.state.handleTrackTap(this.results().tracks, track, event);
  }

  openTrackMenu(track: TrackModel, event?: any): void {
    event?.stopPropagation?.();
    animateTapBounce(event);
    this.state.openTrackMenu(track);
  }
}
