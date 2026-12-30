import { ChangeDetectionStrategy, Component, NO_ERRORS_SCHEMA, computed, inject } from '@angular/core';
import {
  NsCollectionItemActionEventData,
  NsCollectionItemTapEventData,
} from '@nativescript/core';
import { Album, Artist, TrackModel } from '@dyad/core';
import { DpIconComponent } from '@dyad/ui';
import { MobileAppStateService } from './mobile-app-state.service';
import {
  SearchResultCollectionItem,
  buildSearchResultTemplates,
  toCollectionHexColor,
} from './mobile-collection-templates';
import { animateRowTap, animateTapBounce } from './mobile-motion';

@Component({
  selector: 'dp-mobile-search',
  standalone: true,
  imports: [DpIconComponent],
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

      @if (!hasQuery()) {
        <scroll class="m-scroll-fill">
          <div class="m-scroll-inner">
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
          </div>
        </scroll>
      } @else if (totalHits() === 0) {
        <scroll class="m-scroll-fill">
          <div class="m-scroll-inner">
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
          </div>
        </scroll>
      } @else {
        <div class="m-list-fill">
          <NsCollectionView
            class="m-collection-fill"
            [templates]="searchTemplates()"
            [items]="searchItems()"
            [spanCount]="1"
            [itemSpacing]="0"
            [contentInsetBottom]="16"
            [backgroundColor]="'#00000000'"
            (itemTap)="onSearchItemTap($event)"
            (itemAction)="onSearchItemAction($event)"
          />
        </div>
      }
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

  readonly searchTemplates = computed(() =>
    buildSearchResultTemplates(this.state.collectionThemeColors())
  );

  readonly searchItems = computed<readonly SearchResultCollectionItem[]>(() => {
    const r = this.results();
    const out: SearchResultCollectionItem[] = [];
    const activePath = this.currentTrackPath();
    const selectedBg = toCollectionHexColor(this.state.selectedBg(), '#267c3aed');
    const accentColor = toCollectionHexColor(this.state.accentColor(), '#7c3aed');
    const primaryText = toCollectionHexColor(this.state.primaryText(), '#f4f6fb');

    if (r.artists.length > 0) {
      out.push({
        _template: 'header',
        kind: 'header',
        indexInKind: -1,
        title: `ARTISTS (${r.artists.length})`,
      });
      const artists = r.artists.slice(0, 8);
      for (let i = 0; i < artists.length; i++) {
        const artist = artists[i];
        out.push({
          _template: 'artist',
          kind: 'artist',
          indexInKind: i,
          title: artist.displayName,
          subtitle: `${artist.trackCount || 0} tracks`,
          badgeText: artist.displayName.slice(0, 1).toUpperCase(),
          badgeColor: this.state.colorForKey(artist.name),
        });
      }
    }

    if (r.albums.length > 0) {
      out.push({
        _template: 'header',
        kind: 'header',
        indexInKind: -1,
        title: `ALBUMS (${r.albums.length})`,
      });
      const albums = r.albums.slice(0, 8);
      for (let i = 0; i < albums.length; i++) {
        const album = albums[i];
        const hasArtwork = Boolean(album.artworkId);
        out.push({
          _template: 'album',
          kind: 'album',
          indexInKind: i,
          title: album.albumTitle,
          subtitle: album.albumArtists.join(', '),
          artworkSrc: album.artworkId || '',
          hasArtwork,
          noArtwork: !hasArtwork,
          fallbackColor: this.state.colorForKey(album.albumKey),
        });
      }
    }

    if (r.tracks.length > 0) {
      out.push({
        _template: 'header',
        kind: 'header',
        indexInKind: -1,
        title: `TRACKS (${r.tracks.length})`,
      });
      const tracks = r.tracks.slice(0, 50);
      for (let i = 0; i < tracks.length; i++) {
        const track = tracks[i];
        const isCurrent = activePath === track.path;
        const hasArtwork = Boolean(track.artworkId);
        out.push({
          _template: 'track',
          kind: 'track',
          indexInKind: i,
          title: track.title,
          subtitle: `${track.artists.join(', ')} · ${track.albumTitle}`,
          duration: this.state.formatDuration(track.durationInSeconds),
          artworkSrc: track.artworkId || '',
          hasArtwork,
          noArtwork: !hasArtwork,
          fallbackColor: this.state.colorForKey(track.albumKey || track.title),
          rowBg: isCurrent ? selectedBg : '#00000000',
          titleColor: isCurrent ? accentColor : primaryText,
          isCurrent,
          thumbGlyph: isCurrent ? '▶' : '♪',
        });
      }
    }

    return out;
  });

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

  onSearchItemTap(event: NsCollectionItemTapEventData<SearchResultCollectionItem>): void {
    const entry = this.searchItems()[event?.index ?? -1];
    if (!entry || entry.kind === 'header') return;
    const r = this.results();
    if (entry.kind === 'artist') {
      const artist = r.artists[entry.indexInKind];
      if (artist) this.playArtist(artist);
    } else if (entry.kind === 'album') {
      const album = r.albums[entry.indexInKind];
      if (album) this.playAlbum(album);
    } else if (entry.kind === 'track') {
      const track = r.tracks[entry.indexInKind];
      if (track) this.playTrack(track);
    }
  }

  onSearchItemAction(event: NsCollectionItemActionEventData<SearchResultCollectionItem>): void {
    if (event?.action !== 'more') return;
    const entry = this.searchItems()[event?.index ?? -1];
    if (!entry || entry.kind !== 'track') return;
    const track = this.results().tracks[entry.indexInKind];
    if (track) this.openTrackMenu(track);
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
