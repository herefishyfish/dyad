import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Inject,
  Input,
  NO_ERRORS_SCHEMA,
  OnDestroy,
  OnInit,
  Optional,
  Output,
  computed,
  effect,
  signal,
} from '@angular/core';
import { Subscription } from 'rxjs';
import {
  DYAD_FILE_SYSTEM,
  FormatHelper,
  IFileSystem,
  NotificationService,
  PlaybackService,
  Playlist,
  PlaylistFolder,
  PlaylistOrder,
  PlaylistService,
  SearchHelper,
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
  DpIconTextButtonComponent,
  DpLoveComponent,
  DpModalService,
  DpPlaybackIndicatorComponent,
  DpSplitPaneComponent,
  DpVirtualGridComponent,
  DpVirtualListComponent,
  getPointerClientPoint,
  isSecondaryMouseButton,
  tryReleasePointerCapture,
  trySetPointerCapture,
} from '@dyad/ui';
import { CollectionActionsService } from '../collection-actions.service';
import { CollectionDataService } from '../collection-data.service';
import {
  CollectionPointerEventLike,
  CollectionSelectionModel,
  CollectionTotals,
  activeComputed,
  computeCollectionTotals,
} from '../collection-selection.helper';

const PLAYLIST_TRACK_ORDERS: ReadonlyArray<{ value: TrackOrder; labelKey: string }> = [
  { value: 'none', labelKey: 'by-playlist-name-ascending' },
  { value: 'byTrackTitleAscending', labelKey: 'by-track-title-ascending' },
  { value: 'byTrackTitleDescending', labelKey: 'by-track-title-descending' },
  { value: 'byAlbum', labelKey: 'by-album' },
  { value: 'byRating', labelKey: 'by-rating' },
];

@Component({
  selector: 'dp-collection-playlists',
  standalone: true,
  imports: [
    DpSplitPaneComponent,
    DpVirtualListComponent,
    DpVirtualGridComponent,
    DpIconComponent,
    DpIconButtonComponent,
    DpIconTextButtonComponent,
    DpLoveComponent,
    DpPlaybackIndicatorComponent,
  ],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dp-split-pane
      [panes]="3"
      [sizes]="paneSizes()"
      [minSizes]="[15, 22, 22]"
      (dragEnd)="onPaneSizesChanged($event)"
    >
      <!-- Pane 1: Playlist Folders -->
      <div dpPaneFirst class="dp-pane dp-pane-side">
        <div class="dp-pane-header">
          <div class="dp-pane-header-left">
            <span class="dp-pane-count">{{ folders().length }}</span>
            <span class="dp-pane-title">{{ foldersLabel() }}</span>
          </div>
          <div class="dp-pane-header-right">
            <dp-icon-button
              icon="las la-plus"
              [size]="14"
              [buttonSize]="24"
              (pressed)="startCreateFolder()"
            />
            @if (selectedFolder()?.isModifiable) {
              <dp-icon-button
                icon="las la-pen"
                [size]="13"
                [buttonSize]="24"
                (pressed)="startRenameSelectedFolder()"
              />
              <dp-icon-button
                icon="las la-trash"
                [size]="13"
                [buttonSize]="24"
                (pressed)="deleteSelectedFolder()"
              />
            }
          </div>
        </div>

        @if (folderInputMode() !== 'none') {
          <div class="dp-inline-input-row">
            <input
              class="dp-inline-input"
              type="text"
              [value]="folderInputValue()"
              [placeholder]="folderPlaceholder()"
              (input)="onFolderInput($event)"
              (keydown)="onFolderInputKeyDown($event)"
            />
            <dp-icon-button
              icon="las la-check"
              [size]="13"
              [buttonSize]="24"
              (pressed)="commitFolderInput()"
            />
            <dp-icon-button
              icon="las la-times"
              [size]="13"
              [buttonSize]="24"
              (pressed)="cancelFolderInput()"
            />
          </div>
        }

        <div class="dp-pane-list-wrap">
          <dp-virtual-list
            [items]="folders()"
            [itemHeight]="32"
            [trackBy]="trackByFolder"
          >
            <ng-template let-folder let-index="index">
              <div
                class="dp-list-item"
                [class.dp-list-item-selected]="selectedFolder()?.path === folder.path"
                (pointerdown)="onFolderPointerDown($event, folder)"
                (pointerup)="onFolderPointerUp($event, folder)"
              >
                <dp-icon
                  [name]="folder.isDefault ? 'lar la-folder' : 'las la-folder'"
                  [size]="14"
                />
                <span class="dp-list-item-label">
                  {{ folder.isDefault ? unsortedLabel() : folder.name }}
                </span>
              </div>
            </ng-template>
          </dp-virtual-list>
        </div>
      </div>

      <!-- Pane 2: Playlists Grid -->
      <div dpPaneSecond class="dp-pane">
        <div class="dp-pane-header">
          <div class="dp-pane-header-left">
            <span class="dp-pane-count">{{ visiblePlaylists().length }}</span>
            <span class="dp-pane-title">{{ playlistsLabel() }}</span>
          </div>
          <div class="dp-pane-header-right">
            @if (selectedPlaylist()) {
              <dp-icon-button
                icon="las la-pen"
                [size]="13"
                [buttonSize]="24"
                (pressed)="editSelectedPlaylist()"
              />
              <dp-icon-button
                icon="las la-trash"
                [size]="13"
                [buttonSize]="24"
                (pressed)="deleteSelectedPlaylist()"
              />
            }
            <dp-icon-button
              icon="las la-plus"
              [size]="14"
              [buttonSize]="24"
              (pressed)="createPlaylist()"
            />
            <dp-icon-button
              icon="las la-sync"
              [size]="14"
              [buttonSize]="24"
              (pressed)="createSmartPlaylist()"
            />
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
            <div class="dp-btn dp-pill-btn" (tap)="togglePlaylistOrder()">
              <span class="dp-pill-btn-text">{{ playlistOrderLabel() }}</span>
            </div>
          </div>
        </div>

        <div class="dp-pane-list-wrap">
          @if (visiblePlaylists().length === 0) {
            <div class="dp-empty-pane">
              <span class="dp-empty-pane-text">{{ emptyFolderLabel() }}</span>
              <div class="dp-pane-header-left">
                <dp-icon-text-button icon="las la-plus" (pressed)="createPlaylist()">
                  {{ createPlaylistLabel() }}
                </dp-icon-text-button>
                <dp-icon-text-button icon="las la-sync" (pressed)="createSmartPlaylist()">
                  Smart Playlist (.dspl)
                </dp-icon-text-button>
              </div>
            </div>
          } @else {
            <dp-virtual-grid
              [items]="visiblePlaylists()"
              [itemWidth]="playlistCardWidth()"
              [itemHeight]="playlistCardHeight()"
              [gap]="10"
              [trackBy]="trackByPlaylist"
            >
              <ng-template let-playlist let-index="index">
                <div
                  class="dp-album-card"
                  [class.dp-album-card-selected]="playlistSelection.isSelected(playlist.path)"
                  (pointerdown)="onPlaylistPointerDown($event, playlist, index)"
                  (pointerup)="onPlaylistPointerUp($event, playlist, index)"
                  (dblclick)="playPlaylist(playlist)"
                >
                  <div
                    class="dp-album-cover"
                    [class.dp-album-cover-square]="showSquareImages()"
                    [style.width.px]="playlistCoverSize()"
                    [style.height.px]="playlistCoverSize()"
                  >
                    @if (playlist.imagePath) {
                      <img class="dp-album-cover-img" [src]="playlist.imagePath" />
                    } @else {
                      <dp-icon
                        [name]="playlist.isSmartPlaylist ? 'las la-sync' : 'las la-list-ul'"
                        [size]="34"
                      />
                    }
                    @if (playlist.isSmartPlaylist) {
                      <div class="dp-playlist-badge">
                        <span class="dp-playlist-badge-text">SMART</span>
                      </div>
                    }
                  </div>
                  <div class="dp-album-info">
                    <span class="dp-album-title">{{ playlist.name }}</span>
                    <span class="dp-album-artist">
                      {{ playlist.isSmartPlaylist ? '.dspl' : '.m3u8' }}
                    </span>
                  </div>
                </div>
              </ng-template>
            </dp-virtual-grid>
          }
        </div>
      </div>

      <!-- Pane 3: Playlist Tracks -->
      <div dpPaneThird class="dp-pane dp-pane-side">
        <div class="dp-pane-header">
          <div class="dp-pane-header-left">
            <span class="dp-pane-count">{{ visibleTracks().length }}</span>
            <span class="dp-pane-title">{{ tracksLabel() }}</span>
            <dp-icon-button
              icon="las la-random"
              [size]="14"
              [buttonSize]="24"
              (pressed)="shuffleVisibleTracks()"
            />
          </div>
          <div class="dp-pane-header-right">
            <div class="dp-btn dp-pill-btn" (tap)="cycleTrackOrder()">
              <span class="dp-pill-btn-text">{{ trackOrderLabel() }}</span>
              <dp-icon name="las la-angle-down" [size]="11" />
            </div>
          </div>
        </div>

        <div class="dp-pane-list-wrap">
          <dp-virtual-list
            [items]="visibleTracks()"
            [itemHeight]="trackRowHeight()"
            [trackBy]="trackByTrackIndex"
          >
            <ng-template let-track let-index="index">
              <div
                class="dp-track-row"
                [class.dp-track-row-playing]="isPlayingTrack(track)"
                [class.dp-track-row-selected]="trackSelection.isSelected(index)"
                (pointerdown)="onTrackPointerDown($event, track, index)"
                (pointermove)="onTrackPointerMove($event, index)"
                (pointerup)="onTrackPointerUp($event, track, index)"
                (dblclick)="playTrack(track)"
              >
                @if (canReorderSelectedPlaylist()) {
                  <div
                    class="dp-btn dp-reorder-controls"
                    (pointerdown)="startDragReorder($event, index)"
                  >
                    <dp-icon name="las la-bars" [size]="12" />
                  </div>
                }
                <div class="dp-track-indicator-slot">
                  @if (isPlayingTrack(track)) {
                    <dp-playback-indicator [playing]="isAudioPlaying()" [size]="13" />
                  } @else {
                    <span class="dp-track-num">{{ index + 1 }}</span>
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
                @if (canReorderSelectedPlaylist()) {
                  <div class="dp-reorder-controls">
                    <dp-icon-button
                      icon="las la-angle-up"
                      [size]="12"
                      [buttonSize]="20"
                      [disabled]="index === 0"
                      (pressed)="moveTrack(index, index - 1)"
                    />
                    <dp-icon-button
                      icon="las la-angle-down"
                      [size]="12"
                      [buttonSize]="20"
                      [disabled]="index >= visibleTracks().length - 1"
                      (pressed)="moveTrack(index, index + 1)"
                    />
                    <dp-icon-button
                      icon="las la-times"
                      [size]="12"
                      [buttonSize]="20"
                      (pressed)="removeTrackAtIndex(index)"
                    />
                  </div>
                }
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
export class CollectionPlaylistsComponent implements OnInit, OnDestroy {
  private readonly activeSignal = signal<boolean>(true);
  private lastLoadedRevision = -1;
  private lastLoadedPlaylistPath = '';

  @Input()
  set active(value: boolean) {
    this.activeSignal.set(Boolean(value));
  }
  get active(): boolean {
    return this.activeSignal();
  }

  @Output() readonly totalsChange = new EventEmitter<CollectionTotals>();

  private readonly subs = new Subscription();

  readonly playlistSelection = new CollectionSelectionModel<string>();
  readonly trackSelection = new CollectionSelectionModel<number>();

  readonly folders = signal<PlaylistFolder[]>([]);
  readonly selectedFolder = signal<PlaylistFolder | undefined>(undefined);
  readonly playlists = signal<Playlist[]>([]);
  readonly selectedPlaylist = signal<Playlist | undefined>(undefined);
  readonly rawPlaylistTracks = signal<TrackModel[]>([]);

  readonly playlistOrder = signal<PlaylistOrder>('byPlaylistNameAscending');
  readonly trackOrder = signal<TrackOrder>('none');

  readonly folderInputMode = signal<'none' | 'create' | 'rename'>('none');
  readonly folderInputValue = signal<string>('');

  private draggingIndex: number | null = null;
  private dragStartY = 0;
  private dragPointerId: number | undefined;

  private readonly leftPanePct = computed(() =>
    Math.max(15, Math.min(45, this.settings.settings().playlistsLeftPaneWidthPercent || 25)),
  );
  private readonly rightPanePct = computed(() =>
    Math.max(22, Math.min(50, this.settings.settings().playlistsRightPaneWidthPercent || 25)),
  );

  readonly paneSizes = computed<number[]>(() => {
    const left = this.leftPanePct();
    const right = this.rightPanePct();
    const middle = Math.max(22, 100 - left - right);
    return [left, middle, right];
  });

  readonly showSquareImages = computed(() => this.settings.settings().showSquareImages);

  readonly playlistCoverSize = computed(() =>
    Math.max(80, Math.min(240, this.settings.settings().playlistCoverSize || 130)),
  );
  readonly playlistCardWidth = computed(() => this.playlistCoverSize() + 12);
  readonly playlistCardHeight = computed(() => this.playlistCoverSize() + 48);
  readonly useCompactTrackListView = computed(() => this.settings.settings().useCompactTrackListView);
  readonly showLove = computed(() => this.settings.settings().showLove);
  readonly trackRowHeight = computed(() => (this.useCompactTrackListView() ? 28 : 42));

  readonly visiblePlaylists = activeComputed<Playlist[]>(
    this.activeSignal,
    () => {
      const q = this.searchService.debouncedSearchText().trim();
      const filtered = q
        ? this.playlists().filter((p) => SearchHelper.matches(p.name, q))
        : this.playlists();
      return SortHelper.sortPlaylists(
        filtered,
        this.playlistOrder() === 'byPlaylistNameDescending',
      );
    },
    [],
  );

  readonly visibleTracks = activeComputed<TrackModel[]>(
    this.activeSignal,
    () => {
      const q = this.searchService.debouncedSearchText().trim();
      const base = q
        ? this.rawPlaylistTracks().filter((t) => this.data.trackMatchesSearch(t, q))
        : this.rawPlaylistTracks();
      const order = this.trackOrder();
      if (order === 'none') return base;
      return SortHelper.sortTracks(base, order, this.settings.settings().sortPrefixes);
    },
    [],
  );

  readonly canReorderSelectedPlaylist = activeComputed<boolean>(
    this.activeSignal,
    () => {
      const pl = this.selectedPlaylist();
      return Boolean(
        pl &&
          !pl.isSmartPlaylist &&
          this.trackOrder() === 'none' &&
          this.searchService.debouncedSearchText().trim().length === 0,
      );
    },
    false,
  );

  readonly foldersLabel = computed(() => this.translator.get('playlist-folders'));
  readonly unsortedLabel = computed(() => this.translator.get('unsorted'));
  readonly playlistsLabel = computed(() => this.translator.get('playlists'));
  readonly tracksLabel = computed(() =>
    this.translator.get(this.visibleTracks().length === 1 ? 'track' : 'tracks'),
  );
  readonly emptyFolderLabel = computed(() => this.translator.get('playlist-folder-is-empty'));
  readonly createPlaylistLabel = computed(() => this.translator.get('create-playlist'));
  readonly folderPlaceholder = computed(() => this.translator.get('playlist-folder-name'));
  readonly playlistOrderLabel = computed(() =>
    this.translator.get(
      this.playlistOrder() === 'byPlaylistNameDescending'
        ? 'by-playlist-name-descending'
        : 'by-playlist-name-ascending',
    ),
  );
  readonly trackOrderLabel = computed(() => {
    const order = this.trackOrder();
    if (order === 'none') return 'Custom';
    const found = PLAYLIST_TRACK_ORDERS.find((o) => o.value === order);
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

  readonly trackByFolder = (_index: number, item: PlaylistFolder) => item.path;
  readonly trackByPlaylist = (_index: number, item: Playlist) => item.path;
  readonly trackByTrackIndex = (index: number, item: TrackModel) => `${item.id}-${index}`;

  constructor(
    private readonly data: CollectionDataService,
    private readonly actions: CollectionActionsService,
    private readonly playlistService: PlaylistService,
    private readonly settings: SettingsService,
    private readonly searchService: SearchService,
    private readonly playback: PlaybackService,
    private readonly translator: TranslatorService,
    private readonly notifications: NotificationService,
    private readonly modalService: DpModalService,
    private readonly contextMenu: DpContextMenuService,
    @Optional() @Inject(DYAD_FILE_SYSTEM) private readonly fs?: IFileSystem,
  ) {
    this.restorePersistedState();

    effect(() => {
      if (!this.activeSignal()) return;
      this.totalsChange.emit(computeCollectionTotals(this.visibleTracks()));
    });

    effect(() => {
      if (!this.activeSignal()) return;
      // Reload playlist tracks when underlying collection revision changes
      const rev = this.data.revision();
      const pl = this.selectedPlaylist();
      if (pl && (rev !== this.lastLoadedRevision || pl.path !== this.lastLoadedPlaylistPath)) {
        this.lastLoadedRevision = rev;
        this.lastLoadedPlaylistPath = pl.path;
        void this.loadTracksForPlaylistAsync(pl);
      }
    });
  }

  ngOnInit(): void {
    this.subs.add(
      this.actions.playlistsUpdated$.subscribe(() => {
        void this.reloadAllAsync();
      }),
    );
    void this.reloadAllAsync();
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  onPaneSizesChanged(sizes: number[]): void {
    if (sizes.length === 3) {
      this.settings.set('playlistsLeftPaneWidthPercent', Math.round(sizes[0]));
      this.settings.set('playlistsRightPaneWidthPercent', Math.round(sizes[2]));
    }
  }

  togglePlaylistOrder(): void {
    const next: PlaylistOrder =
      this.playlistOrder() === 'byPlaylistNameAscending'
        ? 'byPlaylistNameDescending'
        : 'byPlaylistNameAscending';
    this.playlistOrder.set(next);
    this.settings.set('playlistsTabSelectedPlaylistOrder', next);
  }

  cycleTrackOrder(): void {
    const idx = PLAYLIST_TRACK_ORDERS.findIndex((o) => o.value === this.trackOrder());
    const next = PLAYLIST_TRACK_ORDERS[(idx + 1) % PLAYLIST_TRACK_ORDERS.length].value;
    this.trackOrder.set(next);
    this.settings.set('playlistsTabSelectedTrackOrder', next);
  }

  adjustCoverSize(delta: number): void {
    const next = Math.max(80, Math.min(240, this.playlistCoverSize() + delta));
    this.settings.set('playlistCoverSize', next);
  }

  // Playlist folder actions
  startCreateFolder(): void {
    this.folderInputMode.set('create');
    this.folderInputValue.set('');
  }

  startRenameSelectedFolder(): void {
    const folder = this.selectedFolder();
    if (!folder || !folder.isModifiable) return;
    this.folderInputMode.set('rename');
    this.folderInputValue.set(folder.name);
  }

  onFolderInput(event: any): void {
    const val = event?.target?.value ?? event?.object?.value ?? event?.value ?? '';
    this.folderInputValue.set(String(val));
  }

  onFolderInputKeyDown(event: any): void {
    if (event?.key === 'Enter') {
      void this.commitFolderInput();
    } else if (event?.key === 'Escape') {
      this.cancelFolderInput();
    }
  }

  async commitFolderInput(): Promise<void> {
    const mode = this.folderInputMode();
    const val = this.folderInputValue().trim();
    this.folderInputMode.set('none');
    if (!val) return;

    if (mode === 'create') {
      await this.actions.requestCreatePlaylistFolderAsync(val);
    } else if (mode === 'rename') {
      const folder = this.selectedFolder();
      if (folder) {
        await this.actions.requestRenamePlaylistFolderAsync(folder, val);
      }
    }
    await this.reloadAllAsync();
  }

  cancelFolderInput(): void {
    this.folderInputMode.set('none');
    this.folderInputValue.set('');
  }

  async deleteSelectedFolder(targetFolder?: PlaylistFolder): Promise<void> {
    const folder = targetFolder ?? this.selectedFolder();
    if (!folder || !folder.isModifiable) return;
    const confirmed = await this.modalService.confirm({
      title: this.translator.get('confirm-delete-playlist-folder'),
      message: this.translator.get('confirm-delete-playlist-folder-long', {
        playlistFolderName: folder.name,
      }),
      confirmLabel: this.translator.get('yes'),
      cancelLabel: this.translator.get('no'),
    });
    if (!confirmed) return;

    try {
      this.fs?.deleteDirectoryRecursively(folder.path);
      this.selectedFolder.set(undefined);
      this.selectedPlaylist.set(undefined);
      this.rawPlaylistTracks.set([]);
      await this.reloadAllAsync();
    } catch {
      this.notifications.show(this.translator.get('delete-playlist-folder-error'), {
        severity: 'error',
        autoDismissMs: 3500,
      });
    }
  }

  onFolderPointerDown(event: CollectionPointerEventLike, folder: PlaylistFolder): void {
    if (isSecondaryMouseButton(event)) {
      this.selectFolder(folder);
      return;
    }
    this.selectFolder(folder);
  }

  onFolderPointerUp(event: CollectionPointerEventLike, folder: PlaylistFolder): void {
    if (!isSecondaryMouseButton(event)) return;
    this.selectFolder(folder);
    const items: DpContextMenuItem[] = [
      {
        id: 'new-pl-in-folder',
        label: this.translator.get('create-playlist'),
        icon: 'las la-plus',
        action: () => void this.createPlaylist(folder),
      },
      {
        id: 'new-smart-pl-in-folder',
        label: 'Create smart playlist (.dspl)',
        icon: 'las la-sync',
        action: () => void this.createSmartPlaylist(folder),
      },
    ];

    if (folder.isModifiable) {
      items.push(
        { id: 'div-f', divider: true },
        {
          id: 'rename-pl-folder',
          label: this.translator.get('rename'),
          icon: 'las la-pen',
          action: () => this.startRenameSelectedFolder(),
        },
        {
          id: 'delete-pl-folder',
          label: this.translator.get('delete'),
          icon: 'las la-trash',
          danger: true,
          action: () => void this.deleteSelectedFolder(folder),
        },
      );
    }

    this.contextMenu.openFromRightClick(event, items);
  }

  // Playlist actions
  async createPlaylist(folderOverride?: PlaylistFolder): Promise<void> {
    const folder = folderOverride ?? this.selectedFolder() ?? this.folders()[0];
    if (!folder) return;
    await this.actions.requestCreatePlaylistAsync(folder);
    await this.reloadPlaylistsForFolderAsync(folder);
  }

  async createSmartPlaylist(folderOverride?: PlaylistFolder): Promise<void> {
    const folder = folderOverride ?? this.selectedFolder() ?? this.folders()[0];
    if (!folder) return;
    await this.actions.requestCreateSmartPlaylistAsync(folder);
    await this.reloadPlaylistsForFolderAsync(folder);
  }

  async editSelectedPlaylist(playlistOverride?: Playlist): Promise<void> {
    const pl = playlistOverride ?? this.selectedPlaylist();
    if (!pl) return;
    await this.actions.requestEditPlaylistAsync(pl);
  }

  async deleteSelectedPlaylist(playlistOverride?: Playlist): Promise<void> {
    const pl = playlistOverride ?? this.selectedPlaylist();
    if (!pl) return;
    const confirmed = await this.modalService.confirm({
      title: this.translator.get('confirm-delete-playlist'),
      message: this.translator.get('confirm-delete-playlist-long', { playlistName: pl.name }),
      confirmLabel: this.translator.get('yes'),
      cancelLabel: this.translator.get('no'),
    });
    if (!confirmed) return;

    try {
      await this.playlistService.deletePlaylistAsync(pl);
      if (this.selectedPlaylist()?.path === pl.path) {
        this.selectedPlaylist.set(undefined);
        this.rawPlaylistTracks.set([]);
      }
      const folder = this.selectedFolder();
      if (folder) {
        await this.reloadPlaylistsForFolderAsync(folder);
      }
    } catch {
      this.notifications.show(this.translator.get('delete-playlist-error'), {
        severity: 'error',
        autoDismissMs: 3500,
      });
    }
  }

  onPlaylistPointerDown(event: CollectionPointerEventLike, playlist: Playlist, index: number): void {
    if (isSecondaryMouseButton(event)) {
      this.playlistSelection.ensureSelectedForContextMenu(playlist.path, index);
      this.selectPlaylist(playlist);
      return;
    }
    const keys = this.visiblePlaylists().map((p) => p.path);
    const { isDoubleClick } = this.playlistSelection.handleClick(keys, playlist.path, index, event);
    this.selectPlaylist(playlist);
    if (isDoubleClick || (this.settings.get('playOnSingleClick') && !event.ctrlKey && !event.shiftKey)) {
      void this.playPlaylist(playlist);
    }
  }

  onPlaylistPointerUp(event: CollectionPointerEventLike, playlist: Playlist, index: number): void {
    if (!isSecondaryMouseButton(event)) return;
    this.playlistSelection.ensureSelectedForContextMenu(playlist.path, index);
    this.selectPlaylist(playlist);

    const items: DpContextMenuItem[] = [
      {
        id: 'play-playlist',
        label: this.translator.get('play'),
        icon: 'las la-play',
        action: () => void this.playPlaylist(playlist),
      },
      {
        id: 'queue-playlist',
        label: this.translator.get('add-to-playback-queue'),
        icon: 'las la-plus',
        action: () => {
          void this.playlistService.getTracksForPlaylistAsync(playlist).then((rows) => {
            const models = rows.map((r) => this.data.toTrackModel(r));
            this.data.addTracksToQueueWithNotification(models);
          });
        },
      },
      { id: 'div-p1', divider: true },
      {
        id: 'show-playlist-in-folder',
        label: this.translator.get('show-in-folder'),
        icon: 'las la-folder-open',
        action: () => this.data.showInExplorer(playlist.path),
      },
      { id: 'div-p2', divider: true },
      {
        id: 'edit-playlist',
        label: this.translator.get('edit'),
        icon: 'las la-pen',
        action: () => void this.editSelectedPlaylist(playlist),
      },
      {
        id: 'delete-playlist',
        label: this.translator.get('delete'),
        icon: 'las la-trash',
        danger: true,
        action: () => void this.deleteSelectedPlaylist(playlist),
      },
    ];
    this.contextMenu.openFromRightClick(event, items);
  }

  async playPlaylist(playlist: Playlist): Promise<void> {
    const rows = await this.playlistService.getTracksForPlaylistAsync(playlist);
    const models = rows.map((r) => this.data.toTrackModel(r));
    if (models.length > 0) {
      await this.playback.enqueueAndPlayTracksAsync(models, undefined, playlist.path);
    }
  }

  // Track reordering & removal
  startDragReorder(event: CollectionPointerEventLike, index: number): void {
    if (!this.canReorderSelectedPlaylist() || isSecondaryMouseButton(event)) return;
    event.stopPropagation?.();
    this.draggingIndex = index;
    this.dragStartY = getPointerClientPoint(event).y;
    this.dragPointerId = event.pointerId;
    trySetPointerCapture(event.currentTarget ?? event.object ?? event.target, event.pointerId);
  }

  onTrackPointerMove(event: CollectionPointerEventLike, _index: number): void {
    if (this.draggingIndex === null || !this.canReorderSelectedPlaylist()) return;
    const currentY = getPointerClientPoint(event).y;
    const rowH = this.trackRowHeight();
    const deltaRows = Math.trunc((currentY - this.dragStartY) / rowH);
    if (deltaRows !== 0) {
      const targetIndex = Math.max(
        0,
        Math.min(this.rawPlaylistTracks().length - 1, this.draggingIndex + deltaRows),
      );
      if (targetIndex !== this.draggingIndex) {
        const from = this.draggingIndex;
        this.draggingIndex = targetIndex;
        this.dragStartY = currentY;
        void this.moveTrack(from, targetIndex);
      }
    }
  }

  onTrackPointerDown(event: CollectionPointerEventLike, track: TrackModel, index: number): void {
    if (isSecondaryMouseButton(event)) {
      this.trackSelection.ensureSelectedForContextMenu(index, index);
      return;
    }
    const keys = this.visibleTracks().map((_t, i) => i);
    const { isDoubleClick } = this.trackSelection.handleClick(keys, index, index, event);
    if (isDoubleClick || (this.settings.get('playOnSingleClick') && !event.ctrlKey && !event.shiftKey)) {
      this.playTrack(track);
    }
  }

  async onTrackPointerUp(event: CollectionPointerEventLike, _track: TrackModel, index: number): Promise<void> {
    if (this.draggingIndex !== null) {
      tryReleasePointerCapture(
        event.currentTarget ?? event.object ?? event.target,
        this.dragPointerId ?? event.pointerId,
      );
      this.draggingIndex = null;
      this.dragPointerId = undefined;
      return;
    }

    if (!isSecondaryMouseButton(event)) return;
    this.trackSelection.ensureSelectedForContextMenu(index, index);
    const selectedIndices = this.trackSelection.getSelectedKeys().sort((a, b) => a - b);
    const tracks = this.visibleTracks();
    const selectedTracks = selectedIndices
      .map((i) => tracks[i])
      .filter((t): t is TrackModel => t !== undefined);
    const pl = this.selectedPlaylist();

    const items = await this.data.buildTrackContextMenuAsync(selectedTracks, tracks, {
      playlistPath: pl?.path,
      onRemoveFromPlaylist:
        pl && !pl.isSmartPlaylist ? () => void this.removeSelectedTracks(selectedIndices) : undefined,
    });
    this.contextMenu.openFromRightClick(event, items);
  }

  async moveTrack(fromIndex: number, toIndex: number): Promise<void> {
    const pl = this.selectedPlaylist();
    if (!pl || pl.isSmartPlaylist) return;
    const list = [...this.rawPlaylistTracks()];
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= list.length ||
      toIndex >= list.length ||
      fromIndex === toIndex
    ) {
      return;
    }
    const [moved] = list.splice(fromIndex, 1);
    list.splice(toIndex, 0, moved);
    this.rawPlaylistTracks.set(list);
    await this.playlistService.writeM3uPlaylistAsync(
      pl.path,
      list.map((t) => t.path),
    );
  }

  async removeTrackAtIndex(index: number): Promise<void> {
    await this.removeSelectedTracks([index]);
  }

  async removeSelectedTracks(indices: readonly number[]): Promise<void> {
    const pl = this.selectedPlaylist();
    if (!pl || pl.isSmartPlaylist || indices.length === 0) return;

    const toRemove = new Set(indices);
    const remaining = this.rawPlaylistTracks().filter((_t, i) => !toRemove.has(i));
    this.rawPlaylistTracks.set(remaining);
    this.trackSelection.clear();
    await this.playlistService.writeM3uPlaylistAsync(
      pl.path,
      remaining.map((t) => t.path),
    );
  }

  playTrack(track: TrackModel): void {
    void this.playback.enqueueAndPlayTracksAsync(
      this.visibleTracks(),
      track,
      this.selectedPlaylist()?.path,
    );
  }

  shuffleVisibleTracks(): void {
    const list = this.visibleTracks();
    if (list.length === 0) return;
    if (!this.playback.isShuffled) {
      this.playback.toggleIsShuffled();
    }
    void this.playback.enqueueAndPlayTracksAsync(list, undefined, this.selectedPlaylist()?.path);
  }

  isPlayingTrack(track: TrackModel): boolean {
    const id = this.playingTrackId();
    const path = this.playingTrackPath();
    return (id !== null && id === track.id) || (path !== '' && path === track.path);
  }

  onLoveChange(track: TrackModel, love: number): void {
    this.data.updateTrackLove(track, love);
  }

  formatDuration(seconds: number): string {
    return FormatHelper.formatTrackDuration(seconds);
  }

  private async reloadAllAsync(): Promise<void> {
    const loadedFolders = await this.playlistService.getPlaylistFoldersAsync();
    this.folders.set(loadedFolders);

    const savedFolderPath =
      this.selectedFolder()?.path || this.settings.get('playlistsTabSelectedPlaylistFolder');
    const matchedFolder =
      loadedFolders.find((f) => f.path === savedFolderPath) ?? loadedFolders[0];
    if (matchedFolder) {
      this.selectFolder(matchedFolder);
    }
  }

  private selectFolder(folder: PlaylistFolder): void {
    this.selectedFolder.set(folder);
    this.settings.set('playlistsTabSelectedPlaylistFolder', folder.path);
    void this.reloadPlaylistsForFolderAsync(folder);
  }

  private async reloadPlaylistsForFolderAsync(folder: PlaylistFolder): Promise<void> {
    const loaded = await this.playlistService.getPlaylistsInFolderAsync(folder);
    this.playlists.set(loaded);

    const savedPlaylistPath =
      this.selectedPlaylist()?.path || this.settings.get('playlistsTabSelectedPlaylist');
    const matched = loaded.find((p) => p.path === savedPlaylistPath) ?? loaded[0];
    if (matched) {
      this.playlistSelection.setSelection([matched.path]);
      this.selectPlaylist(matched);
    } else {
      this.playlistSelection.clear();
      this.selectedPlaylist.set(undefined);
      this.rawPlaylistTracks.set([]);
    }
  }

  private selectPlaylist(playlist: Playlist): void {
    this.selectedPlaylist.set(playlist);
    this.settings.set('playlistsTabSelectedPlaylist', playlist.path);
    void this.loadTracksForPlaylistAsync(playlist);
  }

  private async loadTracksForPlaylistAsync(playlist: Playlist): Promise<void> {
    const rows = await this.playlistService.getTracksForPlaylistAsync(playlist);
    this.rawPlaylistTracks.set(rows.map((r) => this.data.toTrackModel(r)));
  }

  private restorePersistedState(): void {
    const savedPlOrder = this.settings.get('playlistsTabSelectedPlaylistOrder');
    if (savedPlOrder === 'byPlaylistNameAscending' || savedPlOrder === 'byPlaylistNameDescending') {
      this.playlistOrder.set(savedPlOrder);
    }
    const savedTrackOrder = this.settings.get('playlistsTabSelectedTrackOrder') as TrackOrder;
    if (PLAYLIST_TRACK_ORDERS.some((o) => o.value === savedTrackOrder)) {
      this.trackOrder.set(savedTrackOrder);
    }
  }
}
