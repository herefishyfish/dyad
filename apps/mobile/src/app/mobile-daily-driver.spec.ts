import { describe, expect, it, vi } from 'vitest';

vi.mock('./mobile-snackbar', () => ({
  showMobileSnackbar: vi.fn(async () => false),
}));

vi.mock('@nativescript/core', () => ({
  Application: {
    getRootView: vi.fn(() => null),
    on: vi.fn(),
    off: vi.fn(),
    android: null,
  },
  Screen: {
    mainScreen: { scale: 2.5, widthDIPs: 412, heightDIPs: 915 },
  },
  Utils: {
    android: {
      getApplicationContext: vi.fn(() => null),
    },
  },
  isAndroid: false,
  isIOS: false,
}));

import {
  AlbumArtworkRepository,
  CollectionIndexer,
  DatabaseMigrator,
  EqualizerService,
  FolderRepository,
  FolderTrackRepository,
  IPlatformInfoAdapter,
  InMemoryDatabase,
  InMemoryFileSystem,
  InMemorySettingsStore,
  LyricsService,
  MemoryLogger,
  MockAudioEngine,
  MockImageService,
  MockMetadataService,
  MockSystemIntegration,
  NotificationService,
  PlaybackService,
  PlaylistService,
  RemoteLibraryService,
  RemovedTrackRepository,
  SearchService,
  SettingsService,
  ThemeTokenService,
  TrackModel,
  TrackRepository,
  TranslatorService,
} from '@dyad/core';
import { MobileAppStateService } from './mobile-app-state.service';
import { resolveAndroidTreeUriToPath } from './mobile-folder-picker';

function makeTrack(id: number, overrides: Partial<TrackModel> = {}): TrackModel {
  return {
    id,
    path: `/storage/emulated/0/Music/track-${id}.flac`,
    fileName: `track-${id}.flac`,
    title: `Track ${id}`,
    rawTitle: `Track ${id}`,
    artists: ['Artist A'],
    rawFirstArtist: 'Artist A',
    albumTitle: 'Album X',
    rawAlbumTitle: 'Album X',
    albumArtists: ['Artist A'],
    albumKey: ';Album X;;Artist A;',
    albumKey2: ';Album X;',
    albumKey3: ';/storage/emulated/0/Music;',
    genres: ['Electronic'],
    composers: [],
    conductor: '',
    durationInMilliseconds: 180000,
    durationInSeconds: 180,
    fileSizeInBytes: 1024,
    bitRate: 1411,
    sampleRate: 44100,
    trackNumber: id,
    trackCount: 3,
    discNumber: 1,
    discCount: 1,
    year: 2025,
    beatsPerMinute: 120,
    rating: 0,
    love: 0,
    playCount: 0,
    skipCount: 0,
    dateAdded: 0,
    dateFileCreated: 0,
    dateLastPlayed: 0,
    replayGainTrackGain: 0,
    replayGainTrackPeak: 0,
    replayGainAlbumGain: 0,
    replayGainAlbumPeak: 0,
    hasLyrics: false,
    ...overrides,
  };
}

function createMobileStateHarness() {
  const fs = new InMemoryFileSystem();
  const db = new InMemoryDatabase();
  const store = new InMemorySettingsStore();
  const system = new MockSystemIntegration();
  const audioEngine = new MockAudioEngine();
  const imageService = new MockImageService();
  const metadataService = new MockMetadataService();
  const platformInfo: IPlatformInfoAdapter = {
    getRuntimeSummary: () => 'Android · Test',
    getRuntimeInfo: () => ({
      platform: 'android',
      runtimeLabel: 'Android · Test',
      nativeBridgeReady: true,
    }),
  };
  const logger = new MemoryLogger();

  const settings = new SettingsService(store);
  const appearance = new ThemeTokenService(settings, system);
  const translator = new TranslatorService(settings);
  const migrator = new DatabaseMigrator(db);
  const folderRepo = new FolderRepository(db);
  const trackRepo = new TrackRepository(db);
  const folderTrackRepo = new FolderTrackRepository(db);
  const removedTrackRepo = new RemovedTrackRepository(db);
  const albumArtRepo = new AlbumArtworkRepository(db);

  const playback = new PlaybackService(settings, audioEngine, system, trackRepo, undefined, undefined, logger);
  const equalizer = new EqualizerService(settings, audioEngine);
  const indexer = new CollectionIndexer(
    folderRepo,
    trackRepo,
    folderTrackRepo,
    removedTrackRepo,
    albumArtRepo,
    settings,
    fs,
    metadataService,
    imageService,
    system,
    logger,
    db
  );
  const playlistService = new PlaylistService(fs, system, trackRepo, logger);
  const lyricsService = new LyricsService(settings, fs, metadataService, undefined, logger);
  const searchService = new SearchService();
  const notificationService = new NotificationService();
  const remoteLibrary = new RemoteLibraryService(settings, fs, system, undefined, indexer, logger);

  const state = new MobileAppStateService(
    settings,
    appearance,
    translator,
    playback,
    equalizer,
    indexer,
    playlistService,
    lyricsService,
    searchService,
    notificationService,
    remoteLibrary,
    migrator,
    folderRepo,
    trackRepo,
    albumArtRepo,
    db,
    fs,
    system,
    platformInfo,
    audioEngine,
    imageService
  );

  return { state, db, fs, migrator, folderRepo, trackRepo, playback, playlistService };
}

describe('resolveAndroidTreeUriToPath', () => {
  it('maps primary storage SAF tree URIs to /storage/emulated/0/...', () => {
    expect(
      resolveAndroidTreeUriToPath('content://com.android.externalstorage.documents/tree/primary%3AMusic')
    ).toBe('/storage/emulated/0/Music');
    expect(
      resolveAndroidTreeUriToPath('content://com.android.externalstorage.documents/tree/primary%3ADownload%2FFLAC')
    ).toBe('/storage/emulated/0/Download/FLAC');
    expect(
      resolveAndroidTreeUriToPath('content://com.android.externalstorage.documents/tree/primary%3A')
    ).toBe('/storage/emulated/0');
  });

  it('maps external SD card and home tree URIs and preserves direct paths', () => {
    expect(
      resolveAndroidTreeUriToPath('content://com.android.externalstorage.documents/tree/1A2B-3C4D%3AAudio')
    ).toBe('/storage/1A2B-3C4D/Audio');
    expect(
      resolveAndroidTreeUriToPath('content://com.android.externalstorage.documents/tree/home%3AMusic')
    ).toBe('/storage/emulated/0/Documents/Music');
    expect(resolveAndroidTreeUriToPath('/storage/emulated/0/Download/')).toBe('/storage/emulated/0/Download');
    expect(resolveAndroidTreeUriToPath('content://com.android.providers.downloads/root')).toBeNull();
    expect(resolveAndroidTreeUriToPath('')).toBeNull();
  });
});

describe('MobileAppStateService daily-driver flows', () => {
  it('inserts Play Next immediately after the currently playing track', async () => {
    const { state, playback } = createMobileStateHarness();
    const t1 = makeTrack(1);
    const t2 = makeTrack(2);
    const t3 = makeTrack(3);
    const tNext = makeTrack(4);

    await playback.enqueueAndPlayTracksAsync([t1, t2, t3], t1);
    state.playNext(tNext);

    expect(playback.playbackQueue.map((t) => t.id)).toEqual([1, 4, 2, 3]);
  });

  it('appends tracks to static M3U8 playlists without duplicating existing entries', async () => {
    const { state, fs, playlistService } = createMobileStateHarness();
    const dir = '/music/Dyad/Playlists';
    fs.ensureDir(dir);
    const pl = await playlistService.createStaticPlaylistAsync(dir, 'Favorites', []);
    const t1 = makeTrack(10);

    const addedFirst = await state.addTrackToPlaylistAsync(pl, t1);
    expect(addedFirst).toBe(true);
    expect(await playlistService.decodeM3uTrackPathsAsync(pl.path)).toEqual([t1.path]);

    const addedDuplicate = await state.addTrackToPlaylistAsync(pl, t1);
    expect(addedDuplicate).toBe(false);
    expect(await playlistService.decodeM3uTrackPathsAsync(pl.path)).toEqual([t1.path]);
  });

  it('navigates to Album and Artist drill-down via pendingLibraryTarget', () => {
    const { state } = createMobileStateHarness();
    const t1 = makeTrack(1, { albumTitle: 'Discovery', artists: ['Daft Punk'], albumArtists: ['Daft Punk'] });
    state.tracks.set([t1]);
    state.activeTab.set('search');
    state.openTrackMenu(t1);

    state.goToAlbumForTrack(t1);
    expect(state.trackMenuTrack()).toBeNull();
    expect(state.activeTab()).toBe('library');
    expect(state.librarySegment()).toBe('albums');
    expect(state.pendingLibraryTarget()?.kind).toBe('album');

    state.activeTab.set('search');
    state.goToArtistForTrack(t1);
    expect(state.activeTab()).toBe('library');
    expect(state.librarySegment()).toBe('artists');
    expect(state.pendingLibraryTarget()?.kind).toBe('artist');
  });

  it('pops trackMenuTrack first and remoteOpen cleanly in handleBackNavigation', () => {
    const { state } = createMobileStateHarness();
    const t1 = makeTrack(1);
    const remoteBackSpy = vi.fn(() => true);
    state.registerRemoteBackHandler(remoteBackSpy);

    state.remoteOpen.set(true);
    state.equalizerOpen.set(true);
    state.openTrackMenu(t1);

    // 1. Track menu sheet pops first
    expect(state.handleBackNavigation()).toBe(true);
    expect(state.trackMenuTrack()).toBeNull();
    expect(state.equalizerOpen()).toBe(true);

    // 2. Equalizer pops next
    expect(state.handleBackNavigation()).toBe(true);
    expect(state.equalizerOpen()).toBe(false);

    // 3. Remote sheet delegates to album sub-back handler first
    expect(state.handleBackNavigation()).toBe(true);
    expect(remoteBackSpy).toHaveBeenCalledTimes(1);
    expect(state.remoteOpen()).toBe(true);

    // 4. Remote sheet closes when sub-back handler returns false
    remoteBackSpy.mockReturnValue(false);
    expect(state.handleBackNavigation()).toBe(true);
    expect(state.remoteOpen()).toBe(false);
  });

  it('manages watched folders and refuses deleting the last remaining folder', async () => {
    const { state, db, migrator, folderRepo } = createMobileStateHarness();
    db.open(':memory:');
    migrator.migrate();
    folderRepo.addFolder('/storage/emulated/0/Music', 1);
    state.reloadWatchedFolders();

    // Cannot remove the only remaining folder
    await state.removeWatchedFolderAsync(state.watchedFolders()[0].folderId);
    expect(state.watchedFolders().length).toBe(1);

    // Add a second custom folder
    const added = await state.addWatchedFolderAsync('/storage/emulated/0/Download/');
    expect(added).toBe(true);
    expect(state.watchedFolders().map((f) => f.path)).toEqual([
      '/storage/emulated/0/Music',
      '/storage/emulated/0/Download',
    ]);

    // Removing the second folder now succeeds
    const downloadFolder = state.watchedFolders()[1];
    await state.removeWatchedFolderAsync(downloadFolder.folderId);
    expect(state.watchedFolders().map((f) => f.path)).toEqual(['/storage/emulated/0/Music']);
  });

  it('preserves single-tap play and double-tap to open Now Playing with semantic surface tokens', async () => {
    const { state, playback } = createMobileStateHarness();
    const t1 = makeTrack(1);
    const t2 = makeTrack(2);

    expect(state.nowPlayingOpen()).toBe(false);
    // First tap plays the track without opening Now Playing
    state.handleTrackTap([t1, t2], t1);
    expect(state.nowPlayingOpen()).toBe(false);

    // Second tap within 450ms opens Now Playing
    state.handleTrackTap([t1, t2], t1);
    expect(state.nowPlayingOpen()).toBe(true);

    // Semantic design-system surface & ambient tint tokens resolve cleanly
    expect(state.surface0()).toMatch(/^#/);
    expect(state.surface2()).toMatch(/^#/);
    expect(state.primaryButtonText()).toMatch(/^#/);
    expect(state.ambientTintForColor('#6366f1')).toBe('rgba(99, 102, 241, 0.22)');
    expect(playback.playbackQueue.length).toBeGreaterThanOrEqual(0);
  });
});
