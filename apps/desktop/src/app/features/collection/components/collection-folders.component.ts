import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Inject,
  Input,
  NO_ERRORS_SCHEMA,
  Optional,
  Output,
  ViewChild,
  computed,
  effect,
  signal,
} from '@angular/core';
import {
  DYAD_FILE_SYSTEM,
  Folder,
  FormatHelper,
  IFileSystem,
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
  DpSplitPaneComponent,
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
} from '../collection-selection.helper';

interface SubfolderItem {
  readonly path: string;
  readonly displayName: string;
  readonly isGoToParent: boolean;
}

const FOLDER_TRACK_ORDERS: ReadonlyArray<{ value: TrackOrder; labelKey: string }> = [
  { value: 'byTrackTitleAscending', labelKey: 'by-track-title-ascending' },
  { value: 'byTrackTitleDescending', labelKey: 'by-track-title-descending' },
  { value: 'byAlbum', labelKey: 'by-album' },
  { value: 'byRating', labelKey: 'by-rating' },
];

function normalizePath(p: string): string {
  return (p ?? '').replace(/[\\/]+$/, '').replace(/\\/g, '/').toLowerCase();
}

function getParentDirectory(p: string): string {
  const cleaned = (p ?? '').replace(/[\\/]+$/, '');
  const lastSlash = Math.max(cleaned.lastIndexOf('/'), cleaned.lastIndexOf('\\'));
  if (lastSlash <= 0) return cleaned;
  return cleaned.slice(0, lastSlash);
}

function getBaseName(p: string): string {
  const cleaned = (p ?? '').replace(/[\\/]+$/, '');
  const lastSlash = Math.max(cleaned.lastIndexOf('/'), cleaned.lastIndexOf('\\'));
  return lastSlash >= 0 ? cleaned.slice(lastSlash + 1) : cleaned;
}

@Component({
  selector: 'dp-collection-folders',
  standalone: true,
  imports: [
    DpSplitPaneComponent,
    DpVirtualListComponent,
    DpIconComponent,
    DpIconButtonComponent,
    DpLoveComponent,
    DpPlaybackIndicatorComponent,
  ],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dp-split-pane
      [panes]="2"
      [sizes]="paneSizes()"
      [minSizes]="[18, 35]"
      (dragEnd)="onPaneSizesChanged($event)"
    >
      <!-- Pane 1: Indexed Folder Selector & Recursive Subfolders -->
      <div dpPaneFirst class="dp-pane dp-pane-side">
        <div class="dp-pane-header">
          <div class="dp-pane-header-left">
            <span class="dp-pane-count">{{ indexedFolders().length }}</span>
            <span class="dp-pane-title">{{ foldersLabel() }}</span>
          </div>
          <div class="dp-pane-header-right">
            @if (openedFolder()) {
              <dp-icon-button
                icon="las la-folder-open"
                [size]="14"
                [buttonSize]="24"
                (pressed)="showCurrentFolderInExplorer()"
              />
            }
          </div>
        </div>

        <!-- Indexed Folder Selector -->
        <div
          class="dp-btn dp-folder-picker-bar"
          (tap)="openFolderSelector($event)"
          (pointerup)="openFolderSelector($event)"
        >
          <span class="dp-list-item-label">
            {{ openedFolderDisplayName() }}
          </span>
          <dp-icon name="las la-angle-down" [size]="12" />
        </div>

        @if (relativeBreadcrumb()) {
          <span class="dp-folder-breadcrumb">{{ relativeBreadcrumb() }}</span>
        }

        <div class="dp-pane-list-wrap">
          <dp-virtual-list
            [items]="subfolders()"
            [itemHeight]="32"
            [trackBy]="trackBySubfolder"
          >
            <ng-template let-sub let-index="index">
              <div
                class="dp-list-item"
                [class.dp-list-item-selected]="selectedSubfolderPath() === sub.path"
                (pointerdown)="onSubfolderPointerDown($event, sub)"
                (dblclick)="openSubfolder(sub)"
              >
                <dp-icon
                  [name]="sub.isGoToParent ? 'las la-arrow-left' : 'las la-folder'"
                  [size]="14"
                />
                <span class="dp-list-item-label">{{ sub.displayName }}</span>
              </div>
            </ng-template>
          </dp-virtual-list>
        </div>
      </div>

      <!-- Pane 2: Tracks in Selected Folder -->
      <div dpPaneSecond class="dp-pane">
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
            <div class="dp-btn dp-pill-btn" (tap)="cycleTrackOrder()">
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
                    <span class="dp-track-subtitle">
                      {{ track.artists.join(', ') }} · {{ track.albumTitle }}
                    </span>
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
export class CollectionFoldersComponent {
  @ViewChild('trackList') trackListRef?: DpVirtualListComponent<TrackModel>;

  private readonly activeSignal = signal<boolean>(true);
  private lastRefreshedDir: string | null = null;

  @Input()
  set active(value: boolean) {
    this.activeSignal.set(Boolean(value));
  }
  get active(): boolean {
    return this.activeSignal();
  }

  @Output() readonly totalsChange = new EventEmitter<CollectionTotals>();

  readonly trackSelection = new CollectionSelectionModel<number>();

  readonly openedFolderPath = signal<string>('');
  readonly openedSubfolderPath = signal<string>('');
  readonly selectedSubfolderPath = signal<string>('');
  readonly diskSubdirectories = signal<string[]>([]);
  readonly trackOrder = signal<TrackOrder>('byTrackTitleAscending');

  private readonly leftPanePct = computed(() =>
    Math.max(18, Math.min(55, this.settings.settings().foldersLeftPaneWidthPercent || 30)),
  );

  readonly paneSizes = computed<number[]>(() => {
    const left = this.leftPanePct();
    return [left, 100 - left];
  });

  readonly indexedFolders = computed<Folder[]>(() =>
    this.data.folders().filter((f) => f.showInCollection === 1),
  );

  readonly openedFolder = computed<Folder | undefined>(() => {
    const available = this.indexedFolders();
    if (available.length === 0) return undefined;
    const desired = normalizePath(this.openedFolderPath());
    return available.find((f) => normalizePath(f.path) === desired) ?? available[0];
  });

  readonly currentBrowsePath = computed<string>(() => {
    const root = this.openedFolder();
    if (!root) return '';
    const sub = this.openedSubfolderPath();
    if (sub && normalizePath(sub).startsWith(normalizePath(root.path))) {
      return sub;
    }
    return root.path;
  });

  readonly subfolders = activeComputed<SubfolderItem[]>(
    this.activeSignal,
    () => {
      const root = this.openedFolder();
      const current = this.currentBrowsePath();
      if (!root || !current) return [];

      const items: SubfolderItem[] = [];
      const normRoot = normalizePath(root.path);
      const normCurrent = normalizePath(current);

      if (normCurrent !== normRoot) {
        items.push({
          path: getParentDirectory(current),
          displayName: '..',
          isGoToParent: true,
        });
      }

      // Merge real filesystem subdirectories with indexed-track derived subdirectories
      const childDirMap = new Map<string, string>();
      for (const dir of this.diskSubdirectories()) {
        childDirMap.set(normalizePath(dir), dir);
      }

      const prefix = `${normCurrent}/`;
      for (const track of this.data.tracks()) {
        const dirPath = getParentDirectory(track.path);
        const normDir = normalizePath(dirPath);
        if (normDir.startsWith(prefix)) {
          const rest = normDir.slice(prefix.length);
          const firstSegment = rest.split('/')[0];
          if (firstSegment) {
            const sep = this.fs?.pathSeparator ?? (current.includes('\\') ? '\\' : '/');
            const origRest = dirPath.slice(current.replace(/[\\/]+$/, '').length + 1);
            const origSegment = origRest.split(/[\\/]/)[0] || firstSegment;
            const candidate = `${current.replace(/[\\/]+$/, '')}${sep}${origSegment}`;
            const candidateNorm = normalizePath(candidate);
            if (!childDirMap.has(candidateNorm)) {
              childDirMap.set(candidateNorm, candidate);
            }
          }
        }
      }

      const sortedChildren = Array.from(childDirMap.values()).sort((a, b) =>
        SortHelper.compareStrings(getBaseName(a), getBaseName(b)),
      );

      for (const dirPath of sortedChildren) {
        items.push({
          path: dirPath,
          displayName: getBaseName(dirPath),
          isGoToParent: false,
        });
      }

      return items;
    },
    [],
  );

  readonly tracks = activeComputed<TrackModel[]>(
    this.activeSignal,
    () => {
      const current = this.currentBrowsePath();
      if (!current) return [];
      const normCurrent = normalizePath(current);
      const query = this.searchService.debouncedSearchText().trim();

      let matching = this.data.tracks().filter((t) => {
        const trackDir = normalizePath(getParentDirectory(t.path));
        return trackDir === normCurrent;
      });

      if (query) {
        matching = matching.filter((t) => this.data.trackMatchesSearch(t, query));
      }

      return SortHelper.sortTracks(matching, this.trackOrder(), this.settings.settings().sortPrefixes);
    },
    [],
  );

  readonly useCompactTrackListView = computed(() => this.settings.settings().useCompactTrackListView);
  readonly showLove = computed(() => this.settings.settings().showLove);
  readonly trackRowHeight = computed(() => (this.useCompactTrackListView() ? 28 : 42));

  readonly foldersLabel = computed(() => this.translator.get('folders'));
  readonly tracksLabel = computed(() =>
    this.translator.get(this.tracks().length === 1 ? 'track' : 'tracks'),
  );
  readonly openedFolderDisplayName = computed(() => {
    const f = this.openedFolder();
    return f ? getBaseName(f.path) || f.path : this.translator.get('no-folders-in-collection');
  });
  readonly relativeBreadcrumb = computed(() => {
    const root = this.openedFolder();
    const current = this.currentBrowsePath();
    if (!root || !current) return '';
    if (normalizePath(root.path) === normalizePath(current)) return root.path;
    return current;
  });
  readonly trackOrderLabel = computed(() => {
    const found = FOLDER_TRACK_ORDERS.find((o) => o.value === this.trackOrder());
    return this.translator.get(found?.labelKey ?? 'by-track-title-ascending');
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

  readonly trackBySubfolder = (_index: number, item: SubfolderItem) => item.path;
  readonly trackByTrack = (_index: number, item: TrackModel) => item.id;

  constructor(
    private readonly data: CollectionDataService,
    private readonly settings: SettingsService,
    private readonly searchService: SearchService,
    private readonly playback: PlaybackService,
    private readonly translator: TranslatorService,
    private readonly contextMenu: DpContextMenuService,
    @Optional() @Inject(DYAD_FILE_SYSTEM) private readonly fs?: IFileSystem,
  ) {
    this.restorePersistedState();

    effect(() => {
      if (!this.activeSignal()) return;
      const dir = this.currentBrowsePath();
      if (dir !== this.lastRefreshedDir) {
        this.lastRefreshedDir = dir;
        void this.refreshDiskSubdirectoriesAsync(dir);
      }
    });

    effect(() => {
      if (!this.activeSignal()) return;
      this.totalsChange.emit(computeCollectionTotals(this.tracks()));
    });
  }

  onPaneSizesChanged(sizes: number[]): void {
    if (sizes.length === 2) {
      this.settings.set('foldersLeftPaneWidthPercent', Math.round(sizes[0]));
    }
  }

  openFolderSelector(event: CollectionPointerEventLike): void {
    const folders = this.indexedFolders();
    if (folders.length === 0) return;

    const pt = getPointerClientPoint(event);
    const items: DpContextMenuItem[] = folders.map((f) => ({
      id: `folder-${f.folderId}`,
      label: f.path,
      icon: 'las la-folder',
      checked: this.openedFolder()?.folderId === f.folderId,
      action: () => this.selectRootFolder(f),
    }));
    this.contextMenu.open({ x: pt.x || 40, y: pt.y || 90, items, menuWidth: 300 });
  }

  selectRootFolder(folder: Folder): void {
    this.openedFolderPath.set(folder.path);
    this.openedSubfolderPath.set(folder.path);
    this.selectedSubfolderPath.set('');
    this.settings.set('foldersTabOpenedFolder', folder.path);
    this.settings.set('foldersTabOpenedSubfolder', folder.path);
  }

  onSubfolderPointerDown(event: CollectionPointerEventLike, sub: SubfolderItem): void {
    if (isSecondaryMouseButton(event)) return;
    this.selectedSubfolderPath.set(sub.path);
    if (sub.isGoToParent || event.detail === 2) {
      this.openSubfolder(sub);
    }
  }

  openSubfolder(sub: SubfolderItem): void {
    this.openedSubfolderPath.set(sub.path);
    this.selectedSubfolderPath.set('');
    this.settings.set('foldersTabOpenedSubfolder', sub.path);
  }

  showCurrentFolderInExplorer(): void {
    const dir = this.currentBrowsePath();
    if (dir) {
      this.data.showInExplorer(dir);
    }
  }

  cycleTrackOrder(): void {
    const idx = FOLDER_TRACK_ORDERS.findIndex((o) => o.value === this.trackOrder());
    const next = FOLDER_TRACK_ORDERS[(idx + 1) % FOLDER_TRACK_ORDERS.length].value;
    this.trackOrder.set(next);
    this.settings.set('foldersTabSelectedTrackOrder', next);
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

  formatDuration(seconds: number): string {
    return FormatHelper.formatTrackDuration(seconds);
  }

  formatTrackNum(num: number): string {
    return num > 0 ? String(num) : '';
  }

  private async refreshDiskSubdirectoriesAsync(dirPath: string): Promise<void> {
    if (!dirPath || !this.fs) {
      this.diskSubdirectories.set([]);
      return;
    }
    try {
      if (this.fs.exists(dirPath)) {
        const dirs = await this.fs.getDirectoriesInDirectoryAsync(dirPath, true);
        this.diskSubdirectories.set(dirs);
      } else {
        this.diskSubdirectories.set([]);
      }
    } catch {
      this.diskSubdirectories.set([]);
    }
  }

  private restorePersistedState(): void {
    this.openedFolderPath.set(this.settings.get('foldersTabOpenedFolder'));
    this.openedSubfolderPath.set(this.settings.get('foldersTabOpenedSubfolder'));
    const savedOrder = this.settings.get('foldersTabSelectedTrackOrder') as TrackOrder;
    if (FOLDER_TRACK_ORDERS.some((o) => o.value === savedOrder)) {
      this.trackOrder.set(savedOrder);
    }
  }
}
