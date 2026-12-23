import { Inject, Injectable, OnDestroy, Optional, computed, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import {
  Album,
  AlbumArtworkRepository,
  AlbumOrder,
  Artist,
  ArtistArtworkRepository,
  ArtistOrder,
  ArtistSplitter,
  ArtistType,
  CollectionIndexer,
  DYAD_FILE_SYSTEM,
  DYAD_METADATA_SERVICE,
  DYAD_SYSTEM_INTEGRATION,
  DataDelimiter,
  Folder,
  FolderRepository,
  FolderTrackRepository,
  FormatHelper,
  Genre,
  GenreOrder,
  IFileSystem,
  IMetadataService,
  ISystemIntegration,
  NotificationService,
  PlaybackService,
  Playlist,
  PlaylistFolder,
  PlaylistService,
  RemovedTrackRepository,
  ScrobblingService,
  SearchHelper,
  SettingsService,
  SortHelper,
  Track,
  TrackModel,
  TrackOrder,
  TrackRepository,
  TranslatorService,
} from '@dyad/core';
import { DpContextMenuItem, DpModalService } from '@dyad/ui';
import { CollectionActionsService } from './collection-actions.service';

export interface GroupedPlaylists {
  readonly folder: PlaylistFolder;
  readonly playlists: readonly Playlist[];
}

const SETTINGS_KEYS_AFFECTING_COLLECTION = new Set<string>([
  'albumsDefinedByTitleAndArtist',
  'albumsDefinedByTitle',
  'albumsDefinedByFolders',
  'artistSplitSeparators',
  'artistSplitExceptions',
  'sortPrefixes',
  'pinnedArtists',
  'showAllFoldersInCollection',
  'language',
]);

/**
 * Reactive data service powering all 6 Collection tabs (Artists, Genres, Albums,
 * Tracks, Playlists, Folders). Reacts automatically to CollectionIndexer, SettingsService,
 * SearchService, PlaybackService, and CollectionActionsService updates.
 */
@Injectable({ providedIn: 'root' })
export class CollectionDataService implements OnDestroy {
  private readonly subs = new Subscription();
  private readonly revisionSignal = signal<number>(0);
  private readonly albumArtworkPathCache = new Map<string, string>();
  private readonly artistArtworkPathCache = new Map<string, string>();
  private artistArtMapCache: Map<string, string> | null = null;
  private readonly artistsMemo = new Map<string, Artist[]>();
  private readonly genresMemo = new Map<string, Genre[]>();
  private readonly albumsMemo = new Map<string, Album[]>();
  private readonly tracksMemo = new Map<string, TrackModel[]>();
  private static readonly MAX_MEMO_ENTRIES = 32;

  readonly revision = this.revisionSignal.asReadonly();

  readonly folders = computed<Folder[]>(() => {
    this.revisionSignal();
    return this.folderRepository.getFolders();
  });

  readonly tracks = computed<TrackModel[]>(() => {
    this.revisionSignal();
    const rawTracks = this.trackRepository.getVisibleTracks();
    const albumArtMap = this.buildAlbumArtworkMap();
    const context = this.buildTrackMappingContext();
    return rawTracks.map((t) => this.toTrackModel(t, albumArtMap, context));
  });

  readonly hasMusic = computed<boolean>(() => {
    return this.folders().length > 0 || this.tracks().length > 0;
  });

  constructor(
    private readonly folderRepository: FolderRepository,
    private readonly trackRepository: TrackRepository,
    private readonly folderTrackRepository: FolderTrackRepository,
    private readonly removedTrackRepository: RemovedTrackRepository,
    private readonly albumArtworkRepository: AlbumArtworkRepository,
    private readonly artistArtworkRepository: ArtistArtworkRepository,
    private readonly settings: SettingsService,
    private readonly translator: TranslatorService,
    private readonly collectionIndexer: CollectionIndexer,
    private readonly playbackService: PlaybackService,
    private readonly playlistService: PlaylistService,
    private readonly notifications: NotificationService,
    private readonly modalService: DpModalService,
    private readonly actions: CollectionActionsService,
    @Optional() @Inject(DYAD_FILE_SYSTEM) private readonly fs?: IFileSystem,
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
    @Optional() @Inject(DYAD_METADATA_SERVICE) private readonly metadataService?: IMetadataService,
    @Optional() private readonly scrobbling?: ScrobblingService,
  ) {
    this.subs.add(
      this.collectionIndexer.indexingFinished$.subscribe(() => {
        this.refresh();
      }),
    );
    this.subs.add(
      this.actions.collectionUpdated$.subscribe(() => {
        this.refresh();
      }),
    );
    this.subs.add(
      this.settings.changed$.subscribe((ev) => {
        if (SETTINGS_KEYS_AFFECTING_COLLECTION.has(ev.key)) {
          this.refresh();
        }
      }),
    );
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  refresh(): void {
    this.albumArtworkPathCache.clear();
    this.artistArtworkPathCache.clear();
    this.artistArtMapCache = null;
    this.artistsMemo.clear();
    this.genresMemo.clear();
    this.albumsMemo.clear();
    this.tracksMemo.clear();
    this.revisionSignal.update((r) => r + 1);
  }

  private setBoundedMemo<T>(cache: Map<string, T>, key: string, value: T): T {
    if (cache.size >= CollectionDataService.MAX_MEMO_ENTRIES) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) {
        cache.delete(oldest);
      }
    }
    cache.set(key, value);
    return value;
  }

  private getArtistArtworkMap(): Map<string, string> {
    if (!this.artistArtMapCache) {
      const map = new Map<string, string>();
      for (const art of this.artistArtworkRepository.getAll()) {
        map.set(art.artist.toLowerCase(), art.artworkId);
      }
      this.artistArtMapCache = map;
    }
    return this.artistArtMapCache;
  }

  getActiveAlbumKey(track: Pick<TrackModel, 'albumKey' | 'albumKey2' | 'albumKey3'>): string {
    const idx = this.settings.albumKeyIndex;
    if (idx === '3') return track.albumKey3;
    if (idx === '2') return track.albumKey2;
    return track.albumKey;
  }

  resolveAlbumArtworkPath(artworkId: string | undefined): string {
    if (!artworkId || !this.fs || !this.system) return '';
    const cached = this.albumArtworkPathCache.get(artworkId);
    if (cached !== undefined) return cached;
    const candidate = this.fs.combinePath([
      this.system.getApplicationDataDirectory(),
      'Cache',
      'CoverArt',
      `${artworkId}.jpg`,
    ]);
    const resolved = this.fs.exists(candidate) ? candidate : '';
    this.albumArtworkPathCache.set(artworkId, resolved);
    return resolved;
  }

  resolveArtistArtworkPath(artworkId: string | undefined): string {
    if (!artworkId || !this.fs || !this.system) return '';
    const cached = this.artistArtworkPathCache.get(artworkId);
    if (cached !== undefined) return cached;
    const candidate = this.fs.combinePath([
      this.system.getApplicationDataDirectory(),
      'Cache',
      'ArtistArt',
      `${artworkId}.jpg`,
    ]);
    const resolved = this.fs.exists(candidate) ? candidate : '';
    this.artistArtworkPathCache.set(artworkId, resolved);
    return resolved;
  }

  private buildTrackMappingContext(): {
    seps: string;
    exceptions: string;
    unknownArtist: string;
    unknownAlbum: string;
    unknownTitle: string;
    albumKeyIndex: string;
  } {
    return {
      seps: this.settings.get('artistSplitSeparators'),
      exceptions: this.settings.get('artistSplitExceptions'),
      unknownArtist: this.translator.get('unknown-artist'),
      unknownAlbum: this.translator.get('unknown-album'),
      unknownTitle: this.translator.get('unknown-title'),
      albumKeyIndex: this.settings.albumKeyIndex,
    };
  }

  toTrackModel(
    track: Track,
    albumArtMap?: Map<string, string>,
    context?: ReturnType<CollectionDataService['buildTrackMappingContext']>,
  ): TrackModel {
    const rawArtists = DataDelimiter.fromDelimitedString(track.artists);
    const rawAlbumArtists = DataDelimiter.fromDelimitedString(track.albumArtists);
    const rawGenres = DataDelimiter.fromDelimitedString(track.genres);
    const rawComposers = DataDelimiter.fromDelimitedString(track.composers);

    const ctx = context ?? this.buildTrackMappingContext();
    const splitArtists = ArtistSplitter.splitArtists(rawArtists, ctx.seps, ctx.exceptions);
    const splitAlbumArtists = ArtistSplitter.splitArtists(rawAlbumArtists, ctx.seps, ctx.exceptions);

    const title = track.trackTitle.trim() || track.fileName || ctx.unknownTitle;
    const albumTitle = track.albumTitle.trim() || ctx.unknownAlbum;
    const activeAlbumKey =
      ctx.albumKeyIndex === '3'
        ? track.albumKey3
        : ctx.albumKeyIndex === '2'
          ? track.albumKey2
          : track.albumKey;
    const artworkId = albumArtMap
      ? albumArtMap.get(activeAlbumKey)
      : this.albumArtworkRepository.getByAlbumKey(activeAlbumKey)?.artworkId;

    return {
      id: track.trackId,
      path: track.path,
      fileName: track.fileName,
      title,
      rawTitle: track.trackTitle,
      artists: splitArtists.length > 0 ? splitArtists : [ctx.unknownArtist],
      rawFirstArtist: splitArtists[0] ?? rawArtists[0] ?? '',
      albumTitle,
      rawAlbumTitle: track.albumTitle,
      albumArtists: splitAlbumArtists.length > 0 ? splitAlbumArtists : splitArtists.length > 0 ? splitArtists : [ctx.unknownArtist],
      albumKey: track.albumKey,
      albumKey2: track.albumKey2,
      albumKey3: track.albumKey3,
      genres: rawGenres,
      composers: rawComposers,
      conductor: track.conductor,
      durationInMilliseconds: track.duration,
      durationInSeconds: Math.round(track.duration / 1000),
      fileSizeInBytes: track.fileSize,
      bitRate: track.bitRate,
      sampleRate: track.sampleRate,
      trackNumber: track.trackNumber,
      trackCount: track.trackCount,
      discNumber: track.discNumber,
      discCount: track.discCount,
      year: track.year,
      beatsPerMinute: track.beatsPerMinute,
      rating: track.newRating,
      love: track.love,
      playCount: track.playCount,
      skipCount: track.skipCount,
      dateAdded: track.dateAdded,
      dateFileCreated: track.dateFileCreated,
      dateLastPlayed: track.dateLastPlayed,
      replayGainTrackGain: track.replayGainTrackGain,
      replayGainTrackPeak: track.replayGainTrackPeak,
      replayGainAlbumGain: track.replayGainAlbumGain,
      replayGainAlbumPeak: track.replayGainAlbumPeak,
      hasLyrics: track.hasLyrics === 1,
      artworkId,
    };
  }

  getArtists(type: ArtistType, order: ArtistOrder, searchText: string): Artist[] {
    const rev = this.revisionSignal();
    const memoKey = `${rev}|${type}|${order}|${searchText}`;
    const cached = this.artistsMemo.get(memoKey);
    if (cached) return cached;

    const allTracks = this.tracks();
    const pinnedSet = new Set(
      ArtistSplitter.parsePinnedArtists(this.settings.get('pinnedArtists')).map((p) => p.toLowerCase()),
    );
    const artByArtist = this.getArtistArtworkMap();

    const counts = new Map<string, { displayName: string; count: number }>();
    const addArtist = (name: string) => {
      const cleaned = name.trim();
      if (!cleaned) return;
      const key = cleaned.toLowerCase();
      const existing = counts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(key, { displayName: cleaned, count: 1 });
      }
    };

    for (const track of allTracks) {
      const seenInTrack = new Set<string>();
      const candidates: string[] = [];
      if (type === ArtistType.TrackArtists) {
        candidates.push(...track.artists);
      } else if (type === ArtistType.AlbumArtists) {
        candidates.push(...track.albumArtists);
      } else {
        candidates.push(...track.artists, ...track.albumArtists);
      }
      for (const artist of candidates) {
        const key = artist.trim().toLowerCase();
        if (key && !seenInTrack.has(key)) {
          seenInTrack.add(key);
          addArtist(artist);
        }
      }
    }

    const artists: Artist[] = [];
    for (const [lower, entry] of counts.entries()) {
      if (searchText && !SearchHelper.matches(entry.displayName, searchText)) {
        continue;
      }
      artists.push({
        name: entry.displayName,
        displayName: entry.displayName,
        artworkId: artByArtist.get(lower),
        isPinned: pinnedSet.has(lower),
        trackCount: entry.count,
      });
    }

    const descending = order === 'byArtistDescending';
    return this.setBoundedMemo(
      this.artistsMemo,
      memoKey,
      SortHelper.sortArtists(artists, this.settings.get('sortPrefixes'), descending),
    );
  }

  getGenres(order: GenreOrder, searchText: string): Genre[] {
    const rev = this.revisionSignal();
    const memoKey = `${rev}|${order}|${searchText}`;
    const cached = this.genresMemo.get(memoKey);
    if (cached) return cached;

    const allTracks = this.tracks();
    const unknownGenre = this.translator.get('unknown-genre');
    const counts = new Map<string, { displayName: string; count: number }>();

    for (const track of allTracks) {
      const list = track.genres.length > 0 ? track.genres : [unknownGenre];
      const seen = new Set<string>();
      for (const g of list) {
        const cleaned = g.trim() || unknownGenre;
        const lower = cleaned.toLowerCase();
        if (seen.has(lower)) continue;
        seen.add(lower);
        const existing = counts.get(lower);
        if (existing) {
          existing.count += 1;
        } else {
          counts.set(lower, { displayName: cleaned, count: 1 });
        }
      }
    }

    const genres: Genre[] = [];
    for (const entry of counts.values()) {
      if (searchText && !SearchHelper.matches(entry.displayName, searchText)) {
        continue;
      }
      genres.push({
        name: entry.displayName,
        displayName: entry.displayName,
        trackCount: entry.count,
      });
    }

    return this.setBoundedMemo(
      this.genresMemo,
      memoKey,
      SortHelper.sortGenres(
        genres,
        this.settings.get('sortPrefixes'),
        order === 'byGenreDescending',
      ),
    );
  }

  getAlbums(options: {
    selectedArtists?: readonly string[];
    artistType?: ArtistType;
    selectedGenres?: readonly string[];
    order: AlbumOrder;
    searchText?: string;
  }): Album[] {
    const rev = this.revisionSignal();
    const memoKey =
      options.order === 'random'
        ? ''
        : `${rev}|${options.order}|${options.artistType ?? ''}|${options.searchText ?? ''}|${(options.selectedArtists ?? []).join('\u0001')}|${(options.selectedGenres ?? []).join('\u0001')}`;
    if (memoKey) {
      const cached = this.albumsMemo.get(memoKey);
      if (cached) return cached;
    }

    const filteredTracks = this.filterTracksByScope(this.tracks(), {
      selectedArtists: options.selectedArtists,
      artistType: options.artistType,
      selectedGenres: options.selectedGenres,
    });

    const albumMap = new Map<string, Album>();
    for (const track of filteredTracks) {
      const key = this.getActiveAlbumKey(track) || `__unknown__:${track.albumTitle.toLowerCase()}`;
      const existing = albumMap.get(key);
      if (!existing) {
        albumMap.set(key, {
          albumKey: key,
          albumTitle: track.albumTitle,
          albumArtists: [...track.albumArtists],
          artists: [...track.artists],
          year: track.year,
          artworkId: track.artworkId ?? '',
          dateAdded: track.dateAdded,
          dateFileCreated: track.dateFileCreated,
          dateLastPlayed: track.dateLastPlayed,
          playCount: track.playCount,
          trackCount: 1,
        });
      } else {
        existing.trackCount += 1;
        existing.playCount += track.playCount;
        if (track.year > existing.year) existing.year = track.year;
        if (track.dateAdded > existing.dateAdded) existing.dateAdded = track.dateAdded;
        if (track.dateFileCreated > existing.dateFileCreated) existing.dateFileCreated = track.dateFileCreated;
        if (track.dateLastPlayed > existing.dateLastPlayed) existing.dateLastPlayed = track.dateLastPlayed;
        if (!existing.artworkId && track.artworkId) existing.artworkId = track.artworkId;
      }
    }

    const query = (options.searchText ?? '').trim();
    const list: Album[] = [];
    for (const album of albumMap.values()) {
      if (query) {
        const haystack = `${album.albumTitle} ${album.albumArtists.join(' ')} ${album.artists.join(' ')} ${album.year || ''}`;
        if (!SearchHelper.matches(haystack, query)) {
          continue;
        }
      }
      list.push(album);
    }

    const sorted = SortHelper.sortAlbums(list, options.order, this.settings.get('sortPrefixes'));
    return memoKey ? this.setBoundedMemo(this.albumsMemo, memoKey, sorted) : sorted;
  }

  getTracks(options: {
    selectedArtists?: readonly string[];
    artistType?: ArtistType;
    selectedGenres?: readonly string[];
    selectedAlbumKeys?: readonly string[];
    order?: TrackOrder;
    searchText?: string;
  }): TrackModel[] {
    const rev = this.revisionSignal();
    const memoKey = `${rev}|${options.order ?? 'none'}|${options.artistType ?? ''}|${options.searchText ?? ''}|${(options.selectedArtists ?? []).join('\u0001')}|${(options.selectedGenres ?? []).join('\u0001')}|${(options.selectedAlbumKeys ?? []).join('\u0001')}`;
    const cached = this.tracksMemo.get(memoKey);
    if (cached) return cached;

    let list = this.filterTracksByScope(this.tracks(), {
      selectedArtists: options.selectedArtists,
      artistType: options.artistType,
      selectedGenres: options.selectedGenres,
      selectedAlbumKeys: options.selectedAlbumKeys,
    });

    const query = (options.searchText ?? '').trim();
    if (query) {
      list = list.filter((t) => this.trackMatchesSearch(t, query));
    }

    const result =
      options.order && options.order !== 'none'
        ? SortHelper.sortTracks(list, options.order, this.settings.get('sortPrefixes'))
        : list;
    return this.setBoundedMemo(this.tracksMemo, memoKey, result);
  }

  trackMatchesSearch(track: TrackModel, query: string): boolean {
    if (!query.trim()) return true;
    const haystack = [
      track.title,
      track.artists.join(' '),
      track.albumTitle,
      track.albumArtists.join(' '),
      track.genres.join(' '),
      track.year > 0 ? String(track.year) : '',
      track.fileName,
    ].join(' ');
    return SearchHelper.matches(haystack, query);
  }

  togglePinArtist(artistName: string): boolean {
    const cleaned = artistName.trim();
    if (!cleaned) return false;
    const current = ArtistSplitter.parsePinnedArtists(this.settings.get('pinnedArtists'));
    const lower = cleaned.toLowerCase();
    const exists = current.some((p) => p.toLowerCase() === lower);
    const next = exists
      ? current.filter((p) => p.toLowerCase() !== lower)
      : [...current, cleaned];
    this.settings.set('pinnedArtists', JSON.stringify(next));
    return !exists;
  }

  async updateTrackRatingAsync(track: TrackModel, rating: number): Promise<void> {
    track.rating = rating;
    this.trackRepository.updateRating(track.id, rating);
    if (this.settings.get('saveRatingToAudioFiles') && this.metadataService) {
      try {
        await this.metadataService.writeMetadataAsync(track.path, { rating });
      } catch {
        this.notifications.show(this.translator.get('save-rating-error'), {
          severity: 'error',
          autoDismissMs: 3500,
        });
      }
    }
    this.refresh();
  }

  updateTrackLove(track: TrackModel, love: number): void {
    track.love = love;
    this.trackRepository.updateLove(track.id, love);
    void this.scrobbling?.sendTrackLoveAsync(track, love === 1);
    this.refresh();
  }

  showInExplorer(filePath: string): void {
    if (!filePath) return;
    this.system?.showFileInDirectory(filePath);
  }

  async deleteTracksAsync(tracks: readonly TrackModel[]): Promise<boolean> {
    if (tracks.length === 0) return false;

    const title =
      tracks.length === 1
        ? this.translator.get('delete-song')
        : this.translator.get('delete-songs');
    const message =
      tracks.length === 1
        ? `Are you sure you want to move '${tracks[0].title}' to the Recycle Bin?`
        : `Are you sure you want to move ${tracks.length} tracks to the Recycle Bin?`;

    const confirmed = await this.modalService.confirm({
      title,
      message,
      confirmLabel: this.translator.get('yes'),
      cancelLabel: this.translator.get('no'),
    });

    if (!confirmed) return false;

    const nowTicks = FormatHelper.dateToTicks(Date.now());
    try {
      for (const track of tracks) {
        if (this.system) {
          await this.system.moveFileToTrashAsync(track.path);
        }
        this.removedTrackRepository.addRemovedTrack(track.id, track.path, nowTicks);
        this.folderTrackRepository.deleteByTrackId(track.id);
        this.trackRepository.deleteTrack(track.id);
      }
      this.playbackService.removeFromQueue(tracks);
      this.refresh();
      return true;
    } catch {
      this.notifications.show(this.translator.get('delete-songs-error'), {
        severity: 'error',
        autoDismissMs: 4000,
      });
      return false;
    }
  }

  async getStaticPlaylistsGroupedAsync(): Promise<GroupedPlaylists[]> {
    const folders = await this.playlistService.getPlaylistFoldersAsync();
    const groups: GroupedPlaylists[] = [];
    for (const folder of folders) {
      const playlists = (await this.playlistService.getPlaylistsInFolderAsync(folder)).filter(
        (p) => !p.isSmartPlaylist,
      );
      if (playlists.length > 0) {
        groups.push({ folder, playlists });
      }
    }
    return groups;
  }

  async addTracksToPlaylistAsync(playlist: Playlist, tracks: readonly TrackModel[]): Promise<void> {
    if (tracks.length === 0 || playlist.isSmartPlaylist) return;
    const existingPaths = await this.playlistService.decodeM3uTrackPathsAsync(playlist.path);
    const nextPaths = [...existingPaths, ...tracks.map((t) => t.path)];
    await this.playlistService.writeM3uPlaylistAsync(playlist.path, nextPaths);
    this.actions.notifyPlaylistsUpdated();

    const message =
      tracks.length === 1
        ? this.translator.get('single-track-added-to-playlist', { playlistName: playlist.name })
        : this.translator.get('multiple-tracks-added-to-playlist', {
            numberOfAddedTracks: tracks.length,
            playlistName: playlist.name,
          });
    this.notifications.show(message, {
      icon: 'las la-list',
      severity: 'success',
      autoDismissMs: 2800,
    });
  }

  addTracksToQueueWithNotification(tracks: readonly TrackModel[]): void {
    if (tracks.length === 0) return;
    this.playbackService.addTracksToQueue(tracks);
    const message =
      tracks.length === 1
        ? this.translator.get('single-track-added-to-playback-queue')
        : this.translator.get('multiple-tracks-added-to-playback-queue', {
            numberOfAddedTracks: tracks.length,
          });
    this.notifications.show(message, {
      icon: 'las la-plus',
      severity: 'info',
      autoDismissMs: 2500,
    });
  }

  async buildAddToPlaylistSubmenuAsync(tracks: readonly TrackModel[]): Promise<DpContextMenuItem[]> {
    const grouped = await this.getStaticPlaylistsGroupedAsync();
    if (grouped.length === 0) {
      return [
        {
          id: 'no-playlists',
          label: this.translator.get('no-playlists'),
          disabled: true,
        },
      ];
    }

    const items: DpContextMenuItem[] = [];
    for (const group of grouped) {
      for (const playlist of group.playlists) {
        const prefix = group.folder.isDefault ? '' : `${group.folder.name} / `;
        items.push({
          id: `add-to-pl-${playlist.path}`,
          label: `${prefix}${playlist.name}`,
          icon: 'las la-list',
          action: () => {
            void this.addTracksToPlaylistAsync(playlist, tracks);
          },
        });
      }
    }
    return items;
  }

  async buildTrackContextMenuAsync(
    selectedTracks: readonly TrackModel[],
    allVisibleTracks: readonly TrackModel[],
    options?: {
      playlistPath?: string;
      onRemoveFromPlaylist?: () => void;
    },
  ): Promise<DpContextMenuItem[]> {
    if (selectedTracks.length === 0) return [];
    const primary = selectedTracks[0];
    const addToPlaylistSubmenu = await this.buildAddToPlaylistSubmenuAsync(selectedTracks);

    const items: DpContextMenuItem[] = [
      {
        id: 'play-track',
        label: this.translator.get('play'),
        icon: 'las la-play',
        action: () => {
          void this.playbackService.enqueueAndPlayTracksAsync(
            allVisibleTracks.length > 0 ? allVisibleTracks : selectedTracks,
            primary,
            options?.playlistPath,
          );
        },
      },
      {
        id: 'add-to-queue',
        label: this.translator.get('add-to-playback-queue'),
        icon: 'las la-plus',
        action: () => this.addTracksToQueueWithNotification(selectedTracks),
      },
      {
        id: 'add-to-playlist',
        label: this.translator.get('add-to-playlist'),
        icon: 'las la-list',
        submenu: addToPlaylistSubmenu,
      },
      { id: 'div-1', divider: true },
      {
        id: 'edit-tracks',
        label: this.translator.get('edit'),
        icon: 'las la-pen',
        action: () => {
          void this.actions.requestEditTracksAsync(selectedTracks);
        },
      },
      {
        id: 'show-in-explorer',
        label: this.translator.get('show-in-folder'),
        icon: 'las la-folder-open',
        action: () => this.showInExplorer(primary.path),
      },
    ];

    if (options?.onRemoveFromPlaylist) {
      items.push(
        { id: 'div-pl', divider: true },
        {
          id: 'remove-from-playlist',
          label: this.translator.get('remove-from-playlist'),
          icon: 'las la-times',
          danger: true,
          action: options.onRemoveFromPlaylist,
        },
      );
    }

    items.push(
      { id: 'div-2', divider: true },
      {
        id: 'delete-tracks',
        label: this.translator.get('delete'),
        icon: 'las la-trash',
        danger: true,
        action: () => {
          void this.deleteTracksAsync(selectedTracks);
        },
      },
    );

    return items;
  }

  async buildAlbumContextMenuAsync(
    selectedAlbums: readonly Album[],
    tracksForAlbums: readonly TrackModel[],
  ): Promise<DpContextMenuItem[]> {
    if (selectedAlbums.length === 0) return [];
    const primary = selectedAlbums[0];
    const addToPlaylistSubmenu = await this.buildAddToPlaylistSubmenuAsync(tracksForAlbums);

    const items: DpContextMenuItem[] = [
      {
        id: 'play-album',
        label: this.translator.get('play'),
        icon: 'las la-play',
        disabled: tracksForAlbums.length === 0,
        action: () => {
          void this.playbackService.enqueueAndPlayTracksAsync(tracksForAlbums);
        },
      },
      {
        id: 'add-album-to-queue',
        label: this.translator.get('add-to-playback-queue'),
        icon: 'las la-plus',
        disabled: tracksForAlbums.length === 0,
        action: () => this.addTracksToQueueWithNotification(tracksForAlbums),
      },
      {
        id: 'add-album-to-playlist',
        label: this.translator.get('add-to-playlist'),
        icon: 'las la-list',
        disabled: tracksForAlbums.length === 0,
        submenu: addToPlaylistSubmenu,
      },
      { id: 'div-1', divider: true },
      {
        id: 'edit-album',
        label: this.translator.get('edit'),
        icon: 'las la-pen',
        action: () => {
          void this.actions.requestEditAlbumAsync(primary);
        },
      },
    ];

    if (tracksForAlbums.length > 0) {
      items.push({
        id: 'show-album-in-explorer',
        label: this.translator.get('show-in-folder'),
        icon: 'las la-folder-open',
        action: () => this.showInExplorer(tracksForAlbums[0].path),
      });
    }

    if (tracksForAlbums.length > 0) {
      items.push(
        { id: 'div-2', divider: true },
        {
          id: 'delete-album-tracks',
          label: this.translator.get('delete'),
          icon: 'las la-trash',
          danger: true,
          action: () => {
            void this.deleteTracksAsync(tracksForAlbums);
          },
        },
      );
    }

    return items;
  }

  async buildArtistContextMenuAsync(
    selectedArtists: readonly Artist[],
    tracksForArtists: readonly TrackModel[],
  ): Promise<DpContextMenuItem[]> {
    if (selectedArtists.length === 0) return [];
    const primary = selectedArtists[0];
    const addToPlaylistSubmenu = await this.buildAddToPlaylistSubmenuAsync(tracksForArtists);
    const unknownArtist = this.translator.get('unknown-artist').toLowerCase();
    const canPin = primary.name.toLowerCase() !== unknownArtist;

    const items: DpContextMenuItem[] = [
      {
        id: 'play-artist',
        label: this.translator.get('play'),
        icon: 'las la-play',
        disabled: tracksForArtists.length === 0,
        action: () => {
          void this.playbackService.enqueueAndPlayTracksAsync(tracksForArtists);
        },
      },
      {
        id: 'shuffle-artist',
        label: this.translator.get('shuffle'),
        icon: 'las la-random',
        disabled: tracksForArtists.length === 0,
        action: () => {
          if (!this.playbackService.isShuffled) {
            this.playbackService.toggleIsShuffled();
          }
          void this.playbackService.enqueueAndPlayTracksAsync(tracksForArtists);
        },
      },
      {
        id: 'add-artist-to-queue',
        label: this.translator.get('add-to-playback-queue'),
        icon: 'las la-plus',
        disabled: tracksForArtists.length === 0,
        action: () => this.addTracksToQueueWithNotification(tracksForArtists),
      },
      {
        id: 'add-artist-to-playlist',
        label: this.translator.get('add-to-playlist'),
        icon: 'las la-list',
        disabled: tracksForArtists.length === 0,
        submenu: addToPlaylistSubmenu,
      },
    ];

    if (canPin) {
      items.push(
        { id: 'div-pin', divider: true },
        {
          id: 'toggle-pin-artist',
          label: this.translator.get(primary.isPinned ? 'unpin' : 'pin'),
          icon: 'las la-thumbtack',
          action: () => {
            this.togglePinArtist(primary.name);
          },
        },
      );
    }

    items.push({
      id: 'edit-artist',
      label: this.translator.get('edit'),
      icon: 'las la-pen',
      action: () => {
        void this.actions.requestEditArtistAsync(primary);
      },
    });

    return items;
  }

  async buildGenreContextMenuAsync(
    selectedGenres: readonly Genre[],
    tracksForGenres: readonly TrackModel[],
  ): Promise<DpContextMenuItem[]> {
    if (selectedGenres.length === 0) return [];
    const addToPlaylistSubmenu = await this.buildAddToPlaylistSubmenuAsync(tracksForGenres);

    return [
      {
        id: 'play-genre',
        label: this.translator.get('play'),
        icon: 'las la-play',
        disabled: tracksForGenres.length === 0,
        action: () => {
          void this.playbackService.enqueueAndPlayTracksAsync(tracksForGenres);
        },
      },
      {
        id: 'shuffle-genre',
        label: this.translator.get('shuffle'),
        icon: 'las la-random',
        disabled: tracksForGenres.length === 0,
        action: () => {
          if (!this.playbackService.isShuffled) {
            this.playbackService.toggleIsShuffled();
          }
          void this.playbackService.enqueueAndPlayTracksAsync(tracksForGenres);
        },
      },
      {
        id: 'add-genre-to-queue',
        label: this.translator.get('add-to-playback-queue'),
        icon: 'las la-plus',
        disabled: tracksForGenres.length === 0,
        action: () => this.addTracksToQueueWithNotification(tracksForGenres),
      },
      {
        id: 'add-genre-to-playlist',
        label: this.translator.get('add-to-playlist'),
        icon: 'las la-list',
        disabled: tracksForGenres.length === 0,
        submenu: addToPlaylistSubmenu,
      },
    ];
  }

  private buildAlbumArtworkMap(): Map<string, string> {
    const map = new Map<string, string>();
    for (const art of this.albumArtworkRepository.getAll()) {
      map.set(art.albumKey, art.artworkId);
    }
    return map;
  }

  private filterTracksByScope(
    source: readonly TrackModel[],
    scope: {
      selectedArtists?: readonly string[];
      artistType?: ArtistType;
      selectedGenres?: readonly string[];
      selectedAlbumKeys?: readonly string[];
    },
  ): TrackModel[] {
    let result = source;

    if (scope.selectedArtists && scope.selectedArtists.length > 0) {
      const artistSet = new Set(scope.selectedArtists.map((a) => a.toLowerCase()));
      const type = scope.artistType ?? ArtistType.AllArtists;
      result = result.filter((t) => {
        if (type === ArtistType.TrackArtists) {
          return t.artists.some((a) => artistSet.has(a.toLowerCase()));
        }
        if (type === ArtistType.AlbumArtists) {
          return t.albumArtists.some((a) => artistSet.has(a.toLowerCase()));
        }
        return (
          t.artists.some((a) => artistSet.has(a.toLowerCase())) ||
          t.albumArtists.some((a) => artistSet.has(a.toLowerCase()))
        );
      });
    }

    if (scope.selectedGenres && scope.selectedGenres.length > 0) {
      const genreSet = new Set(scope.selectedGenres.map((g) => g.toLowerCase()));
      const unknownGenre = this.translator.get('unknown-genre').toLowerCase();
      result = result.filter((t) => {
        if (t.genres.length === 0) {
          return genreSet.has(unknownGenre);
        }
        return t.genres.some((g) => genreSet.has(g.toLowerCase()));
      });
    }

    if (scope.selectedAlbumKeys && scope.selectedAlbumKeys.length > 0) {
      const albumSet = new Set(scope.selectedAlbumKeys);
      result = result.filter((t) => {
        const key = this.getActiveAlbumKey(t) || `__unknown__:${t.albumTitle.toLowerCase()}`;
        return albumSet.has(key);
      });
    }

    return [...result];
  }
}
