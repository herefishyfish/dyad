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
import { CollectionActionsService } from '../collection-actions.service';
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
  selector: 'dp-collection-albums',
  standalone: true,
  imports: [
    DpSplitPaneComponent,
    DpVirtualGridComponent,
    DpVirtualListComponent,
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
      [panes]="2"
      [sizes]="paneSizes()"
      [minSizes]="[35, 22]"
      (dragEnd)="onPaneSizesChanged($event)"
    >
      <!-- Pane 1: Albums Grid -->
      <div dpPaneFirst class="dp-pane">
        <div class="dp-pane-header">
          <div class="dp-pane-header-left">
            <span class="dp-pane-count">{{ albums().length }}</span>
            <span class="dp-pane-title">{{ albumsLabel() }}</span>
            <dp-icon-button
              icon="las la-random"
              [size]="14"
              [buttonSize]="24"
              (pressed)="shuffleAllAlbums()"
            />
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
            <div class="dp-btn dp-pill-btn" (tap)="zoomVisible.set(true)">
              <span class="dp-pill-btn-text">A-Z</span>
            </div>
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
            <div
              class="dp-btn dp-pill-btn"
              (pointerup)="openAlbumOrderMenu($event)"
              (tap)="cycleAlbumOrder()"
            >
              <span class="dp-pill-btn-text">{{ albumOrderLabel() }}</span>
              <dp-icon name="las la-angle-down" [size]="11" />
            </div>
          </div>
        </div>

        <div class="dp-pane-list-wrap">
          <dp-virtual-grid
            #albumGrid
            [items]="albums()"
            [itemWidth]="albumCardWidth()"
            [itemHeight]="albumCardHeight()"
            [gap]="12"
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
                    <dp-icon name="las la-compact-disc" [size]="38" />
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

          <dp-semantic-zoom
            [visible]="zoomVisible()"
            [availableHeaders]="availableAlbumHeaders()"
            (headerSelected)="onSemanticZoomSelect($event)"
            (dismissed)="zoomVisible.set(false)"
          />
        </div>
      </div>

      <!-- Pane 2: Selected Album Detail + Tracks -->
      <div dpPaneSecond class="dp-pane dp-pane-side">
        @if (primarySelectedAlbum(); as selected) {
          <div class="dp-album-detail-header">
            <div class="dp-album-detail-cover">
              @if (resolveAlbumImage(selected)) {
                <img class="dp-album-cover-img" [src]="resolveAlbumImage(selected)" />
              } @else {
                <dp-icon name="las la-compact-disc" [size]="30" />
              }
            </div>
            <div class="dp-album-detail-meta">
              <span class="dp-album-detail-title">{{ selected.albumTitle }}</span>
              <span class="dp-album-detail-artist">
                {{ selected.albumArtists.join(', ') }}
                @if (selected.year > 0) {
                  · {{ selected.year }}
                }
              </span>
              <div class="dp-album-detail-actions">
                <dp-icon-button
                  icon="las la-play"
                  [size]="13"
                  [buttonSize]="26"
                  (pressed)="playAlbum(selected)"
                />
                <dp-icon-button
                  icon="las la-random"
                  [size]="13"
                  [buttonSize]="26"
                  (pressed)="shuffleVisibleTracks()"
                />
                <dp-icon-button
                  icon="las la-pen"
                  [size]="13"
                  [buttonSize]="26"
                  (pressed)="editAlbum(selected)"
                />
              </div>
            </div>
          </div>
        }

        <div class="dp-pane-header">
          <div class="dp-pane-header-left">
            <span class="dp-pane-count">{{ tracks().length }}</span>
            <span class="dp-pane-title">{{ tracksLabel() }}</span>
          </div>
          <div class="dp-pane-header-right">
            <dp-icon-button
              icon="las la-crosshairs"
              [size]="14"
              [buttonSize]="24"
              (pressed)="scrollToPlayingTrack()"
            />
            <div
              class="dp-btn dp-pill-btn"
              (pointerup)="openTrackOrderMenu($event)"
              (tap)="cycleTrackOrder()"
            >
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
export class CollectionAlbumsComponent {
  @ViewChild('albumGrid') albumGridRef?: DpVirtualGridComponent<Album>;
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

  readonly albumSelection = new CollectionSelectionModel<string>();
  readonly trackSelection = new CollectionSelectionModel<number>();

  readonly albumOrder = signal<AlbumOrder>('byAlbumTitleAscending');
  readonly trackOrder = signal<TrackOrder>('byAlbum');
  readonly zoomVisible = signal<boolean>(false);

  private readonly rightPanePct = computed(() =>
    Math.max(22, Math.min(60, this.settings.settings().albumsRightPaneWidthPercent || 30)),
  );
  private readonly sortPrefixes = computed(() => this.settings.settings().sortPrefixes);

  readonly paneSizes = computed<number[]>(() => {
    const right = this.rightPanePct();
    return [100 - right, right];
  });

  readonly showSquareImages = computed(() => this.settings.settings().showSquareImages);

  readonly albumCoverSize = computed(() => Math.max(80, Math.min(240, this.settings.settings().albumCoverSize || 130)));
  readonly albumCardWidth = computed(() => this.albumCoverSize() + 12);
  readonly albumCardHeight = computed(() => this.albumCoverSize() + (this.useCompactYearView() ? 48 : 62));
  readonly useCompactYearView = computed(() => this.settings.settings().useCompactYearView);
  readonly useCompactTrackListView = computed(() => this.settings.settings().useCompactTrackListView);
  readonly showLove = computed(() => this.settings.settings().showLove);
  readonly trackRowHeight = computed(() => (this.useCompactTrackListView() ? 28 : 42));

  readonly albums = activeComputed<Album[]>(
    this.activeSignal,
    () =>
      this.data.getAlbums({
        order: this.albumOrder(),
        searchText: this.searchService.debouncedSearchText(),
      }),
    [],
  );

  readonly availableAlbumHeaders = activeComputed<string[]>(
    this.activeSignal,
    () => {
      const prefixes = this.sortPrefixes();
      const set = new Set<string>();
      for (const album of this.albums()) {
        const target = this.albumOrder() === 'byAlbumArtist' ? album.albumArtists[0] ?? album.albumTitle : album.albumTitle;
        set.add(getSemanticHeader(SortHelper.stripSortPrefix(target, prefixes)));
      }
      return Array.from(set);
    },
    [],
  );

  readonly primarySelectedAlbum = activeComputed<Album | undefined>(
    this.activeSignal,
    () => {
      const keys = this.albumSelection.getSelectedKeys();
      if (keys.length === 0) return undefined;
      return this.albums().find((a) => a.albumKey === keys[0]);
    },
    undefined,
  );

  readonly tracks = activeComputed<TrackModel[]>(
    this.activeSignal,
    () =>
      this.data.getTracks({
        selectedAlbumKeys: this.albumSelection.getSelectedKeys(),
        order: this.trackOrder(),
        searchText: this.searchService.debouncedSearchText(),
      }),
    [],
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

  readonly trackByAlbum = (_index: number, item: Album) => item.albumKey;
  readonly trackByTrack = (_index: number, item: TrackModel) => item.id;

  constructor(
    private readonly data: CollectionDataService,
    private readonly actions: CollectionActionsService,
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
    if (sizes.length === 2) {
      this.settings.set('albumsRightPaneWidthPercent', Math.round(sizes[1]));
    }
  }

  cycleAlbumOrder(): void {
    const idx = ALBUM_ORDERS.findIndex((o) => o.value === this.albumOrder());
    const next = ALBUM_ORDERS[(idx + 1) % ALBUM_ORDERS.length].value;
    this.setAlbumOrder(next);
  }

  setAlbumOrder(order: AlbumOrder): void {
    this.albumOrder.set(order);
    this.settings.set('albumsTabSelectedAlbumOrder', order);
  }

  openAlbumOrderMenu(event: CollectionPointerEventLike): void {
    if (!isSecondaryMouseButton(event)) return;
    const pt = getPointerClientPoint(event);
    this.contextMenu.open({
      x: pt.x,
      y: pt.y,
      items: ALBUM_ORDERS.map((o) => ({
        id: `aao-${o.value}`,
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
    this.settings.set('albumsTabSelectedTrackOrder', order);
  }

  openTrackOrderMenu(event: CollectionPointerEventLike): void {
    if (!isSecondaryMouseButton(event)) return;
    const pt = getPointerClientPoint(event);
    this.contextMenu.open({
      x: pt.x,
      y: pt.y,
      items: TRACK_ORDERS.map((o) => ({
        id: `ato-${o.value}`,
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

  onSemanticZoomSelect(header: string): void {
    const target = header.toLowerCase();
    const prefixes = this.settings.settings().sortPrefixes;
    const idx = this.albums().findIndex((album) => {
      const label = this.albumOrder() === 'byAlbumArtist' ? album.albumArtists[0] ?? album.albumTitle : album.albumTitle;
      return getSemanticHeader(SortHelper.stripSortPrefix(label, prefixes)) === target;
    });
    if (idx >= 0) {
      this.albumGridRef?.scrollToIndex(idx, 'start');
    }
  }

  clearAlbumSelection(): void {
    this.albumSelection.clear();
    this.settings.set('albumsTabSelectedAlbum', '');
  }

  onAlbumPointerDown(event: CollectionPointerEventLike, album: Album, index: number): void {
    if (isSecondaryMouseButton(event)) {
      this.albumSelection.ensureSelectedForContextMenu(album.albumKey, index);
      return;
    }
    const keys = this.albums().map((a) => a.albumKey);
    const { isDoubleClick } = this.albumSelection.handleClick(keys, album.albumKey, index, event);
    this.settings.set('albumsTabSelectedAlbum', this.albumSelection.getSelectedKeys()[0] ?? '');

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

  editAlbum(album: Album): void {
    void this.actions.requestEditAlbumAsync(album);
  }

  shuffleAllAlbums(): void {
    const all = this.data.getTracks({ order: 'byAlbum' });
    if (all.length === 0) return;
    if (!this.playback.isShuffled) {
      this.playback.toggleIsShuffled();
    }
    void this.playback.enqueueAndPlayTracksAsync(all);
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
    const savedAlbumOrder = this.settings.get('albumsTabSelectedAlbumOrder') as AlbumOrder;
    if (ALBUM_ORDERS.some((o) => o.value === savedAlbumOrder)) {
      this.albumOrder.set(savedAlbumOrder);
    }
    const savedTrackOrder = this.settings.get('albumsTabSelectedTrackOrder') as TrackOrder;
    if (TRACK_ORDERS.some((o) => o.value === savedTrackOrder)) {
      this.trackOrder.set(savedTrackOrder);
    }
    const savedAlbum = this.settings.get('albumsTabSelectedAlbum');
    if (savedAlbum) {
      this.albumSelection.setSelection([savedAlbum]);
    }
  }
}
