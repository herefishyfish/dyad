import { Inject, Injectable, computed, signal } from '@angular/core';
import { Application, Screen, Utils, isAndroid } from '@nativescript/core';
import {
  getAndroidRustLoadError,
  initAndroidRustContext,
  isAndroidRustJniAvailable,
} from '../adapters/mobile-rust-jni';
import { MobileCollectionThemeColors, toCollectionHexColor } from './mobile-collection-templates';
import { ScreenRect, measureNativeRect } from './mobile-motion';
import { showMobileSnackbar } from './mobile-snackbar';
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
  Folder,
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
  RemoteLibraryService,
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
export type MobileLibraryNavigationTarget =
  | { kind: 'album'; album: Album }
  | { kind: 'artist'; artist: Artist };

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
  readonly nowPlayingHeroRect = signal<ScreenRect | null>(null);
  readonly queueOpen = signal<boolean>(false);
  readonly equalizerOpen = signal<boolean>(false);
  readonly remoteOpen = signal<boolean>(false);
  readonly trackMenuTrack = signal<TrackModel | null>(null);
  readonly pendingLibraryTarget = signal<MobileLibraryNavigationTarget | null>(null);
  readonly useWaveScrubber = signal<boolean>(false);
  readonly initialized = signal<boolean>(false);
  readonly isPlaying = computed<boolean>(() => this.playback.state().canPause);
  readonly isBackgroundPlaybackIndicatorActive = computed<boolean>(
    () => this.playback.state().canPause && !this.nowPlayingOpen()
  );

  // Responsive layout geometry (in DIPs)
  readonly screenWidthDip = signal<number>(390);
  readonly screenHeightDip = signal<number>(840);
  readonly listViewportHeightDip = computed<number>(() =>
    Math.max(360, this.screenHeightDip() - 250)
  );

  readonly albumColumns = computed<number>(() => {
    const avail = Math.max(300, this.screenWidthDip() - 24);
    return avail >= 600 ? 3 : 2;
  });
  readonly albumCardWidth = computed<number>(() => {
    const horizontalPad = 24;
    const gap = 12;
    const avail = Math.max(300, this.screenWidthDip() - horizontalPad);
    const cols = this.albumColumns();
    return Math.floor((avail - gap * (cols - 1)) / cols);
  });
  readonly albumCardHeight = computed<number>(() => this.albumCardWidth() + 58);
  readonly nowPlayingArtSize = computed<number>(() =>
    Math.max(220, Math.min(320, Math.floor(this.screenWidthDip() - 56)))
  );
  readonly collectionThemeColors = computed<MobileCollectionThemeColors>(() => ({
    surface2: toCollectionHexColor(this.surface2(), '#181a22'),
    borderColor: toCollectionHexColor(this.borderColor(), '#26ffffff'),
    primaryText: toCollectionHexColor(this.primaryText(), '#f4f6fb'),
    secondaryText: toCollectionHexColor(this.secondaryText(), '#9aa3b5'),
    mutedText: toCollectionHexColor(this.mutedText(), '#7b8498'),
    accentColor: toCollectionHexColor(this.accentColor(), '#7c3aed'),
    accentSoft: toCollectionHexColor(this.accentSoft(), '#2e7c3aed'),
  }));

  private libraryBackHandler: (() => boolean) | null = null;
  private playlistBackHandler: (() => boolean) | null = null;
  private remoteBackHandler: (() => boolean) | null = null;
  private nowPlayingCloseHandler: (() => void) | null = null;
  private miniThumbEl: unknown = null;
  private androidPermissionsRequested = false;

  readonly tracks = signal<TrackModel[]>([]);
  readonly watchedFolders = signal<Folder[]>([]);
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
  readonly isLightTheme = computed<boolean>(() => this.appearance.isUsingLightTheme());
  readonly mainBg = computed<string>(() => this.appearance.tokens()['--dp-surface-0'] ?? this.appearance.tokens()['--theme-main-background'] ?? '#101218');
  readonly surface0 = computed<string>(() => this.mainBg());
  readonly surface1 = computed<string>(() => this.appearance.tokens()['--dp-surface-1'] ?? this.appearance.tokens()['--theme-side-pane-background'] ?? '#141720');
  readonly surface2 = computed<string>(() => this.appearance.tokens()['--dp-surface-2'] ?? this.appearance.tokens()['--theme-header-background'] ?? '#161822');
  readonly surface3 = computed<string>(() => this.appearance.tokens()['--dp-surface-3'] ?? this.appearance.tokens()['--theme-album-cover-background'] ?? '#1c202c');
  readonly surfaceOverlay = computed<string>(() => this.appearance.tokens()['--dp-surface-overlay'] ?? this.surface2());
  readonly headerBg = computed<string>(() => this.surface2());
  readonly footerBg = computed<string>(() => this.surface2());
  readonly cardBg = computed<string>(() => this.surface1());
  readonly primaryText = computed<string>(() => this.appearance.tokens()['--dp-text-primary'] ?? this.appearance.tokens()['--theme-primary-text'] ?? '#f4f6fb');
  readonly secondaryText = computed<string>(() => this.appearance.tokens()['--dp-text-secondary'] ?? this.appearance.tokens()['--theme-secondary-text'] ?? '#8c95aa');
  readonly mutedText = computed<string>(() => this.appearance.tokens()['--dp-text-muted'] ?? this.secondaryText());
  readonly borderColor = computed<string>(() => this.appearance.tokens()['--dp-border-subtle'] ?? this.appearance.tokens()['--theme-pane-separators'] ?? 'rgba(255, 255, 255, 0.06)');
  readonly borderDefault = computed<string>(() => this.appearance.tokens()['--dp-border-default'] ?? 'rgba(255, 255, 255, 0.10)');
  readonly borderStrong = computed<string>(() => this.appearance.tokens()['--dp-border-strong'] ?? 'rgba(255, 255, 255, 0.16)');
  readonly borderAccent = computed<string>(() => this.appearance.tokens()['--dp-border-accent'] ?? this.accentColor());
  readonly accentSoft = computed<string>(() => this.appearance.tokens()['--dp-accent-soft'] ?? 'rgba(99, 102, 241, 0.16)');
  readonly accentSubtle = computed<string>(() => this.appearance.tokens()['--dp-accent-subtle'] ?? 'rgba(99, 102, 241, 0.10)');
  readonly selectedBg = computed<string>(() => this.appearance.tokens()['--dp-active-bg'] ?? 'rgba(6, 182, 212, 0.16)');
  readonly primaryButtonText = computed<string>(() => this.appearance.tokens()['--theme-primary-button-text'] ?? '#ffffff');
  readonly secondaryButtonBg = computed<string>(() => this.appearance.tokens()['--theme-secondary-button-background'] ?? this.surface3());
  readonly sliderTrackBg = computed<string>(() => this.appearance.tokens()['--theme-slider-background'] ?? this.surface3());
  readonly searchBoxBg = computed<string>(() => this.appearance.tokens()['--theme-search-box'] ?? this.surface3());
  readonly dangerColor = computed<string>(() => this.appearance.tokens()['--dp-danger'] ?? '#e5484d');
  readonly scrimColor = computed<string>(() => this.appearance.tokens()['--dp-scrim'] ?? 'rgba(8, 10, 15, 0.62)');

  private lyricsTrackPath = '';
  private lastTappedTrackPath = '';
  private lastTappedTrackAtMs = 0;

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
    readonly remoteLibrary: RemoteLibraryService,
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
    this.updateScreenMetrics();
    this.requestAndroidPermissions();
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
    // Hydrate remote server config from persisted settings after async initialization
    const savedSettings = this.settings.settings();
    this.remoteLibrary.saveConfig({
      type: savedSettings.remoteServerType === 'subsonic' ? 'subsonic' : 'dyad',
      url: savedSettings.remoteServerUrl ?? '',
      pin: savedSettings.remoteServerPin ?? '',
      username: savedSettings.remoteServerUsername ?? '',
      password: savedSettings.remoteServerPassword ?? '',
    });
    // Lock software volume to unity gain so Android hardware volume buttons get full 0 dB dynamic range
    this.playback.setVolume(1.0);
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
    this.reloadWatchedFolders();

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

  reloadWatchedFolders(): void {
    this.watchedFolders.set(this.folderRepository.getFolders());
  }

  async addWatchedFolderAsync(folderPath: string): Promise<boolean> {
    const trimmed = (folderPath ?? '').trim();
    if (!trimmed) return false;
    const normalized = trimmed.length > 1 ? trimmed.replace(/[\\/]+$/, '') : trimmed;
    const existing = this.folderRepository
      .getFolders()
      .find((f) => f.safePath === normalized.toLowerCase());
    if (existing) {
      await this.showToastAsync('Folder is already in your library', {
        icon: 'las la-folder',
        severity: 'info',
        autoDismissMs: 2500,
      });
      return false;
    }
    this.folderRepository.addFolder(normalized, 1);
    this.reloadWatchedFolders();
    await this.showToastAsync(`Added folder: ${normalized}`, {
      icon: 'las la-folder-open',
      severity: 'success',
      autoDismissMs: 2500,
    });
    void this.scanLibraryAsync(false);
    return true;
  }

  async removeWatchedFolderAsync(folderId: number): Promise<void> {
    const folders = this.folderRepository.getFolders();
    if (folders.length <= 1) {
      await this.showToastAsync('Keep at least one library folder', {
        icon: 'las la-info-circle',
        severity: 'warning',
        autoDismissMs: 2500,
      });
      return;
    }
    this.folderRepository.deleteFolder(folderId);
    this.reloadWatchedFolders();
    this.reloadLibraryFromDb();
    await this.showToastAsync('Removed folder from library', {
      icon: 'las la-trash',
      severity: 'info',
      autoDismissMs: 2500,
    });
    void this.scanLibraryAsync(false);
  }

  openTrackMenu(track: TrackModel): void {
    const latest = this.tracks().find((t) => t.id === track.id && t.path === track.path) ?? track;
    this.trackMenuTrack.set(latest);
  }

  closeTrackMenu(): void {
    this.trackMenuTrack.set(null);
  }

  playNext(track: TrackModel): void {
    const beforeQueue = this.playback.playbackQueue;
    const current = this.playback.currentTrack;
    this.playback.addTracksToQueue([track]);
    const afterQueue = this.playback.playbackQueue;
    const newIndex = afterQueue.length - 1;
    if (current) {
      const currentIdx = beforeQueue.findIndex((t) => t.path === current.path);
      const targetIdx = currentIdx >= 0 ? currentIdx + 1 : 0;
      if (newIndex > targetIdx) {
        this.playback.reorderQueue(newIndex, targetIdx);
      }
    } else if (newIndex > 0) {
      this.playback.reorderQueue(newIndex, 0);
    }
    void this.showToastAsync(`Playing "${track.title}" next`, {
      icon: 'las la-play',
      severity: 'info',
      autoDismissMs: 2000,
    });
  }

  addToQueue(track: TrackModel): void {
    this.playback.addTracksToQueue([track]);
    void this.showToastAsync(`Added "${track.title}" to queue`, {
      icon: 'las la-plus',
      severity: 'info',
      autoDismissMs: 2000,
    });
  }

  async addTrackToPlaylistAsync(playlist: Playlist, track: TrackModel): Promise<boolean> {
    if (playlist.isSmartPlaylist) {
      await this.showToastAsync('Cannot manually add tracks to a smart playlist', {
        icon: 'las la-info-circle',
        severity: 'warning',
        autoDismissMs: 2500,
      });
      return false;
    }
    const existing = await this.playlistService.decodeM3uTrackPathsAsync(playlist.path);
    const targetSafe = track.path.toLowerCase();
    if (existing.some((p) => p.toLowerCase() === targetSafe)) {
      await this.showToastAsync(`Already in "${playlist.name}"`, {
        icon: 'las la-list',
        severity: 'info',
        autoDismissMs: 2200,
      });
      return false;
    }
    await this.playlistService.writeM3uPlaylistAsync(playlist.path, [...existing, track.path]);
    await this.reloadPlaylistsAsync();
    await this.showToastAsync(`Added "${track.title}" to "${playlist.name}"`, {
      icon: 'las la-check',
      severity: 'success',
      autoDismissMs: 2400,
    });
    return true;
  }

  goToAlbumForTrack(track: TrackModel): void {
    const key = track.albumKey || track.albumKey2 || track.albumTitle;
    const matched =
      this.albums().find((a) => a.albumKey === key) ??
      this.albums().find((a) => a.albumTitle.toLowerCase() === track.albumTitle.toLowerCase());
    this.closeTrackMenu();
    if (!matched) {
      void this.showToastAsync('Album not found in library', {
        icon: 'las la-compact-disc',
        severity: 'info',
        autoDismissMs: 2000,
      });
      return;
    }
    this.queueOpen.set(false);
    this.equalizerOpen.set(false);
    this.remoteOpen.set(false);
    if (this.nowPlayingOpen()) {
      this.requestCloseNowPlaying();
    }
    this.activeTab.set('library');
    this.librarySegment.set('albums');
    this.pendingLibraryTarget.set({ kind: 'album', album: matched });
  }

  goToArtistForTrack(track: TrackModel): void {
    const candidateName = track.artists[0] ?? track.albumArtists[0] ?? '';
    const matched =
      this.artists().find((a) => a.name === candidateName) ??
      this.artists().find((a) => a.displayName.toLowerCase() === candidateName.toLowerCase());
    this.closeTrackMenu();
    if (!matched) {
      void this.showToastAsync('Artist not found in library', {
        icon: 'las la-user',
        severity: 'info',
        autoDismissMs: 2000,
      });
      return;
    }
    this.queueOpen.set(false);
    this.equalizerOpen.set(false);
    this.remoteOpen.set(false);
    if (this.nowPlayingOpen()) {
      this.requestCloseNowPlaying();
    }
    this.activeTab.set('library');
    this.librarySegment.set('artists');
    this.pendingLibraryTarget.set({ kind: 'artist', artist: matched });
  }

  updateTrackLove(track: TrackModel, love: number): void {
    track.love = love;
    if (this.playback.currentTrack && this.playback.currentTrack.id === track.id) {
      this.playback.currentTrack.love = love;
    }
    if (track.id > 0) {
      this.trackRepository.updateLove(track.id, love);
      this.reloadLibraryFromDb();
    }
    void this.showToastAsync(
      love === 1 ? `Loved "${track.title}"` : `Removed "${track.title}" from Loved`,
      {
        icon: love === 1 ? 'las la-heart' : 'lar la-heart',
        severity: 'info',
        autoDismissMs: 2000,
      }
    );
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
      this.notificationService.dismiss();
      await this.showToastAsync(
        `Scan complete: ${total} tracks (+${summary.addedCount} added, ${summary.updatedCount} updated)`,
        { icon: 'las la-check', severity: 'success', autoDismissMs: 3000 }
      );
    } catch (err) {
      this.notificationService.dismiss();
      await this.showToastAsync(`Scan failed: ${err instanceof Error ? err.message : String(err)}`, {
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
    await this.showToastAsync(`Created playlist "${trimmed}"`, {
      icon: 'las la-list',
      severity: 'success',
      autoDismissMs: 2500,
    });
  }

  async showToastAsync(
    message: string,
    fallback: { icon: string; severity?: 'info' | 'success' | 'warning' | 'error'; autoDismissMs?: number }
  ): Promise<void> {
    const isError = fallback.severity === 'error';
    const shownNatively = await showMobileSnackbar(message, {
      backgroundColor: isError ? '#4c1d24' : this.surface3(),
      textColor: isError ? '#ffffff' : this.primaryText(),
      actionTextColor: this.accentColor(),
      hideDelay: fallback.autoDismissMs ?? 3000,
    });
    if (!shownNatively) {
      this.notificationService.show(message, {
        icon: fallback.icon,
        severity: fallback.severity,
        autoDismissMs: fallback.autoDismissMs ?? 3000,
      });
    }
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

  /**
   * Single tap starts playing the track; double-tap within 450 ms opens Now Playing.
   */
  handleTrackTap(list: readonly TrackModel[], track: TrackModel, sourceEl?: unknown): void {
    const now = Date.now();
    const isDoubleTap =
      this.lastTappedTrackPath === track.path && now - this.lastTappedTrackAtMs <= 450;
    this.lastTappedTrackPath = track.path;
    this.lastTappedTrackAtMs = now;

    if (isDoubleTap) {
      this.lastTappedTrackAtMs = 0;
      if (this.playback.currentTrack?.path !== track.path) {
        void this.playTrackFromListAsync(list, track);
      }
      this.openNowPlaying(this.measureMiniThumbRect() ?? measureNativeRect(sourceEl));
      return;
    }

    void this.playTrackFromListAsync(list, track);
  }

  async playAlbumAsync(album: Album): Promise<void> {
    const list = this.getTracksForAlbum(album);
    if (list.length > 0) {
      await this.playback.enqueueAndPlayTracksAsync(list, list[0]);
    }
  }

  async shuffleTracksAsync(list: readonly TrackModel[]): Promise<void> {
    if (list.length === 0) return;
    if (!this.playback.isShuffled) {
      this.playback.toggleIsShuffled();
    }
    const randomStart = list[Math.floor(Math.random() * list.length)];
    await this.playback.enqueueAndPlayTracksAsync(list, randomStart);
  }

  async shuffleAllAsync(): Promise<void> {
    await this.shuffleTracksAsync(this.tracks());
  }

  registerLibraryBackHandler(handler: (() => boolean) | null): void {
    this.libraryBackHandler = handler;
  }

  registerPlaylistBackHandler(handler: (() => boolean) | null): void {
    this.playlistBackHandler = handler;
  }

  registerRemoteBackHandler(handler: (() => boolean) | null): void {
    this.remoteBackHandler = handler;
  }

  registerMiniThumbElement(el: unknown | null): void {
    this.miniThumbEl = el ?? null;
  }

  measureMiniThumbRect(): ScreenRect | null {
    return measureNativeRect(this.miniThumbEl);
  }

  registerNowPlayingCloseHandler(handler: (() => void) | null): void {
    this.nowPlayingCloseHandler = handler;
  }

  openNowPlaying(fromRect?: ScreenRect | null): void {
    this.nowPlayingHeroRect.set(fromRect ?? this.measureMiniThumbRect());
    this.nowPlayingOpen.set(true);
  }

  syncAudioPollInterval(highPrecision: boolean): void {
    const engine = this.audioEngine as { setPollIntervalMs?: (ms: number) => void };
    if (typeof engine?.setPollIntervalMs === 'function') {
      engine.setPollIntervalMs(highPrecision ? 100 : 250);
    }
  }

  requestCloseNowPlaying(): void {
    if (!this.nowPlayingOpen()) return;
    if (this.nowPlayingCloseHandler) {
      this.nowPlayingCloseHandler();
    } else {
      this.nowPlayingOpen.set(false);
      this.nowPlayingHeroRect.set(null);
    }
  }

  /**
   * Handles Android hardware/gesture Back press by popping the top-most mobile layer.
   * Returns `true` if handled inside the app, `false` to let Android background the task.
   */
  handleBackNavigation(): boolean {
    if (this.trackMenuTrack()) {
      this.trackMenuTrack.set(null);
      return true;
    }
    if (this.equalizerOpen()) {
      this.equalizerOpen.set(false);
      return true;
    }
    if (this.queueOpen()) {
      this.queueOpen.set(false);
      return true;
    }
    if (this.nowPlayingOpen()) {
      this.requestCloseNowPlaying();
      return true;
    }
    if (this.remoteOpen()) {
      if (this.remoteBackHandler?.()) {
        return true;
      }
      this.remoteOpen.set(false);
      return true;
    }
    if (this.activeTab() === 'library' && this.libraryBackHandler?.()) {
      return true;
    }
    if (this.activeTab() === 'playlists' && this.playlistBackHandler?.()) {
      return true;
    }
    if (this.activeTab() !== 'library') {
      this.activeTab.set('library');
      return true;
    }
    return false;
  }

  updateScreenMetrics(): void {
    try {
      const w = Screen?.mainScreen?.widthDIPs;
      if (typeof w === 'number' && Number.isFinite(w) && w > 0) {
        this.screenWidthDip.set(Math.round(w));
      }
      const h = Screen?.mainScreen?.heightDIPs;
      if (typeof h === 'number' && Number.isFinite(h) && h > 0) {
        this.screenHeightDip.set(Math.round(h));
      }
    } catch {
      // Ignore outside native runtime
    }
  }

  syncAndroidSystemBarAppearance(isLightBackground: boolean, barColorHex?: string): void {
    if (!isAndroid) return;
    try {
      const activity = Application.android?.foregroundActivity || Application.android?.startActivity;
      const win = activity?.getWindow?.();
      if (!win) return;
      const sdk = android.os.Build.VERSION.SDK_INT;
      if (barColorHex && sdk < 35 && typeof android?.graphics?.Color?.parseColor === 'function') {
        try {
          const parsed = android.graphics.Color.parseColor(barColorHex);
          win.setStatusBarColor?.(parsed);
          win.setNavigationBarColor?.(parsed);
        } catch {
          // Ignore non-hex color strings
        }
      }
      if (sdk >= 30) {
        const controller = win.getInsetsController?.();
        if (controller) {
          const flags =
            android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS |
            android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
          controller.setSystemBarsAppearance(isLightBackground ? flags : 0, flags);
        }
      }
    } catch {
      // Ignore on unsupported Android builds
    }
  }

  /**
   * Produces a soft ambient wash color (RGBA) for the Now Playing backdrop
   * from the active accent or track fallback key, tuned for dark & light contrast.
   */
  ambientTintForColor(hexColor: string): string {
    const cleaned = (hexColor || '').trim().replace(/^#/, '');
    let r = 99;
    let g = 102;
    let b = 241;
    if (cleaned.length === 3) {
      r = parseInt(cleaned[0] + cleaned[0], 16) || r;
      g = parseInt(cleaned[1] + cleaned[1], 16) || g;
      b = parseInt(cleaned[2] + cleaned[2], 16) || b;
    } else if (cleaned.length >= 6) {
      r = parseInt(cleaned.slice(0, 2), 16) || r;
      g = parseInt(cleaned.slice(2, 4), 16) || g;
      b = parseInt(cleaned.slice(4, 6), 16) || b;
    }
    const alpha = this.isLightTheme() ? 0.12 : 0.22;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  private requestAndroidPermissions(): void {
    if (!isAndroid || this.androidPermissionsRequested) return;
    try {
      const activity = Application.android?.foregroundActivity || Application.android?.startActivity;
      if (!activity) return;

      this.androidPermissionsRequested = true;
      const sdk = android.os.Build.VERSION.SDK_INT;
      const needed: string[] = [];
      const checkPerm = (perm: string): void => {
        try {
          if (activity.checkSelfPermission(perm) !== android.content.pm.PackageManager.PERMISSION_GRANTED) {
            needed.push(perm);
          }
        } catch {
          // Ignore unknown permission on older APIs
        }
      };
      if (sdk >= 33) {
        checkPerm('android.permission.READ_MEDIA_AUDIO');
        checkPerm('android.permission.READ_MEDIA_IMAGES');
        checkPerm('android.permission.POST_NOTIFICATIONS');
      } else {
        checkPerm('android.permission.READ_EXTERNAL_STORAGE');
      }
      if (needed.length > 0 && typeof activity.requestPermissions === 'function') {
        const javaArr = Array.create(java.lang.String, needed.length);
        for (let i = 0; i < needed.length; i++) {
          javaArr[i] = needed[i];
        }
        activity.requestPermissions(javaArr, 4108);
      }
    } catch {
      // Ignore outside native Android
    }
  }

  formatAudioQuality(track: TrackModel | undefined): string {
    if (!track) return '';
    const ext = this.fs.getFileExtension(track.fileName || track.path).replace(/^\./, '').toUpperCase();
    const parts: string[] = [];
    if (ext) parts.push(ext);
    if (track.sampleRate > 0) {
      const khz = track.sampleRate / 1000;
      parts.push(`${Number.isInteger(khz) ? khz : khz.toFixed(1)} kHz`);
    } else if (track.bitRate > 0) {
      parts.push(`${track.bitRate} kbps`);
    }
    return parts.join(' · ');
  }

  formatTotalDuration(tracks: readonly TrackModel[]): string {
    const totalSec = tracks.reduce((acc, t) => acc + Math.max(0, t.durationInSeconds || 0), 0);
    const totalMin = Math.round(totalSec / 60);
    if (totalMin < 60) {
      return `${totalMin} min`;
    }
    const hrs = Math.floor(totalMin / 60);
    const rem = totalMin % 60;
    return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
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
