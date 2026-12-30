import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  NO_ERRORS_SCHEMA,
  Output,
  ViewChild,
  computed,
  effect,
  signal,
} from '@angular/core';
import {
  Album,
  AlbumOrder,
  Artist,
  ArtistOrder,
  ArtistType,
  FormatHelper,
  PlaybackService,
  SearchService,
  SettingsService,
  SortHelper,
  TrackModel,
  TrackOrder,
  TranslatorService,
} from '@dyad/core';
import {
  DpContextMenuItem,
  DpContextMenuService,
  DpIconButtonComponent,
  DpIconComponent,
  DpLoveComponent,
  DpPlaybackIndicatorComponent,
  DpSemanticZoomComponent,
  DpSplitPaneComponent,
  DpVirtualGridComponent,
  DpVirtualListComponent,
  getPointerClientPoint,
  isSecondaryMouseButton,
} from '@dyad/ui';
import { CollectionDataService } from '../collection-data.service';
import {
  CollectionPointerEventLike,
  CollectionSelectionModel,
  CollectionTotals,
  activeComputed,
  computeCollectionTotals,
  getSemanticHeader,
} from '../collection-selection.helper';

const ALBUM_ORDERS: ReadonlyArray<{ value: AlbumOrder; labelKey: string }> = [
  { value: 'byAlbumTitleAscending', labelKey: 'by-album-title-ascending' },
  { value: 'byAlbumTitleDescending', labelKey: 'by-album-title-descending' },
  { value: 'byAlbumArtist', labelKey: 'by-album-artist' },
  { value: 'byYearAscending', labelKey: 'by-year-ascending' },
  { value: 'byYearDescending', labelKey: 'by-year-descending' },
  { value: 'byDateAdded', labelKey: 'by-date-added' },
  { value: 'byDateCreated', labelKey: 'by-date-created' },
  { value: 'byLastPlayed', labelKey: 'by-last-played' },
  { value: 'random', labelKey: 'random' },
];

const TRACK_ORDERS: ReadonlyArray<{ value: TrackOrder; labelKey: string }> = [
  { value: 'byAlbum', labelKey: 'by-album' },
  { value: 'byTrackTitleAscending', labelKey: 'by-track-title-ascending' },
  { value: 'byTrackTitleDescending', labelKey: 'by-track-title-descending' },
  { value: 'byRating', labelKey: 'by-rating' },
];

@Component({
  selector: 'dp-collection-artists',
  standalone: true,
  imports: [
    DpSplitPaneComponent,
    DpVirtualListComponent,
    DpVirtualGridComponent,
    DpIconComponent,
    DpIconButtonComponent,
    DpLoveComponent,
    DpSemanticZoomComponent,
    DpPlaybackIndicatorComponent,
  ],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dp-split-pane
      [panes]="3"
      [sizes]="paneSizes()"
      [minSizes]="[15, 20, 20]"
      (dragEnd)="onPaneSizesChanged($event)"
    >
      <!-- Pane 1: Artists -->
      <div dpPaneFirst class="dp-pane dp-pane-side">
        <div class="dp-pane-header">
          <div class="dp-pane-header-left">
            <span class="dp-pane-count">{{ artists().length }}</span>
            <div class="dp-btn dp-pill-btn" (pointerup)="openArtistTypeMenu($event)" (tap)="cycleArtistType()">
              <span class="dp-pill-btn-text-strong">{{ artistTypeLabel() }}</span>
              <dp-icon name="las la-angle-down" [size]="12" />
            </div>
            <dp-icon-button
              icon="las la-random"
              [size]="14"
              [buttonSize]="24"
              (pressed)="shuffleAllArtists()"
            />
          </div>
          <div class="dp-pane-header-right">
            @if (artistSelection.hasSelection()) {
              <dp-icon-button
                icon="las la-eraser"
                [size]="14"
                [buttonSize]="24"
                (pressed)="clearArtistSelection()"
              />
            }
            <div class="dp-btn dp-pill-btn" (tap)="openSemanticZoom()">
              <span class="dp-pill-btn-text">#</span>
            </div>
            <div class="dp-btn dp-pill-btn" (tap)="toggleArtistOrder()">
              <span class="dp-pill-btn-text">{{ artistOrderLabel() }}</span>
              <dp-icon name="las la-angle-down" [size]="11" />
            </div>
          </div>
        </div>

        <div class="dp-pane-list-wrap">
          <dp-virtual-list
            #artistList
            [items]="artists()"
            [itemHeight]="artistRowHeight()"
            [trackBy]="trackByArtist"
          >
            <ng-template let-artist let-index="index">
              <div
                class="dp-list-item"
                [class.dp-list-item-selected]="artistSelection.isSelected(artist.name)"
                (pointerdown)="onArtistPointerDown($event, artist, index)"
                (pointerup)="onArtistPointerUp($event, artist, index)"
                (dblclick)="playArtist(artist)"
              >
                @if (showArtistImages()) {
                  <div
                    class="dp-artist-avatar"
                    [class.dp-artist-avatar-square]="showSquareImages()"
                  >
                    @if (resolveArtistImage(artist)) {
                      <img class="dp-artist-avatar-img" [src]="resolveArtistImage(artist)" />
                    } @else {
                      <dp-icon name="las la-user" [size]="14" />
                    }
                  </div>
                }
                @if (artist.isPinned) {
                  <dp-icon name="las la-thumbtack" [size]="12" [color]="'var(--theme-accent-color)'" />
                }
                <span class="dp-list-item-label">{{ artist.displayName }}</span>
                @if (artist.trackCount) {
                  <span class="dp-list-item-sub">{{ artist.trackCount }}</span>
                }
              </div>
            </ng-template>
          </dp-virtual-list>

          <dp-semantic-zoom
            [visible]="zoomVisible()"
            [availableHeaders]="availableArtistHeaders()"
            (headerSelected)="onSemanticZoomSelect($event)"
            (dismissed)="zoomVisible.set(false)"
          />
        </div>
      </div>

      <!-- Pane 2: Albums for selected artist(s) -->
      <div dpPaneSecond class="dp-pane">
        <div class="dp-pane-header">
          <div class="dp-pane-header-left">
            <span class="dp-pane-count">{{ albums().length }}</span>
            <span class="dp-pane-title">{{ albumsLabel() }}</span>
          </div>
          <div class="dp-pane-header-right">
            @if (albumSelection.hasSelection()) {
              <dp-icon-button
                icon="las la-eraser"
                [size]="14"
                [buttonSize]="24"
                (pressed)="clearAlbumSelection()"
              />
            }
            <dp-icon-button
              icon="las la-compress-arrows-alt"
              [size]="12"
              [buttonSize]="24"
              (pressed)="adjustCoverSize(-16)"
            />
            <dp-icon-button
              icon="las la-expand-arrows-alt"
              [size]="12"
              [buttonSize]="24"
              (pressed)="adjustCoverSize(16)"
            />
            <div class="dp-btn dp-pill-btn" (pointerup)="openAlbumOrderMenu($event)" (tap)="cycleAlbumOrder()">
              <span class="dp-pill-btn-text">{{ albumOrderLabel() }}</span>
              <dp-icon name="las la-angle-down" [size]="11" />
            </div>
          </div>
        </div>

        <div class="dp-pane-list-wrap">
          <dp-virtual-grid
            [items]="albums()"
            [itemWidth]="albumCardWidth()"
            [itemHeight]="albumCardHeight()"
            [gap]="10"
            [trackBy]="trackByAlbum"
          >
            <ng-template let-album let-index="index">
              <div
                class="dp-album-card"
                [class.dp-album-card-selected]="albumSelection.isSelected(album.albumKey)"
                (pointerdown)="onAlbumPointerDown($event, album, index)"
                (pointerup)="onAlbumPointerUp($event, album, index)"
                (dblclick)="playAlbum(album)"
              >
                <div
                  class="dp-album-cover"
                  [class.dp-album-cover-square]="showSquareImages()"
                  [style.width.px]="albumCoverSize()"
                  [style.height.px]="albumCoverSize()"
                >
                  @if (resolveAlbumImage(album)) {
                    <img class="dp-album-cover-img" [src]="resolveAlbumImage(album)" />
                  } @else {
                    <dp-icon name="las la-compact-disc" [size]="36" />
                  }
                  @if (useCompactYearView() && album.year > 0) {
                    <div class="dp-album-year-badge">
                      <span class="dp-album-year-badge-text">{{ album.year }}</span>
                    </div>
                  }
                </div>
                <div class="dp-album-info">
                  <span class="dp-album-title">{{ album.albumTitle }}</span>
                  <span class="dp-album-artist">{{ album.albumArtists[0] || '' }}</span>
                  @if (!useCompactYearView() && album.year > 0) {
                    <span class="dp-album-year">{{ album.year }}</span>
                  }
                </div>
              </div>
            </ng-template>
          </dp-virtual-grid>
        </div>
      </div>

      <!-- Pane 3: Tracks for selected artist/album -->
      <div dpPaneThird class="dp-pane dp-pane-side">
        <div class="dp-pane-header">
          <div class="dp-pane-header-left">
            <span class="dp-pane-count">{{ tracks().length }}</span>
            <span class="dp-pane-title">{{ tracksLabel() }}</span>
            <dp-icon-button
              icon="las la-random"
              [size]="14"
              [buttonSize]="24"
              (pressed)="shuffleVisibleTracks()"
            />
          </div>
          <div class="dp-pane-header-right">
            <dp-icon-button
              icon="las la-crosshairs"
              [size]="14"
              [buttonSize]="24"
              (pressed)="scrollToPlayingTrack()"
            />
            <div class="dp-btn dp-pill-btn" (pointerup)="openTrackOrderMenu($event)" (tap)="cycleTrackOrder()">
              <span class="dp-pill-btn-text">{{ trackOrderLabel() }}</span>
              <dp-icon name="las la-angle-down" [size]="11" />
            </div>
          </div>
        </div>

        <div class="dp-pane-list-wrap">
          <dp-virtual-list
            #trackList
            [items]="tracks()"
            [itemHeight]="trackRowHeight()"
            [trackBy]="trackByTrack"
          >
            <ng-template let-track let-index="index">
              <div
                class="dp-track-row"
                [class.dp-track-row-playing]="isPlayingTrack(track)"
                [class.dp-track-row-selected]="trackSelection.isSelected(track.id)"
                (pointerdown)="onTrackPointerDown($event, track, index)"
                (pointerup)="onTrackPointerUp($event, track, index)"
                (dblclick)="playTrack(track)"
              >
                <div class="dp-track-indicator-slot">
                  @if (isPlayingTrack(track)) {
                    <dp-playback-indicator [playing]="isAudioPlaying()" [size]="13" />
                  } @else {
                    <span class="dp-track-num">{{ formatTrackNum(track.trackNumber) }}</span>
                  }
                </div>
                <div class="dp-track-main">
                  <span class="dp-track-title" [class.dp-track-title-playing]="isPlayingTrack(track)">
                    {{ track.title }}
                  </span>
                  @if (!useCompactTrackListView()) {
                    <span class="dp-track-subtitle">{{ track.artists.join(', ') }}</span>
                  }
                </div>
                @if (showLove()) {
                  <dp-love
                    [love]="track.love"
                    [size]="12"
                    (loveChange)="onLoveChange(track, $event)"
                  />
                }
                <span class="dp-track-duration">{{ formatDuration(track.durationInSeconds) }}</span>
              </div>
            </ng-template>
          </dp-virtual-list>
        </div>
      </div>
    </dp-split-pane>
  `,
})
export class CollectionArtistsComponent {
  @ViewChild('artistList') artistListRef?: DpVirtualListComponent<Artist>;
  @ViewChild('trackList') trackListRef?: DpVirtualListComponent<TrackModel>;

  private readonly activeSignal = signal<boolean>(true);

  @Input()
  set active(value: boolean) {
    this.activeSignal.set(Boolean(value));
  }
  get active(): boolean {
    return this.activeSignal();
  }

  @Output() readonly totalsChange = new EventEmitter<CollectionTotals>();

  readonly artistSelection = new CollectionSelectionModel<string>();
  readonly albumSelection = new CollectionSelectionModel<string>();
  readonly trackSelection = new CollectionSelectionModel<number>();

  readonly artistType = signal<ArtistType>(ArtistType.AllArtists);
  readonly artistOrder = signal<ArtistOrder>('byArtistAscending');
  readonly albumOrder = signal<AlbumOrder>('byAlbumTitleAscending');
  readonly trackOrder = signal<TrackOrder>('byAlbum');
  readonly zoomVisible = signal<boolean>(false);

  private readonly leftPanePct = computed(() =>
    Math.max(15, Math.min(45, this.settings.settings().artistsLeftPaneWidthPercent || 25)),
  );
  private readonly rightPanePct = computed(() =>
    Math.max(20, Math.min(50, this.settings.settings().artistsRightPaneWidthPercent || 25)),
  );
  private readonly sortPrefixes = computed(() => this.settings.settings().sortPrefixes);

  readonly paneSizes = computed<number[]>(() => {
    const left = this.leftPanePct();
    const right = this.rightPanePct();
    const middle = Math.max(20, 100 - left - right);
    return [left, middle, right];
  });

  readonly showArtistImages = computed(() => this.settings.settings().showArtistImages);
  readonly showSquareImages = computed(() => this.settings.settings().showSquareImages);
  readonly albumCoverSize = computed(() => Math.max(80, Math.min(240, this.settings.settings().albumCoverSize || 130)));
  readonly albumCardWidth = computed(() => this.albumCoverSize() + 12);
  readonly albumCardHeight = computed(() => this.albumCoverSize() + (this.useCompactYearView() ? 48 : 62));
  readonly useCompactYearView = computed(() => this.settings.settings().useCompactYearView);
  readonly useCompactTrackListView = computed(() => this.settings.settings().useCompactTrackListView);
  readonly showLove = computed(() => this.settings.settings().showLove);
  readonly artistRowHeight = computed(() => (this.showArtistImages() ? 42 : 30));
  readonly trackRowHeight = computed(() => (this.useCompactTrackListView() ? 28 : 42));

  readonly artists = activeComputed<Artist[]>(
    this.activeSignal,
    () =>
      this.data.getArtists(
        this.artistType(),
        this.artistOrder(),
        this.searchService.debouncedSearchText(),
      ),
    [],
  );

  readonly availableArtistHeaders = activeComputed<string[]>(
    this.activeSignal,
    () => {
      const prefixes = this.sortPrefixes();
      const set = new Set<string>();
      for (const a of this.artists()) {
        const stripped = SortHelper.stripSortPrefix(a.displayName, prefixes);
        set.add(getSemanticHeader(stripped));
      }
      return Array.from(set);
    },
    [],
  );

  readonly albums = activeComputed<Album[]>(
    this.activeSignal,
    () => {
      const selectedArtists = this.artistSelection.getSelectedKeys();
      return this.data.getAlbums({
        selectedArtists,
        artistType: this.artistType(),
        order: this.albumOrder(),
        searchText: this.searchService.debouncedSearchText(),
      });
    },
    [],
  );

  readonly tracks = activeComputed<TrackModel[]>(
    this.activeSignal,
    () => {
      const selectedArtists = this.artistSelection.getSelectedKeys();
      const selectedAlbums = this.albumSelection.getSelectedKeys();
      return this.data.getTracks({
        selectedArtists,
        artistType: this.artistType(),
        selectedAlbumKeys: selectedAlbums,
        order: this.trackOrder(),
        searchText: this.searchService.debouncedSearchText(),
      });
    },
    [],
  );

  readonly artistTypeLabel = computed(() => {
    const t = this.artistType();
    if (t === ArtistType.TrackArtists) return this.translator.get('track-artists');
    if (t === ArtistType.AlbumArtists) return this.translator.get('album-artists');
    return this.translator.get('all-artists');
  });

  readonly artistOrderLabel = computed(() =>
    this.translator.get(
      this.artistOrder() === 'byArtistDescending' ? 'by-artist-descending' : 'by-artist-ascending',
    ),
  );

  readonly albumsLabel = computed(() =>
    this.translator.get(this.albums().length === 1 ? 'album' : 'albums'),
  );

  readonly tracksLabel = computed(() =>
    this.translator.get(this.tracks().length === 1 ? 'track' : 'tracks'),
  );

  readonly albumOrderLabel = computed(() => {
    const found = ALBUM_ORDERS.find((o) => o.value === this.albumOrder());
    return this.translator.get(found?.labelKey ?? 'by-album-title-ascending');
  });

  readonly trackOrderLabel = computed(() => {
    const found = TRACK_ORDERS.find((o) => o.value === this.trackOrder());
    return this.translator.get(found?.labelKey ?? 'by-album');
  });

  private readonly playingTrackId = activeComputed<number | null>(
    this.activeSignal,
    () => this.playback.state().currentTrack?.id ?? null,
    null,
  );
  private readonly playingTrackPath = activeComputed<string>(
    this.activeSignal,
    () => this.playback.state().currentTrack?.path ?? '',
    '',
  );

  readonly isAudioPlaying = activeComputed<boolean>(
    this.activeSignal,
    () => {
      const state = this.playback.state();
      return state.isPlaying && state.canPause;
    },
    false,
  );

  readonly trackByArtist = (_index: number, item: Artist) => item.name;
  readonly trackByAlbum = (_index: number, item: Album) => item.albumKey;
  readonly trackByTrack = (_index: number, item: TrackModel) => item.id;

  constructor(
    private readonly data: CollectionDataService,
    private readonly settings: SettingsService,
    private readonly searchService: SearchService,
    private readonly playback: PlaybackService,
    private readonly translator: TranslatorService,
    private readonly contextMenu: DpContextMenuService,
  ) {
    this.restorePersistedState();

    effect(() => {
      if (!this.activeSignal()) return;
      this.totalsChange.emit(computeCollectionTotals(this.tracks()));
    });
  }

  onPaneSizesChanged(sizes: number[]): void {
    if (sizes.length === 3) {
      this.settings.set('artistsLeftPaneWidthPercent', Math.round(sizes[0]));
      this.settings.set('artistsRightPaneWidthPercent', Math.round(sizes[2]));
    }
  }

  cycleArtistType(): void {
    const next =
      this.artistType() === ArtistType.TrackArtists
        ? ArtistType.AlbumArtists
        : this.artistType() === ArtistType.AlbumArtists
          ? ArtistType.AllArtists
          : ArtistType.TrackArtists;
    this.setArtistType(next);
  }

  setArtistType(type: ArtistType): void {
    this.artistType.set(type);
    this.settings.set('artistsTabSelectedArtistType', String(type));
    this.artistSelection.clear();
    this.albumSelection.clear();
  }

  openArtistTypeMenu(event: CollectionPointerEventLike): void {
    if (!isSecondaryMouseButton(event)) return;
    const pt = getPointerClientPoint(event);
    const items: DpContextMenuItem[] = [
      {
        id: 'type-track',
        label: this.translator.get('track-artists'),
        checked: this.artistType() === ArtistType.TrackArtists,
        action: () => this.setArtistType(ArtistType.TrackArtists),
      },
      {
        id: 'type-album',
        label: this.translator.get('album-artists'),
        checked: this.artistType() === ArtistType.AlbumArtists,
        action: () => this.setArtistType(ArtistType.AlbumArtists),
      },
      {
        id: 'type-all',
        label: this.translator.get('all-artists'),
        checked: this.artistType() === ArtistType.AllArtists,
        action: () => this.setArtistType(ArtistType.AllArtists),
      },
    ];
    this.contextMenu.open({ x: pt.x, y: pt.y, items });
  }

  toggleArtistOrder(): void {
    const next: ArtistOrder =
      this.artistOrder() === 'byArtistAscending' ? 'byArtistDescending' : 'byArtistAscending';
    this.artistOrder.set(next);
    this.settings.set('artistsTabSelectedArtistOrder', next);
  }

  cycleAlbumOrder(): void {
    const idx = ALBUM_ORDERS.findIndex((o) => o.value === this.albumOrder());
    const next = ALBUM_ORDERS[(idx + 1) % ALBUM_ORDERS.length].value;
    this.setAlbumOrder(next);
  }

  setAlbumOrder(order: AlbumOrder): void {
    this.albumOrder.set(order);
    this.settings.set('artistsTabSelectedAlbumOrder', order);
  }

  openAlbumOrderMenu(event: CollectionPointerEventLike): void {
    if (!isSecondaryMouseButton(event)) return;
    const pt = getPointerClientPoint(event);
    this.contextMenu.open({
      x: pt.x,
      y: pt.y,
      items: ALBUM_ORDERS.map((o) => ({
        id: `ao-${o.value}`,
        label: this.translator.get(o.labelKey),
        checked: this.albumOrder() === o.value,
        action: () => this.setAlbumOrder(o.value),
      })),
    });
  }

  cycleTrackOrder(): void {
    const idx = TRACK_ORDERS.findIndex((o) => o.value === this.trackOrder());
    const next = TRACK_ORDERS[(idx + 1) % TRACK_ORDERS.length].value;
    this.setTrackOrder(next);
  }

  setTrackOrder(order: TrackOrder): void {
    this.trackOrder.set(order);
    this.settings.set('artistsTabSelectedTrackOrder', order);
  }

  openTrackOrderMenu(event: CollectionPointerEventLike): void {
    if (!isSecondaryMouseButton(event)) return;
    const pt = getPointerClientPoint(event);
    this.contextMenu.open({
      x: pt.x,
      y: pt.y,
      items: TRACK_ORDERS.map((o) => ({
        id: `to-${o.value}`,
        label: this.translator.get(o.labelKey),
        checked: this.trackOrder() === o.value,
        action: () => this.setTrackOrder(o.value),
      })),
    });
  }

  adjustCoverSize(delta: number): void {
    const next = Math.max(80, Math.min(240, this.albumCoverSize() + delta));
    this.settings.set('albumCoverSize', next);
  }

  openSemanticZoom(): void {
    this.zoomVisible.set(true);
  }

  onSemanticZoomSelect(header: string): void {
    const target = header.toLowerCase();
    const prefixes = this.settings.settings().sortPrefixes;
    const idx = this.artists().findIndex(
      (a) => getSemanticHeader(SortHelper.stripSortPrefix(a.displayName, prefixes)) === target,
    );
    if (idx >= 0) {
      this.artistListRef?.scrollToIndex(idx, 'start');
    }
  }

  clearArtistSelection(): void {
    this.artistSelection.clear();
    this.albumSelection.clear();
    this.settings.set('artistsTabSelectedArtist', '');
    this.settings.set('artistsTabSelectedAlbum', '');
  }

  clearAlbumSelection(): void {
    this.albumSelection.clear();
    this.settings.set('artistsTabSelectedAlbum', '');
  }

  onArtistPointerDown(event: CollectionPointerEventLike, artist: Artist, index: number): void {
    if (isSecondaryMouseButton(event)) {
      this.artistSelection.ensureSelectedForContextMenu(artist.name, index);
      return;
    }
    const keys = this.artists().map((a) => a.name);
    const { isDoubleClick } = this.artistSelection.handleClick(keys, artist.name, index, event);
    this.albumSelection.clear();
    this.settings.set('artistsTabSelectedArtist', this.artistSelection.getSelectedKeys()[0] ?? '');
    this.settings.set('artistsTabSelectedAlbum', '');

    if (isDoubleClick || (this.settings.get('playOnSingleClick') && !event.ctrlKey && !event.shiftKey)) {
      this.playArtist(artist);
    }
  }

  async onArtistPointerUp(event: CollectionPointerEventLike, artist: Artist, index: number): Promise<void> {
    if (!isSecondaryMouseButton(event)) return;
    this.artistSelection.ensureSelectedForContextMenu(artist.name, index);
    const selectedSet = this.artistSelection.selectedKeys();
    const selectedArtists = this.artists().filter((a) => selectedSet.has(a.name));
    const artistTracks = this.data.getTracks({
      selectedArtists: selectedArtists.map((a) => a.name),
      artistType: this.artistType(),
      order: this.trackOrder(),
    });
    const items = await this.data.buildArtistContextMenuAsync(selectedArtists, artistTracks);
    this.contextMenu.openFromRightClick(event, items);
  }

  playArtist(artist: Artist): void {
    const artistTracks = this.data.getTracks({
      selectedArtists: [artist.name],
      artistType: this.artistType(),
      order: this.trackOrder(),
    });
    void this.playback.enqueueAndPlayTracksAsync(artistTracks);
  }

  shuffleAllArtists(): void {
    const all = this.data.getTracks({ order: 'byAlbum' });
    if (all.length === 0) return;
    if (!this.playback.isShuffled) {
      this.playback.toggleIsShuffled();
    }
    void this.playback.enqueueAndPlayTracksAsync(all);
  }

  onAlbumPointerDown(event: CollectionPointerEventLike, album: Album, index: number): void {
    if (isSecondaryMouseButton(event)) {
      this.albumSelection.ensureSelectedForContextMenu(album.albumKey, index);
      return;
    }
    const keys = this.albums().map((a) => a.albumKey);
    const { isDoubleClick } = this.albumSelection.handleClick(keys, album.albumKey, index, event);
    this.settings.set('artistsTabSelectedAlbum', this.albumSelection.getSelectedKeys()[0] ?? '');

    if (isDoubleClick || (this.settings.get('playOnSingleClick') && !event.ctrlKey && !event.shiftKey)) {
      this.playAlbum(album);
    }
  }

  async onAlbumPointerUp(event: CollectionPointerEventLike, album: Album, index: number): Promise<void> {
    if (!isSecondaryMouseButton(event)) return;
    this.albumSelection.ensureSelectedForContextMenu(album.albumKey, index);
    const selectedSet = this.albumSelection.selectedKeys();
    const selectedAlbums = this.albums().filter((a) => selectedSet.has(a.albumKey));
    const albumTracks = this.data.getTracks({
      selectedAlbumKeys: selectedAlbums.map((a) => a.albumKey),
      order: this.trackOrder(),
    });
    const items = await this.data.buildAlbumContextMenuAsync(selectedAlbums, albumTracks);
    this.contextMenu.openFromRightClick(event, items);
  }

  playAlbum(album: Album): void {
    const albumTracks = this.data.getTracks({
      selectedAlbumKeys: [album.albumKey],
      order: this.trackOrder(),
    });
    void this.playback.enqueueAndPlayTracksAsync(albumTracks);
  }

  onTrackPointerDown(event: CollectionPointerEventLike, track: TrackModel, index: number): void {
    if (isSecondaryMouseButton(event)) {
      this.trackSelection.ensureSelectedForContextMenu(track.id, index);
      return;
    }
    const keys = this.tracks().map((t) => t.id);
    const { isDoubleClick } = this.trackSelection.handleClick(keys, track.id, index, event);
    if (isDoubleClick || (this.settings.get('playOnSingleClick') && !event.ctrlKey && !event.shiftKey)) {
      this.playTrack(track);
    }
  }

  async onTrackPointerUp(event: CollectionPointerEventLike, track: TrackModel, index: number): Promise<void> {
    if (!isSecondaryMouseButton(event)) return;
    this.trackSelection.ensureSelectedForContextMenu(track.id, index);
    const selectedSet = this.trackSelection.selectedKeys();
    const selectedTracks = this.tracks().filter((t) => selectedSet.has(t.id));
    const items = await this.data.buildTrackContextMenuAsync(selectedTracks, this.tracks());
    this.contextMenu.openFromRightClick(event, items);
  }

  playTrack(track: TrackModel): void {
    void this.playback.enqueueAndPlayTracksAsync(this.tracks(), track);
  }

  shuffleVisibleTracks(): void {
    const list = this.tracks();
    if (list.length === 0) return;
    if (!this.playback.isShuffled) {
      this.playback.toggleIsShuffled();
    }
    void this.playback.enqueueAndPlayTracksAsync(list);
  }

  scrollToPlayingTrack(): void {
    const current = this.playback.state().currentTrack;
    if (!current) return;
    const idx = this.tracks().findIndex((t) => t.id === current.id || t.path === current.path);
    if (idx >= 0) {
      this.trackListRef?.scrollToIndex(idx, 'center');
    }
  }

  isPlayingTrack(track: TrackModel): boolean {
    const id = this.playingTrackId();
    const path = this.playingTrackPath();
    return (id !== null && id === track.id) || (path !== '' && path === track.path);
  }

  onLoveChange(track: TrackModel, love: number): void {
    this.data.updateTrackLove(track, love);
  }

  resolveArtistImage(artist: Artist): string {
    return this.data.resolveArtistArtworkPath(artist.artworkId);
  }

  resolveAlbumImage(album: Album): string {
    return this.data.resolveAlbumArtworkPath(album.artworkId);
  }

  formatDuration(seconds: number): string {
    return FormatHelper.formatTrackDuration(seconds);
  }

  formatTrackNum(num: number): string {
    return num > 0 ? String(num) : '';
  }

  private restorePersistedState(): void {
    const savedType = Number(this.settings.get('artistsTabSelectedArtistType'));
    if (savedType === ArtistType.TrackArtists || savedType === ArtistType.AlbumArtists || savedType === ArtistType.AllArtists) {
      this.artistType.set(savedType);
    }

    const savedArtistOrder = this.settings.get('artistsTabSelectedArtistOrder');
    if (savedArtistOrder === 'byArtistAscending' || savedArtistOrder === 'byArtistDescending') {
      this.artistOrder.set(savedArtistOrder);
    }

    const savedAlbumOrder = this.settings.get('artistsTabSelectedAlbumOrder') as AlbumOrder;
    if (ALBUM_ORDERS.some((o) => o.value === savedAlbumOrder)) {
      this.albumOrder.set(savedAlbumOrder);
    }

    const savedTrackOrder = this.settings.get('artistsTabSelectedTrackOrder') as TrackOrder;
    if (TRACK_ORDERS.some((o) => o.value === savedTrackOrder)) {
      this.trackOrder.set(savedTrackOrder);
    }

    const savedArtist = this.settings.get('artistsTabSelectedArtist');
    if (savedArtist) {
      this.artistSelection.setSelection([savedArtist]);
    }
    const savedAlbum = this.settings.get('artistsTabSelectedAlbum');
    if (savedAlbum) {
      this.albumSelection.setSelection([savedAlbum]);
    }
  }
}
