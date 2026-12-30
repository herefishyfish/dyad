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
import { Album, Artist, Genre, TrackModel } from '@dyad/core';
import {
  DYAD_MOTION_DURATION,
  DYAD_MOTION_GESTURE,
  DpIconComponent,
  DpPlaybackIndicatorComponent,
  DpVirtualGridComponent,
  DpVirtualListComponent,
} from '@dyad/ui';
import { MobileAppStateService, MobileLibrarySegment } from './mobile-app-state.service';
import {
  ScreenRect,
  animatePillIndicatorIn,
  animateRowTap,
  animateSharedHeroIn,
  animateSlideFadeIn,
  animateTapBounce,
  measureNativeRect,
} from './mobile-motion';

@Component({
  selector: 'dp-mobile-library',
  standalone: true,
  imports: [
    DpIconComponent,
    DpPlaybackIndicatorComponent,
    DpVirtualListComponent,
    DpVirtualGridComponent,
  ],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="m-page">
      <!-- Segmented Library Pills (framed pill track) -->
      <div class="m-segment-bar" [style.borderBottomColor]="state.borderColor()">
        <div
          class="m-segment-track"
          [style.backgroundColor]="state.surface1()"
          [style.borderColor]="state.borderColor()"
        >
          @for (seg of segments; track seg.id) {
            <div
              #segPill
              class="dp-btn m-segment-pill"
              [class.m-segment-pill-active]="state.librarySegment() === seg.id"
              [style.backgroundColor]="state.librarySegment() === seg.id ? state.accentColor() : 'transparent'"
              (tap)="selectSegment(seg.id, segPill)"
            >
              <span
                class="m-segment-text"
                [style.color]="state.librarySegment() === seg.id ? state.primaryButtonText() : state.secondaryText()"
              >{{ seg.label }}</span>
            </div>
          }
        </div>
      </div>

      <!-- Hero Drill-down header when viewing an album / artist / genre -->
      @if (drillTitle()) {
        <div
          class="m-drill-hero"
          [style.backgroundColor]="state.surface1()"
          [style.borderBottomColor]="state.borderColor()"
        >
          <div class="m-drill-hero-top">
            <div class="dp-btn m-icon-touch" (tap)="tapClearDrill($event)">
              <dp-icon name="las la-arrow-left" [size]="20" [color]="state.primaryText()" />
            </div>

            <div
              class="m-drill-art"
              #drillArt
              [style.backgroundColor]="state.colorForKey(drillTitle())"
              [style.borderColor]="state.borderDefault()"
            >
              @if (drillArtwork()) {
                <img class="m-album-img" [src]="drillArtwork()" />
              } @else {
                <dp-icon name="las la-compact-disc" [size]="34" color="#ffffff" />
              }
            </div>

            <div class="m-drill-meta">
              <span class="m-drill-title" [style.color]="state.primaryText()">{{ drillTitle() }}</span>
              @if (drillSubtitle()) {
                <span class="m-drill-sub" [style.color]="state.secondaryText()">{{ drillSubtitle() }}</span>
              }
              <span class="m-drill-sub" [style.color]="state.mutedText()">
                {{ drillTracks().length }} tracks · {{ state.formatTotalDuration(drillTracks()) }}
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
              (tap)="playDrillAll($event)"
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
              (tap)="shuffleDrillAll($event)"
            />
          </div>
        </div>

        <div class="m-list-fill" #drillTrackList>
          <dp-virtual-list [items]="drillTracks()" [itemHeight]="62" [trackBy]="trackByPath">
            <ng-template let-track>
              <div
                class="m-track-row"
                [style.backgroundColor]="isCurrentTrack(track) ? state.selectedBg() : 'transparent'"
              >
                <div class="dp-btn m-track-row-main" (tap)="playTrack(drillTracks(), track, $event)">
                  @if (isCurrentTrack(track)) {
                    <dp-playback-indicator [playing]="state.isBackgroundPlaybackIndicatorActive()" [color]="state.accentColor()" />
                  } @else {
                    <span class="m-track-num" [style.color]="state.mutedText()">{{ track.trackNumber || '•' }}</span>
                  }
                  <div class="m-track-info">
                    <span class="m-row-title" [style.color]="isCurrentTrack(track) ? state.accentColor() : state.primaryText()">{{ track.title }}</span>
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
      } @else if (state.tracks().length === 0) {
        <!-- Empty Library State -->
        <div class="m-empty-state">
          <div
            class="m-empty-circle"
            [style.backgroundColor]="state.surface2()"
            [style.borderColor]="state.borderColor()"
          >
            <dp-icon name="las la-music" [size]="40" [color]="state.accentColor()" />
          </div>
          <span class="m-empty-title" [style.color]="state.primaryText()">Your Music Library is Empty</span>
          <span class="m-empty-sub" [style.color]="state.secondaryText()">
            Scan your device's Music folder to index MP3, FLAC, OGG, M4A, and Opus tracks.
          </span>
          <M3Button
            class="m-scan-m3-btn"
            variant="flat"
            textTransform="none"
            [text]="state.indexer.isIndexing() ? 'Scanning...' : 'Scan Device Music'"
            [isEnabled]="!state.indexer.isIndexing()"
            [backgroundColor]="state.accentColor()"
            [color]="state.primaryButtonText()"
            (tap)="state.scanLibraryAsync(true)"
          />
        </div>
      } @else {
        <!-- Pull-to-refresh status indicator -->
        @if (pullDistance() > 8 || state.indexer.isIndexing()) {
          <div
            class="m-pull-banner"
            [style.backgroundColor]="state.surface1()"
            [style.borderBottomColor]="state.borderColor()"
          >
            <dp-icon
              name="las la-sync"
              [size]="16"
              [color]="pullReady() || state.indexer.isIndexing() ? state.accentColor() : state.secondaryText()"
            />
            <span
              class="m-pull-text"
              [style.color]="pullReady() || state.indexer.isIndexing() ? state.accentColor() : state.secondaryText()"
            >
              {{ state.indexer.isIndexing() ? 'Scanning library...' : pullReady() ? 'Release to refresh library' : 'Pull down to refresh' }}
            </span>
          </div>
        }

        <!-- Active Library Segment (lazy-mounted once per visited segment, toggled via display:none for <5ms switches) -->
        <div class="m-list-fill" #segmentContent (pan)="onLibraryPan($event)">
          @if (visitedAlbums()) {
            <div
              class="m-list-fill m-grid-pad"
              [style.display]="state.librarySegment() === 'albums' ? 'flex' : 'none'"
            >
              <dp-virtual-grid
                [items]="state.albums()"
                [itemWidth]="state.albumCardWidth()"
                [itemHeight]="state.albumCardHeight()"
                [gap]="12"
                [overscanRows]="2"
                [viewportWidth]="state.screenWidthDip() - 24"
                [viewportHeight]="state.listViewportHeightDip()"
                [trackBy]="trackByAlbumKey"
                (scrolled)="onListScrolled($event)"
              >
                <ng-template let-album>
                  <div
                    class="dp-btn m-album-card"
                    [style.backgroundColor]="state.surface2()"
                    [style.borderColor]="state.borderColor()"
                    (tap)="openAlbum(album, albumArt, $event)"
                  >
                    <div
                      #albumArt
                      class="m-album-art"
                      [style.height]="state.albumCardWidth() - 16"
                      [style.backgroundColor]="state.colorForKey(album.albumKey)"
                      [style.borderColor]="state.borderColor()"
                    >
                      @if (album.artworkId) {
                        <img class="m-album-img" [src]="album.artworkId" />
                      } @else {
                        <dp-icon name="las la-compact-disc" [size]="42" color="#ffffff" />
                      }
                    </div>
                    <span class="m-card-title" [style.color]="state.primaryText()">{{ album.albumTitle }}</span>
                    <span class="m-card-sub" [style.color]="state.secondaryText()">
                      {{ album.albumArtists.join(', ') }}{{ album.year ? ' · ' + album.year : '' }}
                    </span>
                  </div>
                </ng-template>
              </dp-virtual-grid>
            </div>
          }

          @if (visitedArtists()) {
            <div
              class="m-list-fill"
              [style.display]="state.librarySegment() === 'artists' ? 'flex' : 'none'"
            >
              <dp-virtual-list
                [items]="state.artists()"
                [itemHeight]="64"
                [overscan]="3"
                [viewportHeight]="state.listViewportHeightDip()"
                [trackBy]="trackByArtistName"
                (scrolled)="onListScrolled($event)"
              >
                <ng-template let-artist>
                  <div class="dp-btn m-entity-row" (tap)="openArtist(artist, artistAvatar, $event)">
                    <div
                      #artistAvatar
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
                    <dp-icon name="las la-angle-right" [size]="16" [color]="state.mutedText()" />
                  </div>
                </ng-template>
              </dp-virtual-list>
            </div>
          }

          @if (visitedTracks()) {
            <div
              class="m-list-fill"
              [style.display]="state.librarySegment() === 'tracks' ? 'flex' : 'none'"
            >
              <div class="m-quick-bar" [style.borderBottomColor]="state.borderColor()">
                <span class="m-row-sub" [style.color]="state.secondaryText()">
                  {{ state.tracks().length }} tracks · {{ state.formatTotalDuration(state.tracks()) }}
                </span>
                <M3Button
                  class="m-quick-m3-btn"
                  variant="flat"
                  text="Shuffle All"
                  textTransform="none"
                  [backgroundColor]="state.accentColor()"
                  [color]="state.primaryButtonText()"
                  (tap)="shuffleAllWithBounce($event)"
                />
              </div>
              <div class="m-list-fill">
                <dp-virtual-list
                  [items]="state.tracks()"
                  [itemHeight]="62"
                  [overscan]="3"
                  [viewportHeight]="state.listViewportHeightDip()"
                  [trackBy]="trackByPath"
                  (scrolled)="onListScrolled($event)"
                >
                  <ng-template let-track>
                    <div
                      class="m-track-row"
                      [style.backgroundColor]="isCurrentTrack(track) ? state.selectedBg() : 'transparent'"
                    >
                      <div class="dp-btn m-track-row-main" (tap)="playTrack(state.tracks(), track, $event)">
                        <div
                          class="m-track-thumb"
                          [style.backgroundColor]="state.colorForKey(track.albumKey || track.title)"
                          [style.borderColor]="state.borderColor()"
                        >
                          @if (track.artworkId) {
                            <img class="m-mini-img" [src]="track.artworkId" />
                          } @else if (isCurrentTrack(track)) {
                            <dp-playback-indicator [playing]="tracksIndicatorActive()" color="#ffffff" />
                          } @else {
                            <dp-icon name="las la-music" [size]="16" color="#ffffff" />
                          }
                        </div>
                        <div class="m-track-info">
                          <span class="m-row-title" [style.color]="isCurrentTrack(track) ? state.accentColor() : state.primaryText()">{{ track.title }}</span>
                          <span class="m-row-sub" [style.color]="state.secondaryText()">{{ track.artists.join(', ') }} · {{ track.albumTitle }}</span>
                        </div>
                        @if (isCurrentTrack(track)) {
                          <dp-playback-indicator [playing]="tracksIndicatorActive()" [color]="state.accentColor()" />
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
            </div>
          }

          @if (visitedGenres()) {
            <div
              class="m-list-fill"
              [style.display]="state.librarySegment() === 'genres' ? 'flex' : 'none'"
            >
              <dp-virtual-list
                [items]="state.genres()"
                [itemHeight]="60"
                [overscan]="3"
                [viewportHeight]="state.listViewportHeightDip()"
                [trackBy]="trackByGenreName"
                (scrolled)="onListScrolled($event)"
              >
                <ng-template let-genre>
                  <div class="dp-btn m-entity-row" (tap)="openGenre(genre, genreBadge, $event)">
                    <div
                      #genreBadge
                      class="m-genre-badge"
                      [style.backgroundColor]="state.colorForKey(genre.name)"
                      [style.borderColor]="state.borderColor()"
                    >
                      <dp-icon name="las la-guitar" [size]="18" color="#ffffff" />
                    </div>
                    <div class="m-track-info">
                      <span class="m-row-title" [style.color]="state.primaryText()">{{ genre.displayName }}</span>
                      <span class="m-row-sub" [style.color]="state.secondaryText()">{{ genre.trackCount || 0 }} tracks</span>
                    </div>
                    <dp-icon name="las la-angle-right" [size]="16" [color]="state.mutedText()" />
                  </div>
                </ng-template>
              </dp-virtual-list>
            </div>
          }
        </div>
      }
    </div>
  `,
})
export class MobileLibraryComponent implements OnInit, OnDestroy {
  readonly state = inject(MobileAppStateService);

  private readonly drillArtRef = viewChild<ElementRef>('drillArt');
  private readonly drillTrackListRef = viewChild<ElementRef>('drillTrackList');
  private readonly segmentContentRef = viewChild<ElementRef>('segmentContent');

  private pendingDrillFromRect: ScreenRect | null = null;
  private lastDrillTitle = '';
  private lastSegment: MobileLibrarySegment | null = null;
  private currentScrollTop = 0;
  private pullTracking = false;

  readonly trackByAlbumKey = (_index: number, item: Album): string => item.albumKey;
  readonly trackByArtistName = (_index: number, item: Artist): string => item.name;
  readonly trackByGenreName = (_index: number, item: Genre): string => item.name;
  readonly trackByPath = (_index: number, item: TrackModel): string => item.path;

  readonly segments: ReadonlyArray<{ id: MobileLibrarySegment; label: string }> = [
    { id: 'albums', label: 'Albums' },
    { id: 'artists', label: 'Artists' },
    { id: 'tracks', label: 'Tracks' },
    { id: 'genres', label: 'Genres' },
  ];

  readonly drillTitle = signal<string>('');
  readonly drillSubtitle = signal<string>('');
  readonly drillArtwork = signal<string>('');
  readonly drillTracks = signal<TrackModel[]>([]);
  readonly pullDistance = signal<number>(0);
  readonly pullReady = computed<boolean>(() => this.pullDistance() >= 64);

  readonly currentTrackPath = computed(() => this.state.playback.state().currentTrack?.path ?? '');
  readonly visitedAlbums = signal<boolean>(true);
  readonly visitedArtists = signal<boolean>(false);
  readonly visitedTracks = signal<boolean>(false);
  readonly visitedGenres = signal<boolean>(false);
  readonly tracksIndicatorActive = computed(
    () =>
      this.state.isBackgroundPlaybackIndicatorActive() &&
      this.state.activeTab() === 'library' &&
      this.state.librarySegment() === 'tracks'
  );

  constructor() {
    // Shared-element hero FLIP into drill-down header + slide-fade track list
    effect(() => {
      const title = this.drillTitle();
      const artEl = this.drillArtRef();
      const listEl = this.drillTrackListRef();
      if (title && title !== this.lastDrillTitle && (artEl || listEl)) {
        this.lastDrillTitle = title;
        const fromRect = this.pendingDrillFromRect;
        this.pendingDrillFromRect = null;
        if (artEl && fromRect) {
          animateSharedHeroIn(artEl, fromRect, DYAD_MOTION_DURATION.screen);
        }
        if (listEl) {
          animateSlideFadeIn(listEl, 16, DYAD_MOTION_DURATION.normal);
        }
      } else if (!title) {
        this.lastDrillTitle = '';
      }
    });

    // Lazy-mount visited library segments once & animate snappy GPU slide when switching
    effect(() => {
      const seg = this.state.librarySegment();
      if (seg === 'albums' && !this.visitedAlbums()) this.visitedAlbums.set(true);
      else if (seg === 'artists' && !this.visitedArtists()) this.visitedArtists.set(true);
      else if (seg === 'tracks' && !this.visitedTracks()) this.visitedTracks.set(true);
      else if (seg === 'genres' && !this.visitedGenres()) this.visitedGenres.set(true);

      const contentEl = this.segmentContentRef();
      this.currentScrollTop = 0;
      this.pullDistance.set(0);
      if (this.lastSegment !== null && this.lastSegment !== seg && contentEl) {
        animateSlideFadeIn(contentEl, DYAD_MOTION_GESTURE.panelTranslateY, DYAD_MOTION_DURATION.fast);
      }
      this.lastSegment = seg;
    });

    // Honor Go to Album / Go to Artist navigation requests from Track Action Sheet
    effect(() => {
      const target = this.state.pendingLibraryTarget();
      if (!target) return;
      this.state.pendingLibraryTarget.set(null);
      if (target.kind === 'album') {
        this.openAlbum(target.album);
      } else if (target.kind === 'artist') {
        this.openArtist(target.artist);
      }
    });
  }

  ngOnInit(): void {
    this.state.registerLibraryBackHandler(() => {
      if (this.drillTitle()) {
        this.clearDrill();
        return true;
      }
      return false;
    });
  }

  ngOnDestroy(): void {
    this.state.registerLibraryBackHandler(null);
  }

  selectSegment(id: MobileLibrarySegment, pillEl?: unknown): void {
    this.clearDrill();
    if (this.state.librarySegment() !== id) {
      this.state.librarySegment.set(id);
      animatePillIndicatorIn(pillEl, DYAD_MOTION_DURATION.fast);
    } else {
      animateTapBounce(pillEl);
    }
  }

  openAlbum(album: Album, artEl?: unknown, tapEvent?: unknown): void {
    if (tapEvent) {
      animateRowTap(tapEvent);
    }
    this.pendingDrillFromRect = measureNativeRect(artEl) ?? measureNativeRect(tapEvent);
    const tracks = this.state.getTracksForAlbum(album);
    this.drillTitle.set(album.albumTitle);
    const subParts = [album.albumArtists.join(', ')];
    if (album.year) subParts.push(String(album.year));
    this.drillSubtitle.set(subParts.filter(Boolean).join(' · '));
    this.drillArtwork.set(album.artworkId || tracks.find((t) => t.artworkId)?.artworkId || '');
    this.drillTracks.set(tracks);
  }

  openArtist(artist: Artist, avatarEl?: unknown, tapEvent?: unknown): void {
    if (tapEvent) {
      animateRowTap(tapEvent);
    }
    this.pendingDrillFromRect = measureNativeRect(avatarEl) ?? measureNativeRect(tapEvent);
    const tracks = this.state.getTracksForArtist(artist.name);
    this.drillTitle.set(artist.displayName);
    this.drillSubtitle.set('Artist');
    this.drillArtwork.set(tracks.find((t) => t.artworkId)?.artworkId || '');
    this.drillTracks.set(tracks);
  }

  openGenre(genre: Genre, badgeEl?: unknown, tapEvent?: unknown): void {
    if (tapEvent) {
      animateRowTap(tapEvent);
    }
    this.pendingDrillFromRect = measureNativeRect(badgeEl) ?? measureNativeRect(tapEvent);
    const tracks = this.state.getTracksForGenre(genre.name);
    this.drillTitle.set(genre.displayName);
    this.drillSubtitle.set('Genre');
    this.drillArtwork.set(tracks.find((t) => t.artworkId)?.artworkId || '');
    this.drillTracks.set(tracks);
  }

  tapClearDrill(event?: unknown): void {
    animateTapBounce(event);
    this.clearDrill();
  }

  clearDrill(): void {
    this.pendingDrillFromRect = null;
    this.drillTitle.set('');
    this.drillSubtitle.set('');
    this.drillArtwork.set('');
    this.drillTracks.set([]);
  }

  isCurrentTrack(track: TrackModel): boolean {
    return this.currentTrackPath() === track.path;
  }

  playTrack(list: readonly TrackModel[], track: TrackModel, event?: unknown): void {
    if (event) {
      animateRowTap(event);
    }
    this.state.handleTrackTap(list, track, event);
  }

  openTrackMenu(track: TrackModel, event?: any): void {
    event?.stopPropagation?.();
    animateTapBounce(event);
    this.state.openTrackMenu(track);
  }

  onListScrolled(scrollTop: number): void {
    this.currentScrollTop = Math.max(0, Number(scrollTop) || 0);
    if (this.currentScrollTop > 2 && this.pullDistance() > 0) {
      this.pullTracking = false;
      this.pullDistance.set(0);
    }
  }

  onLibraryPan(args: any): void {
    if (this.state.indexer.isIndexing()) {
      return;
    }
    const gestureState = Number(args?.state ?? 0);
    const dx = Number(args?.deltaX ?? 0);
    const dy = Number(args?.deltaY ?? 0);

    if (gestureState === 1) {
      this.pullTracking = this.currentScrollTop <= 2;
      this.pullDistance.set(0);
      return;
    }

    if (gestureState === 2) {
      if (!this.pullTracking) return;
      if (dy <= 0 || Math.abs(dx) > Math.abs(dy) * 1.1) {
        if (this.pullDistance() > 0) {
          this.pullDistance.set(0);
        }
        return;
      }
      this.pullDistance.set(Math.min(96, Math.round(dy * 0.65)));
      return;
    }

    if (gestureState === 3 || gestureState === 4) {
      const shouldRefresh = this.pullTracking && this.pullDistance() >= 64;
      this.pullTracking = false;
      this.pullDistance.set(0);
      if (shouldRefresh) {
        void this.state.scanLibraryAsync(false);
      }
    }
  }

  playDrillAll(event?: unknown): void {
    animateTapBounce(event);
    const list = this.drillTracks();
    if (list.length > 0) {
      void this.state.playTrackFromListAsync(list, list[0]);
    }
  }

  shuffleDrillAll(event?: unknown): void {
    animateTapBounce(event);
    void this.state.shuffleTracksAsync(this.drillTracks());
  }

  shuffleAllWithBounce(event?: unknown): void {
    animateTapBounce(event);
    void this.state.shuffleAllAsync();
  }
}
