import { ChangeDetectionStrategy, Component, NO_ERRORS_SCHEMA, computed, inject, signal } from '@angular/core';
import { Album, Artist, Genre, TrackModel } from '@dyad/core';
import {
  DpAccentButtonComponent,
  DpIconComponent,
  DpPlaybackIndicatorComponent,
  DpVirtualGridComponent,
  DpVirtualListComponent,
} from '@dyad/ui';
import { MobileAppStateService, MobileLibrarySegment } from './mobile-app-state.service';

@Component({
  selector: 'dp-mobile-library',
  standalone: true,
  imports: [
    DpIconComponent,
    DpAccentButtonComponent,
    DpPlaybackIndicatorComponent,
    DpVirtualListComponent,
    DpVirtualGridComponent,
  ],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="m-page">
      <!-- Segmented Library Pills -->
      <div class="m-segment-bar" [style.borderBottomColor]="state.borderColor()">
        @for (seg of segments; track seg.id) {
          <div
            class="dp-btn m-segment-pill"
            [class.m-segment-pill-active]="state.librarySegment() === seg.id"
            [style.backgroundColor]="state.librarySegment() === seg.id ? state.accentColor() : 'transparent'"
            (tap)="selectSegment(seg.id)"
          >
            <span
              class="m-segment-text"
              [style.color]="state.librarySegment() === seg.id ? '#ffffff' : state.secondaryText()"
            >{{ seg.label }}</span>
          </div>
        }
      </div>

      <!-- Drill-down header when viewing an album / artist / genre -->
      @if (drillTitle()) {
        <div class="m-drill-bar" [style.backgroundColor]="state.cardBg()" [style.borderBottomColor]="state.borderColor()">
          <div class="dp-btn m-icon-touch" (tap)="clearDrill()">
            <dp-icon name="las la-arrow-left" [size]="20" [color]="state.primaryText()" />
          </div>
          <div class="m-drill-meta">
            <span class="m-drill-title" [style.color]="state.primaryText()">{{ drillTitle() }}</span>
            <span class="m-drill-sub" [style.color]="state.secondaryText()">{{ drillTracks().length }} tracks</span>
          </div>
          <div class="dp-btn m-play-pill" [style.backgroundColor]="state.accentColor()" (tap)="playDrillAll()">
            <dp-icon name="las la-play" [size]="16" color="#ffffff" />
            <span class="m-play-pill-text">Play</span>
          </div>
        </div>

        <div class="m-list-fill">
          <dp-virtual-list [items]="drillTracks()" [itemHeight]="58">
            <ng-template let-track>
              <div class="dp-btn m-track-row" (tap)="playTrack(drillTracks(), track)">
                @if (isCurrentTrack(track)) {
                  <dp-playback-indicator [isPlaying]="state.playback.state().canPause" [color]="state.accentColor()" />
                } @else {
                  <span class="m-track-num" [style.color]="state.secondaryText()">{{ track.trackNumber || '•' }}</span>
                }
                <div class="m-track-info">
                  <span class="m-row-title" [style.color]="isCurrentTrack(track) ? state.accentColor() : state.primaryText()">{{ track.title }}</span>
                  <span class="m-row-sub" [style.color]="state.secondaryText()">{{ track.artists.join(', ') }}</span>
                </div>
                <span class="m-row-dur" [style.color]="state.secondaryText()">{{ state.formatDuration(track.durationInSeconds) }}</span>
              </div>
            </ng-template>
          </dp-virtual-list>
        </div>
      } @else if (state.tracks().length === 0) {
        <!-- Empty Library State -->
        <div class="m-empty-state">
          <div class="m-empty-circle" [style.backgroundColor]="state.cardBg()">
            <dp-icon name="las la-music" [size]="42" [color]="state.accentColor()" />
          </div>
          <span class="m-empty-title" [style.color]="state.primaryText()">Your Music Library is Empty</span>
          <span class="m-empty-sub" [style.color]="state.secondaryText()">
            Scan your device's Music folder to index MP3, FLAC, OGG, M4A, and Opus tracks.
          </span>
          <dp-accent-button
            [disabled]="state.indexer.isIndexing()"
            (pressed)="state.scanLibraryAsync(true)"
          >{{ state.indexer.isIndexing() ? 'Scanning...' : 'Scan Device Music' }}</dp-accent-button>
        </div>
      } @else {
        <!-- Active Library Segment -->
        @switch (state.librarySegment()) {
          @case ('albums') {
            <div class="m-list-fill m-grid-pad">
              <dp-virtual-grid [items]="state.albums()" [itemWidth]="168" [itemHeight]="224" [gap]="12">
                <ng-template let-album>
                  <div class="dp-btn m-album-card" [style.backgroundColor]="state.cardBg()" (tap)="openAlbum(album)">
                    <div class="m-album-art" [style.backgroundColor]="state.colorForKey(album.albumKey)">
                      @if (album.artworkId) {
                        <img class="m-album-img" [src]="album.artworkId" />
                      } @else {
                        <dp-icon name="las la-compact-disc" [size]="42" color="#ffffff" />
                      }
                    </div>
                    <span class="m-card-title" [style.color]="state.primaryText()">{{ album.albumTitle }}</span>
                    <span class="m-card-sub" [style.color]="state.secondaryText()">{{ album.albumArtists.join(', ') }}</span>
                  </div>
                </ng-template>
              </dp-virtual-grid>
            </div>
          }

          @case ('artists') {
            <div class="m-list-fill">
              <dp-virtual-list [items]="state.artists()" [itemHeight]="62">
                <ng-template let-artist>
                  <div class="dp-btn m-entity-row" (tap)="openArtist(artist)">
                    <div class="m-avatar" [style.backgroundColor]="state.colorForKey(artist.name)">
                      <span class="m-avatar-text">{{ artist.displayName.slice(0, 1).toUpperCase() }}</span>
                    </div>
                    <div class="m-track-info">
                      <span class="m-row-title" [style.color]="state.primaryText()">{{ artist.displayName }}</span>
                      <span class="m-row-sub" [style.color]="state.secondaryText()">{{ artist.trackCount || 0 }} tracks</span>
                    </div>
                    <dp-icon name="las la-angle-right" [size]="16" [color]="state.secondaryText()" />
                  </div>
                </ng-template>
              </dp-virtual-list>
            </div>
          }

          @case ('tracks') {
            <div class="m-list-fill">
              <dp-virtual-list [items]="state.tracks()" [itemHeight]="58">
                <ng-template let-track>
                  <div class="dp-btn m-track-row" (tap)="playTrack(state.tracks(), track)">
                    <div class="m-track-thumb" [style.backgroundColor]="state.colorForKey(track.albumKey || track.title)">
                      @if (isCurrentTrack(track)) {
                        <dp-playback-indicator [isPlaying]="state.playback.state().canPause" color="#ffffff" />
                      } @else {
                        <dp-icon name="las la-music" [size]="16" color="#ffffff" />
                      }
                    </div>
                    <div class="m-track-info">
                      <span class="m-row-title" [style.color]="isCurrentTrack(track) ? state.accentColor() : state.primaryText()">{{ track.title }}</span>
                      <span class="m-row-sub" [style.color]="state.secondaryText()">{{ track.artists.join(', ') }} · {{ track.albumTitle }}</span>
                    </div>
                    <span class="m-row-dur" [style.color]="state.secondaryText()">{{ state.formatDuration(track.durationInSeconds) }}</span>
                  </div>
                </ng-template>
              </dp-virtual-list>
            </div>
          }

          @case ('genres') {
            <div class="m-list-fill">
              <dp-virtual-list [items]="state.genres()" [itemHeight]="58">
                <ng-template let-genre>
                  <div class="dp-btn m-entity-row" (tap)="openGenre(genre)">
                    <div class="m-genre-badge" [style.backgroundColor]="state.colorForKey(genre.name)">
                      <dp-icon name="las la-guitar" [size]="18" color="#ffffff" />
                    </div>
                    <div class="m-track-info">
                      <span class="m-row-title" [style.color]="state.primaryText()">{{ genre.displayName }}</span>
                      <span class="m-row-sub" [style.color]="state.secondaryText()">{{ genre.trackCount || 0 }} tracks</span>
                    </div>
                    <dp-icon name="las la-angle-right" [size]="16" [color]="state.secondaryText()" />
                  </div>
                </ng-template>
              </dp-virtual-list>
            </div>
          }
        }
      }
    </div>
  `,
})
export class MobileLibraryComponent {
  readonly state = inject(MobileAppStateService);

  readonly segments: ReadonlyArray<{ id: MobileLibrarySegment; label: string }> = [
    { id: 'albums', label: 'Albums' },
    { id: 'artists', label: 'Artists' },
    { id: 'tracks', label: 'Tracks' },
    { id: 'genres', label: 'Genres' },
  ];

  readonly drillTitle = signal<string>('');
  readonly drillTracks = signal<TrackModel[]>([]);

  readonly currentTrackPath = computed(() => this.state.playback.state().currentTrack?.path ?? '');

  selectSegment(id: MobileLibrarySegment): void {
    this.clearDrill();
    this.state.librarySegment.set(id);
  }

  openAlbum(album: Album): void {
    this.drillTitle.set(album.albumTitle);
    this.drillTracks.set(this.state.getTracksForAlbum(album));
  }

  openArtist(artist: Artist): void {
    this.drillTitle.set(artist.displayName);
    this.drillTracks.set(this.state.getTracksForArtist(artist.name));
  }

  openGenre(genre: Genre): void {
    this.drillTitle.set(genre.displayName);
    this.drillTracks.set(this.state.getTracksForGenre(genre.name));
  }

  clearDrill(): void {
    this.drillTitle.set('');
    this.drillTracks.set([]);
  }

  isCurrentTrack(track: TrackModel): boolean {
    return this.currentTrackPath() === track.path;
  }

  playTrack(list: readonly TrackModel[], track: TrackModel): void {
    void this.state.playTrackFromListAsync(list, track);
  }

  playDrillAll(): void {
    const list = this.drillTracks();
    if (list.length > 0) {
      void this.state.playTrackFromListAsync(list, list[0]);
    }
  }
}
