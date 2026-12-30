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
  FormatHelper,
  PlaybackService,
  SearchService,
  SettingsService,
  SortHelper,
  TrackColumnKey,
  TrackModel,
  TranslatorService,
} from '@dyad/core';
import {
  DpContextMenuService,
  DpIconButtonComponent,
  DpIconComponent,
  DpLoveComponent,
  DpPlaybackIndicatorComponent,
  DpVirtualListComponent,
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
} from '../collection-selection.helper';

export type TracksTableSortColumn = 'title' | TrackColumnKey;

const CANONICAL_COLUMNS: readonly TrackColumnKey[] = [
  'love',
  'artists',
  'album',
  'genres',
  'duration',
  'number',
  'year',
  'playCount',
  'skipCount',
  'dateLastPlayed',
  'dateAdded',
];

const COLUMN_LABEL_KEYS: Readonly<Record<TrackColumnKey, string>> = {
  love: 'love',
  artists: 'artists',
  album: 'album',
  genres: 'genres',
  duration: 'duration',
  number: 'number',
  year: 'year',
  playCount: 'plays',
  skipCount: 'skips',
  dateLastPlayed: 'last-played',
  dateAdded: 'date-added',
};

@Component({
  selector: 'dp-collection-tracks',
  standalone: true,
  imports: [
    DpVirtualListComponent,
    DpIconComponent,
    DpIconButtonComponent,
    DpLoveComponent,
    DpPlaybackIndicatorComponent,
  ],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="dp-pane">
      <!-- Top Header -->
      <div class="dp-pane-header">
        <div class="dp-pane-header-left">
          <span class="dp-pane-count">{{ orderedTracks().length }}</span>
          <span class="dp-pane-title">{{ tracksLabel() }}</span>
          <dp-icon-button
            icon="las la-random"
            [size]="14"
            [buttonSize]="24"
            (pressed)="shuffleAll()"
          />
        </div>
        <div class="dp-pane-header-right">
          <dp-icon-button
            icon="las la-crosshairs"
            [size]="14"
            [buttonSize]="26"
            (pressed)="scrollToPlayingTrack()"
          />
          <dp-icon-button
            icon="las la-columns"
            [size]="14"
            [buttonSize]="26"
            (pressed)="openEditColumns()"
          />
        </div>
      </div>

      <!-- Column Headers -->
      <div class="dp-tracks-table-header">
        <div class="dp-track-indicator-slot"></div>
        <div
          class="dp-tracks-col-header dp-tracks-col-title"
          (tap)="sortBy('title')"
        >
          <span
            class="dp-tracks-col-header-text"
            [class.dp-tracks-col-header-active]="sortColumn() === 'title'"
          >{{ titleLabel() }}</span>
          @if (sortColumn() === 'title') {
            <dp-icon [name]="sortDirectionIcon()" [size]="11" [color]="'var(--theme-accent-color)'" />
          }
        </div>

        @for (col of visibleColumns(); track col) {
          <div
            class="dp-tracks-col-header"
            [class]="columnHeaderClass(col)"
            (tap)="sortBy(col)"
          >
            @if (col === 'duration') {
              <dp-icon
                name="las la-clock"
                [size]="13"
                [color]="sortColumn() === col ? 'var(--theme-accent-color)' : ''"
              />
            } @else if (col === 'number') {
              <span
                class="dp-tracks-col-header-text"
                [class.dp-tracks-col-header-active]="sortColumn() === col"
              >#</span>
            } @else if (col === 'love') {
              <dp-icon
                name="far fa-heart"
                [size]="12"
                [color]="sortColumn() === col ? 'var(--theme-accent-color)' : ''"
              />
            } @else {
              <span
                class="dp-tracks-col-header-text"
                [class.dp-tracks-col-header-active]="sortColumn() === col"
              >{{ columnLabel(col) }}</span>
            }
            @if (sortColumn() === col) {
              <dp-icon [name]="sortDirectionIcon()" [size]="11" [color]="'var(--theme-accent-color)'" />
            }
          </div>
        }
      </div>

      <!-- Virtualized Track Rows -->
      <div class="dp-pane-list-wrap">
        <dp-virtual-list
          #trackList
          [items]="orderedTracks()"
          [itemHeight]="rowHeight()"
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
                }
              </div>

              <div class="dp-tracks-col-title">
                <span
                  class="dp-track-title"
                  [class.dp-track-title-playing]="isPlayingTrack(track)"
                >{{ track.title }}</span>
              </div>

              @for (col of visibleColumns(); track col) {
                <div [class]="columnWidthClass(col)">
                  @if (col === 'love') {
                    <dp-love
                      [love]="track.love"
                      [size]="12"
                      (loveChange)="onLoveChange(track, $event)"
                    />
                  } @else {
                    <span
                      class="dp-tracks-cell-text"
                      [class.dp-track-title-playing]="isPlayingTrack(track)"
                      [class.dp-tracks-cell-muted]="isMutedColumn(col) && !isPlayingTrack(track)"
                      [class.dp-tracks-cell-num]="isNumericColumn(col)"
                    >{{ formatCellValue(track, col) }}</span>
                  }
                </div>
              }
            </div>
          </ng-template>
        </dp-virtual-list>
      </div>
    </div>
  `,
})
export class CollectionTracksComponent {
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

  readonly trackSelection = new CollectionSelectionModel<number>();
  readonly sortColumn = signal<TracksTableSortColumn>('title');
  readonly sortAscending = signal<boolean>(true);

  readonly rowHeight = computed<number>(() =>
    this.settings.settings().useCompactTrackListView ? 28 : 38,
  );

  private readonly visibleColumnsRaw = computed<string>(
    () => this.settings.settings().tracksPageVisibleColumns ?? '',
  );
  private readonly columnsOrderRaw = computed<string>(
    () => this.settings.settings().tracksPageColumnsOrder ?? '',
  );
  private readonly showLoveSetting = computed<boolean>(
    () => this.settings.settings().showLove,
  );

  readonly visibleColumns = computed<TrackColumnKey[]>(() => {
    const rawVisible = this.visibleColumnsRaw()
      .split(';')
      .map((c) => c.trim())
      .filter(Boolean);
    const visibleSet = new Set<string>(rawVisible);

    // Ensure love honors global showLove flag
    if (this.showLoveSetting() && !rawVisible.includes('love') && rawVisible.length > 0) {
      visibleSet.add('love');
    } else if (!this.showLoveSetting()) {
      visibleSet.delete('love');
    }

    const rawOrder = this.columnsOrderRaw()
      .split(';')
      .map((c) => c.trim())
      .filter((c): c is TrackColumnKey => CANONICAL_COLUMNS.includes(c as TrackColumnKey));

    const ordered: TrackColumnKey[] = [];
    const seen = new Set<TrackColumnKey>();
    for (const col of rawOrder) {
      if (visibleSet.has(col) && !seen.has(col)) {
        ordered.push(col);
        seen.add(col);
      }
    }
    for (const col of CANONICAL_COLUMNS) {
      if (visibleSet.has(col) && !seen.has(col)) {
        ordered.push(col);
        seen.add(col);
      }
    }
    return ordered;
  });

  private readonly sortPrefixes = computed<string>(() => this.settings.settings().sortPrefixes);

  readonly orderedTracks = activeComputed<TrackModel[]>(
    this.activeSignal,
    () => {
      const base = this.data.getTracks({
        searchText: this.searchService.debouncedSearchText(),
        order: 'none',
      });
      const col = this.sortColumn();
      const asc = this.sortAscending();
      const prefixes = this.sortPrefixes();
      const dir = asc ? 1 : -1;

      // Schwartzian transform: compute normalized string sort keys once per track (O(N) instead of O(N log N))
      if (
        col === 'title' ||
        col === 'artists' ||
        col === 'album' ||
        col === 'genres'
      ) {
        const keyed = base.map((track) => {
          let primary = '';
          if (col === 'title') {
            primary = SortHelper.normalizeForSort(track.title, prefixes);
          } else if (col === 'artists') {
            primary = SortHelper.normalizeForSort(track.artists.join(', '), prefixes);
          } else if (col === 'album') {
            primary = SortHelper.normalizeForSort(track.albumTitle, prefixes);
          } else {
            primary = SortHelper.normalizeForSort(track.genres.join(', '), prefixes);
          }
          return { track, primary };
        });
        keyed.sort((a, b) => {
          const cmp = a.primary < b.primary ? -1 : a.primary > b.primary ? 1 : 0;
          if (cmp !== 0) return cmp * dir;
          if (col === 'album') {
            const discTrack =
              a.track.discNumber - b.track.discNumber ||
              a.track.trackNumber - b.track.trackNumber;
            if (discTrack !== 0) return discTrack * dir;
          }
          return (a.track.id - b.track.id) * dir;
        });
        return keyed.map((k) => k.track);
      }

      return [...base].sort((a, b) => {
        const cmp = this.compareTracksByColumn(a, b, col, prefixes);
        return cmp * dir;
      });
    },
    [],
  );

  readonly tracksLabel = computed(() =>
    this.translator.get(this.orderedTracks().length === 1 ? 'track' : 'tracks'),
  );
  readonly titleLabel = computed(() => this.translator.get('title'));
  readonly sortDirectionIcon = computed(() =>
    this.sortAscending() ? 'las la-angle-up' : 'las la-angle-down',
  );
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
    effect(() => {
      if (!this.activeSignal()) return;
      this.totalsChange.emit(computeCollectionTotals(this.orderedTracks()));
    });
  }

  sortBy(column: TracksTableSortColumn): void {
    if (this.sortColumn() === column) {
      this.sortAscending.update((v) => !v);
    } else {
      this.sortColumn.set(column);
      this.sortAscending.set(true);
    }
  }

  columnLabel(col: TrackColumnKey): string {
    return this.translator.get(COLUMN_LABEL_KEYS[col] ?? col);
  }

  columnWidthClass(col: TrackColumnKey): string {
    switch (col) {
      case 'love':
        return 'dp-tracks-col-love';
      case 'number':
      case 'year':
      case 'playCount':
      case 'skipCount':
        return 'dp-tracks-col-fixed-sm';
      case 'duration':
        return 'dp-tracks-col-fixed-md';
      case 'dateLastPlayed':
      case 'dateAdded':
        return 'dp-tracks-col-date';
      default:
        return 'dp-tracks-col-flex';
    }
  }

  columnHeaderClass(col: TrackColumnKey): string {
    const base = this.columnWidthClass(col);
    return this.isNumericColumn(col) ? `${base} dp-tracks-col-header-right` : base;
  }

  isNumericColumn(col: TrackColumnKey): boolean {
    return (
      col === 'duration' ||
      col === 'number' ||
      col === 'year' ||
      col === 'playCount' ||
      col === 'skipCount' ||
      col === 'dateLastPlayed' ||
      col === 'dateAdded'
    );
  }

  isMutedColumn(col: TrackColumnKey): boolean {
    return this.isNumericColumn(col);
  }

  formatCellValue(track: TrackModel, col: TrackColumnKey): string {
    switch (col) {
      case 'artists':
        return track.artists.join(', ');
      case 'album':
        return track.albumTitle;
      case 'genres':
        return track.genres.join(', ');
      case 'duration':
        return FormatHelper.formatTrackDuration(track.durationInSeconds);
      case 'number':
        return track.trackNumber > 0 ? String(track.trackNumber) : '';
      case 'year':
        return track.year > 0 ? String(track.year) : '';
      case 'playCount':
        return String(track.playCount);
      case 'skipCount':
        return String(track.skipCount);
      case 'dateLastPlayed':
        return this.formatTicksDate(track.dateLastPlayed);
      case 'dateAdded':
        return this.formatTicksDate(track.dateAdded);
      default:
        return '';
    }
  }

  openEditColumns(): void {
    void this.actions.requestEditColumnsAsync();
  }

  shuffleAll(): void {
    const tracks = this.orderedTracks();
    if (tracks.length === 0) return;
    if (!this.playback.isShuffled) {
      this.playback.toggleIsShuffled();
    }
    void this.playback.enqueueAndPlayTracksAsync(tracks);
  }

  scrollToPlayingTrack(): void {
    const current = this.playback.state().currentTrack;
    if (!current) return;
    const idx = this.orderedTracks().findIndex((t) => t.id === current.id || t.path === current.path);
    if (idx >= 0) {
      this.trackListRef?.scrollToIndex(idx, 'center');
    }
  }

  onTrackPointerDown(event: CollectionPointerEventLike, track: TrackModel, index: number): void {
    if (isSecondaryMouseButton(event)) {
      this.trackSelection.ensureSelectedForContextMenu(track.id, index);
      return;
    }
    const keys = this.orderedTracks().map((t) => t.id);
    const { isDoubleClick } = this.trackSelection.handleClick(keys, track.id, index, event);
    if (isDoubleClick || (this.settings.get('playOnSingleClick') && !event.ctrlKey && !event.shiftKey)) {
      this.playTrack(track);
    }
  }

  async onTrackPointerUp(event: CollectionPointerEventLike, track: TrackModel, index: number): Promise<void> {
    if (!isSecondaryMouseButton(event)) return;
    this.trackSelection.ensureSelectedForContextMenu(track.id, index);
    const selectedSet = this.trackSelection.selectedKeys();
    const selectedTracks = this.orderedTracks().filter((t) => selectedSet.has(t.id));
    const items = await this.data.buildTrackContextMenuAsync(selectedTracks, this.orderedTracks());
    this.contextMenu.openFromRightClick(event, items);
  }

  playTrack(track: TrackModel): void {
    void this.playback.enqueueAndPlayTracksAsync(this.orderedTracks(), track);
  }

  isPlayingTrack(track: TrackModel): boolean {
    const id = this.playingTrackId();
    const path = this.playingTrackPath();
    return (id !== null && id === track.id) || (path !== '' && path === track.path);
  }

  onLoveChange(track: TrackModel, love: number): void {
    this.data.updateTrackLove(track, love);
  }

  private formatTicksDate(ticks: number): string {
    if (!ticks || ticks <= 0) return '';
    const date = FormatHelper.ticksToDate(ticks);
    if (Number.isNaN(date.getTime()) || date.getFullYear() < 1971) return '';
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  private compareTracksByColumn(
    a: TrackModel,
    b: TrackModel,
    col: TracksTableSortColumn,
    prefixes: string,
  ): number {
    switch (col) {
      case 'title':
        return SortHelper.compareStrings(a.title, b.title, prefixes);
      case 'love':
        return a.love - b.love || SortHelper.compareStrings(a.title, b.title, prefixes);
      case 'artists':
        return SortHelper.compareStrings(a.artists.join(', '), b.artists.join(', '), prefixes);
      case 'album':
        return (
          SortHelper.compareStrings(a.albumTitle, b.albumTitle, prefixes) ||
          a.discNumber - b.discNumber ||
          a.trackNumber - b.trackNumber
        );
      case 'genres':
        return SortHelper.compareStrings(a.genres.join(', '), b.genres.join(', '), prefixes);
      case 'duration':
        return a.durationInMilliseconds - b.durationInMilliseconds;
      case 'number':
        return a.trackNumber - b.trackNumber;
      case 'year':
        return a.year - b.year;
      case 'playCount':
        return a.playCount - b.playCount;
      case 'skipCount':
        return a.skipCount - b.skipCount;
      case 'dateLastPlayed':
        return a.dateLastPlayed - b.dateLastPlayed;
      case 'dateAdded':
        return a.dateAdded - b.dateAdded;
      default:
        return SortHelper.compareStrings(a.title, b.title, prefixes);
    }
  }
}
