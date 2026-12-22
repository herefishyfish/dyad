import { Inject, Injectable, computed, signal } from '@angular/core';
import { Utils } from '@nativescript/core';
import {
  getAndroidRustLoadError,
  initAndroidRustContext,
  isAndroidRustJniAvailable,
} from '../adapters/mobile-rust-jni';
import {
  Album,
  AlbumArtworkRepository,
  Artist,
  CollectionIndexer,
  DYAD_AUDIO_ENGINE,
  DYAD_DATABASE,
  DYAD_FILE_SYSTEM,
  DYAD_IMAGE_SERVICE,
  DYAD_PLATFORM_INFO,
  DYAD_SYSTEM_INTEGRATION,
  DataDelimiter,
  DatabaseMigrator,
  EqualizerService,
  FolderRepository,
  FormatHelper,
  Genre,
  IAudioEngine,
  IDatabase,
  IFileSystem,
  IImageService,
  IPlatformInfoAdapter,
  ISystemIntegration,
  LyricsModel,
  LyricsService,
  NotificationService,
  PlaybackService,
  Playlist,
  PlaylistFolder,
  PlaylistService,
  SearchHelper,
  SearchService,
  SettingsService,
  ThemeTokenService,
  Track,
  TrackModel,
  TrackRepository,
  TranslatorService,
} from '@dyad/core';

export type MobileNavTab = 'library' | 'search' | 'playlists' | 'settings';
export type MobileLibrarySegment = 'albums' | 'artists' | 'tracks' | 'genres';

const FALLBACK_COLORS = ['#7c3aed', '#06b6d4', '#6366f1', '#8b5cf6', '#0ea5e9', '#a855f7'];

function trackToModel(t: Track, artworkMap: Map<string, string>, cacheDir: string, fs: IFileSystem): TrackModel {
  const artists = DataDelimiter.fromDelimitedString(t.artists);
  const albumArtists = DataDelimiter.fromDelimitedString(t.albumArtists);
  const genres = DataDelimiter.fromDelimitedString(t.genres);
  const composers = DataDelimiter.fromDelimitedString(t.composers);
  const artworkId = artworkMap.get(t.albumKey) ?? artworkMap.get(t.albumKey2) ?? '';
  const coverPath = artworkId ? fs.combinePath([cacheDir, 'CoverArt', `${artworkId}.jpg`]) : '';
  const resolvedArtwork = coverPath && fs.exists(coverPath) ? coverPath : '';
  return {
    id: t.trackId,
    path: t.path,
    fileName: t.fileName,
    title: t.trackTitle || fs.getFileNameWithoutExtension(t.fileName) || 'Unknown Track',
    rawTitle: t.trackTitle,
    artists: artists.length > 0 ? artists : ['Unknown Artist'],
    rawFirstArtist: artists[0] ?? '',
    albumTitle: t.albumTitle || 'Unknown Album',
    rawAlbumTitle: t.albumTitle,
    albumArtists: albumArtists.length > 0 ? albumArtists : artists.length > 0 ? artists : ['Unknown Artist'],
    albumKey: t.albumKey,
    albumKey2: t.albumKey2,
    albumKey3: t.albumKey3,
    genres: genres.length > 0 ? genres : ['Unknown Genre'],
    composers,
    conductor: t.conductor,
    durationInMilliseconds: t.duration,
    durationInSeconds: Math.max(0, t.duration / 1000),
    fileSizeInBytes: t.fileSize,
    bitRate: t.bitRate,
    sampleRate: t.sampleRate,
    trackNumber: t.trackNumber,
    trackCount: t.trackCount,
    discNumber: t.discNumber,
    discCount: t.discCount,
    year: t.year,
    beatsPerMinute: t.beatsPerMinute,
    rating: t.newRating,
    love: t.love,
    playCount: t.playCount,
    skipCount: t.skipCount,
    dateAdded: t.dateAdded,
    dateFileCreated: t.dateFileCreated,
    dateLastPlayed: t.dateLastPlayed,
    replayGainTrackGain: t.replayGainTrackGain,
    replayGainTrackPeak: t.replayGainTrackPeak,
    replayGainAlbumGain: t.replayGainAlbumGain,
    replayGainAlbumPeak: t.replayGainAlbumPeak,
    hasLyrics: t.hasLyrics === 1,
    artworkId: resolvedArtwork,
  };
}

@Injectable({ providedIn: 'root' })
export class MobileAppStateService {
  readonly activeTab = signal<MobileNavTab>('library');
  readonly librarySegment = signal<MobileLibrarySegment>('albums');
  readonly nowPlayingOpen = signal<boolean>(false);
  readonly equalizerOpen = signal<boolean>(false);
  readonly initialized = signal<boolean>(false);

  readonly tracks = signal<TrackModel[]>([]);
  readonly playlists = signal<Playlist[]>([]);
  readonly playlistFolders = signal<PlaylistFolder[]>([]);
  readonly currentLyrics = signal<LyricsModel | null>(null);
  readonly lyricsLoading = signal<boolean>(false);

  readonly albums = computed<Album[]>(() => {
    const byKey = new Map<string, Album>();
    for (const track of this.tracks()) {
      const key = track.albumKey || track.albumKey2 || track.albumTitle;
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, {
          albumKey: key,
          albumTitle: track.albumTitle,
          albumArtists: track.albumArtists,
          artists: track.artists,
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
        if (!existing.artworkId && track.artworkId) {
          existing.artworkId = track.artworkId;
        }
      }
    }
    return Array.from(byKey.values()).sort((a, b) => a.albumTitle.localeCompare(b.albumTitle));
  });

  readonly artists = computed<Artist[]>(() => {
    const counts = new Map<string, number>();
    for (const track of this.tracks()) {
      for (const name of track.artists) {
        counts.set(name, (counts.get(name) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([name, trackCount]) => ({ name, displayName: name, isPinned: false, trackCount }))
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  });

  readonly genres = computed<Genre[]>(() => {
    const counts = new Map<string, number>();
    for (const track of this.tracks()) {
      for (const name of track.genres) {
        counts.set(name, (counts.get(name) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([name, trackCount]) => ({ name, displayName: name, trackCount }))
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  });

  readonly accentColor = computed<string>(() => this.appearance.tokens()['--theme-accent-color'] ?? '#6366f1');
  readonly mainBg = computed<string>(() => this.appearance.tokens()['--theme-main-background'] ?? '#101218');
  readonly headerBg = computed<string>(() => this.appearance.tokens()['--theme-header-background'] ?? '#161822');
  readonly footerBg = computed<string>(() => this.appearance.tokens()['--theme-footer-background'] ?? '#161822');
  readonly cardBg = computed<string>(() => this.appearance.tokens()['--theme-side-pane-background'] ?? '#141720');
  readonly primaryText = computed<string>(() => this.appearance.tokens()['--theme-primary-text'] ?? '#f4f6fb');
  readonly secondaryText = computed<string>(() => this.appearance.tokens()['--theme-secondary-text'] ?? '#8c95aa');
  readonly borderColor = computed<string>(() => this.appearance.tokens()['--theme-pane-separators'] ?? '#232838');

  private lyricsTrackPath = '';

  constructor(
    readonly settings: SettingsService,
    readonly appearance: ThemeTokenService,
    readonly translator: TranslatorService,
    readonly playback: PlaybackService,
    readonly equalizer: EqualizerService,
    readonly indexer: CollectionIndexer,
    readonly playlistService: PlaylistService,
    readonly lyricsService: LyricsService,
    readonly searchService: SearchService,
    readonly notificationService: NotificationService,
    private readonly migrator: DatabaseMigrator,
    private readonly folderRepository: FolderRepository,
    private readonly trackRepository: TrackRepository,
    private readonly albumArtworkRepository: AlbumArtworkRepository,
    @Inject(DYAD_DATABASE) private readonly db: IDatabase,
    @Inject(DYAD_FILE_SYSTEM) private readonly fs: IFileSystem,
    @Inject(DYAD_SYSTEM_INTEGRATION) readonly system: ISystemIntegration,
    @Inject(DYAD_PLATFORM_INFO) readonly platformInfo: IPlatformInfoAdapter,
    @Inject(DYAD_AUDIO_ENGINE) private readonly audioEngine: IAudioEngine,
    @Inject(DYAD_IMAGE_SERVICE) private readonly imageService: IImageService
  ) {}

  get runtimeSummary(): string {
    return this.platformInfo.getRuntimeInfo().runtimeLabel;
  }

  async initializeAsync(): Promise<void> {
    if (this.initialized()) return;
    try {
      const androidCtx = Utils?.android?.getApplicationContext?.();
      if (androidCtx) {
        initAndroidRustContext(androidCtx);
      }
    } catch {
      // Ignore on non-Android runtimes
    }

    const runtime = this.platformInfo.getRuntimeInfo();
    console.log(
      `[Dyad][Mobile] Runtime: ${runtime.runtimeLabel} | rustJniAvailable=${isAndroidRustJniAvailable()} | loadError="${getAndroidRustLoadError()}"`
    );

    await this.settings.initializeAsync();
    this.appearance.refreshThemes();
    this.translator.applyLanguage(this.settings.get('language'));

    const appData = this.system.getApplicationDataDirectory();
    this.fs.ensureDir(appData);
    const dbPath = this.fs.combinePath([appData, 'Dyad.db']);
    this.db.open(dbPath);
    this.migrator.migrate();
    const versionRow = this.db.prepare('PRAGMA user_version;').get<{ user_version: number }>();
    console.log(
      `[Dyad][Mobile] SQLite ready at ${dbPath} | schema user_version=${versionRow?.user_version ?? 0}`
    );

    // Ensure the default device Music folder is registered
    const existingFolders = this.folderRepository.getFolders();
    if (existingFolders.length === 0) {
      const musicDir = this.system.getMusicDirectory();
      if (musicDir) {
        this.folderRepository.addFolder(musicDir, 1);
      }
    }

    this.playback.playbackStarted$.subscribe(({ track }) => {
      void this.loadLyricsForTrackAsync(track);
      setTimeout(() => {
        try {
          const bins = this.audioEngine.getFrequencyData();
          let peak = 0;
          let nonZero = 0;
          for (let i = 0; i < bins.length; i++) {
            if (bins[i] > 0) nonZero++;
            if (bins[i] > peak) peak = bins[i];
          }
          console.log(
            `[Dyad][Mobile] Rust audio active: title="${track.title}" pos=${this.audioEngine.positionSeconds.toFixed(2)}s/${this.audioEngine.durationSeconds.toFixed(2)}s paused=${this.audioEngine.isPaused} eqEnabled=${this.equalizer.isEnabled()} fftPeak=${peak} nonZeroBins=${nonZero}/${bins.length}`
          );
        } catch {
          // Ignore telemetry errors
        }
      }, 450);
    });

    this.reloadLibraryFromDb();
    await this.reloadPlaylistsAsync();
    this.initialized.set(true);

    // Run non-blocking background library scan
    if (this.settings.get('refreshCollectionAutomatically')) {
      void this.scanLibraryAsync(false);
    }
  }

  reloadLibraryFromDb(): void {
    const cacheDir = this.fs.combinePath([this.system.getApplicationDataDirectory(), 'Cache']);
    const artworks = this.albumArtworkRepository.getAll();
    const artworkMap = new Map<string, string>();
    for (const art of artworks) {
      artworkMap.set(art.albumKey, art.artworkId);
    }

    const rawTracks = this.trackRepository.getVisibleTracks();
    const models = rawTracks
      .map((t) => trackToModel(t, artworkMap, cacheDir, this.fs))
      .sort((a, b) => a.title.localeCompare(b.title));
    this.tracks.set(models);
  }

  async reloadPlaylistsAsync(): Promise<void> {
    try {
      const folders = await this.playlistService.getPlaylistFoldersAsync();
      this.playlistFolders.set(folders);
      const all: Playlist[] = [];
      for (const folder of folders) {
        const list = await this.playlistService.getPlaylistsInFolderAsync(folder);
        all.push(...list);
      }
      this.playlists.set(all);
    } catch {
      this.playlists.set([]);
    }
  }

  async scanLibraryAsync(forceAll = false): Promise<void> {
    this.notificationService.show(this.translator.get('refreshing'), {
      icon: 'las la-sync',
      animateIcon: true,
      dismissible: false,
    });
    try {
      const summary = await this.indexer.indexCollectionAsync(forceAll);
      this.reloadLibraryFromDb();
      const allTracks = this.tracks();
      const total = allTracks.length;
      const sample = allTracks.find((t) => Boolean(t.artworkId)) ?? allTracks[0];
      if (sample) {
        let accent = '';
        if (sample.artworkId) {
          accent = await this.imageService.extractAccentColorAsync(sample.artworkId);
        }
        console.log(
          `[Dyad][Mobile] Scan complete: total=${total} (+${summary.addedCount} added, ${summary.updatedCount} updated) | sample title="${sample.title}" artist="${sample.artists.join(', ')}" album="${sample.albumTitle}" sampleRate=${sample.sampleRate}Hz durationMs=${sample.durationInMilliseconds} cover="${sample.artworkId}" accentColor="${accent}"`
        );
      } else {
        console.log(
          `[Dyad][Mobile] Scan complete: total=0 (+${summary.addedCount} added, ${summary.updatedCount} updated)`
        );
      }
      this.notificationService.show(
        `Scan complete: ${total} tracks (+${summary.addedCount} added, ${summary.updatedCount} updated)`,
        { icon: 'las la-check', severity: 'success', autoDismissMs: 3000 }
      );
    } catch (err) {
      this.notificationService.show(`Scan failed: ${err instanceof Error ? err.message : String(err)}`, {
        icon: 'las la-exclamation-triangle',
        severity: 'error',
        autoDismissMs: 4000,
      });
    }
  }

  async createQuickPlaylistAsync(name: string): Promise<void> {
    const trimmed = name.trim();
    if (!trimmed) return;
    const folders = this.playlistFolders();
    const targetFolder = folders[0]?.path ?? this.playlistService.getPlaylistsParentFolderPath();
    this.fs.ensureDir(targetFolder);
    const seedPaths = this.playback.currentTrack ? [this.playback.currentTrack.path] : [];
    await this.playlistService.createStaticPlaylistAsync(targetFolder, trimmed, seedPaths);
    await this.reloadPlaylistsAsync();
    this.notificationService.show(`Created playlist "${trimmed}"`, {
      icon: 'las la-list',
      severity: 'success',
      autoDismissMs: 2500,
    });
  }

  async getTracksForPlaylistAsync(playlist: Playlist): Promise<TrackModel[]> {
    const raw = await this.playlistService.getTracksForPlaylistAsync(playlist);
    const byPath = new Map(this.tracks().map((t) => [t.path.toLowerCase(), t]));
    return raw.map((r) => byPath.get(r.safePath)).filter((t): t is TrackModel => Boolean(t));
  }

  getTracksForAlbum(album: Album): TrackModel[] {
    return this.tracks()
      .filter((t) => (t.albumKey || t.albumKey2 || t.albumTitle) === album.albumKey)
      .sort((a, b) => a.discNumber - b.discNumber || a.trackNumber - b.trackNumber);
  }

  getTracksForArtist(artistName: string): TrackModel[] {
    return this.tracks().filter((t) => t.artists.includes(artistName));
  }

  getTracksForGenre(genreName: string): TrackModel[] {
    return this.tracks().filter((t) => t.genres.includes(genreName));
  }

  searchLibrary(query: string): { artists: Artist[]; albums: Album[]; tracks: TrackModel[] } {
    const q = SearchHelper.normalize(query);
    if (!q) return { artists: [], albums: [], tracks: [] };
    return {
      artists: this.artists().filter((a) => SearchHelper.normalize(a.displayName).includes(q)),
      albums: this.albums().filter(
        (a) =>
          SearchHelper.normalize(a.albumTitle).includes(q) ||
          a.albumArtists.some((ar) => SearchHelper.normalize(ar).includes(q))
      ),
      tracks: this.tracks().filter(
        (t) =>
          SearchHelper.normalize(t.title).includes(q) ||
          SearchHelper.normalize(t.albumTitle).includes(q) ||
          t.artists.some((ar) => SearchHelper.normalize(ar).includes(q))
      ),
    };
  }

  async playTrackFromListAsync(list: readonly TrackModel[], track: TrackModel): Promise<void> {
    await this.playback.enqueueAndPlayTracksAsync(list, track);
  }

  async playAlbumAsync(album: Album): Promise<void> {
    const list = this.getTracksForAlbum(album);
    if (list.length > 0) {
      await this.playback.enqueueAndPlayTracksAsync(list, list[0]);
    }
  }

  updateCurrentTrackRating(rating: number): void {
    const track = this.playback.currentTrack;
    if (!track) return;
    track.rating = rating;
    this.trackRepository.updateRating(track.id, rating);
    this.reloadLibraryFromDb();
  }

  updateCurrentTrackLove(love: number): void {
    const track = this.playback.currentTrack;
    if (!track) return;
    track.love = love;
    this.trackRepository.updateLove(track.id, love);
    this.reloadLibraryFromDb();
  }

  async loadLyricsForTrackAsync(track?: TrackModel): Promise<void> {
    const target = track ?? this.playback.currentTrack;
    if (!target) {
      this.currentLyrics.set(null);
      return;
    }
    if (this.lyricsTrackPath === target.path && this.currentLyrics()) {
      return;
    }
    this.lyricsTrackPath = target.path;
    this.lyricsLoading.set(true);
    try {
      const lyrics = await this.lyricsService.getLyricsAsync(target);
      if (this.lyricsTrackPath === target.path) {
        this.currentLyrics.set(lyrics);
      }
    } catch {
      if (this.lyricsTrackPath === target.path) {
        this.currentLyrics.set(LyricsService.empty(target.path));
      }
    } finally {
      this.lyricsLoading.set(false);
    }
  }

  formatDuration(seconds: number): string {
    return FormatHelper.formatTrackDuration(seconds);
  }

  colorForKey(key: string): string {
    let hash = 0;
    for (let i = 0; i < key.length; i++) {
      hash = (hash * 31 + key.charCodeAt(i)) | 0;
    }
    return FALLBACK_COLORS[Math.abs(hash) % FALLBACK_COLORS.length];
  }
}
