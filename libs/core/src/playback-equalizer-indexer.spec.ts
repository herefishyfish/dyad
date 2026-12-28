import { describe, expect, it, vi } from 'vitest';
import {
  AlbumArtworkRepository,
  CollectionIndexer,
  DatabaseMigrator,
  DiscordPresenceService,
  EQUALIZER_MANUAL_PRESET,
  EQUALIZER_PRESETS,
  EqualizerService,
  FolderRepository,
  FolderTrackRepository,
  InMemoryDatabase,
  InMemoryFileSystem,
  InMemorySettingsStore,
  LifetimeService,
  LoopMode,
  MockAudioEngine,
  MockDesktopWindow,
  MockImageService,
  MockMetadataService,
  MockSystemIntegration,
  PlaybackService,
  PlaylistSessionRepository,
  QueuedTrackRepository,
  RatingBackupService,
  RemovedTrackRepository,
  SettingsService,
  TrackModel,
  TrackRepository,
} from './index';

function trackFixture(id: number, title: string): TrackModel {
  return {
    id,
    path: `/Music/${id}-${title}.flac`,
    fileName: `${id}-${title}.flac`,
    title,
    rawTitle: title,
    artists: ['Artist A'],
    rawFirstArtist: 'Artist A',
    albumTitle: 'Album X',
    rawAlbumTitle: 'Album X',
    albumArtists: ['Artist A'],
    albumKey: ';Album X;;Artist A;',
    albumKey2: ';Album X;',
    albumKey3: ';/Music;',
    genres: ['Ambient'],
    composers: [],
    conductor: '',
    durationInMilliseconds: 100000,
    durationInSeconds: 100,
    fileSizeInBytes: 1024,
    bitRate: 900,
    sampleRate: 44100,
    trackNumber: id,
    trackCount: 3,
    discNumber: 1,
    discCount: 1,
    year: 2025,
    beatsPerMinute: 110,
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
  };
}

describe('PlaybackService, EqualizerService & CollectionIndexer', () => {
  it('manages queue, shuffle, loop modes, >80% play/skip counters, >3s previous restart, speed & persistence', async () => {
    const db = new InMemoryDatabase();
    new DatabaseMigrator(db).migrate();
    const trackRepo = new TrackRepository(db);
    const queuedRepo = new QueuedTrackRepository(db);
    const sessionRepo = new PlaylistSessionRepository(db);

    const engine = new MockAudioEngine();
    engine.durationSeconds = 100;
    const system = new MockSystemIntegration();
    const settings = new SettingsService(new InMemorySettingsStore({ rememberPlaybackStateAfterRestart: true }));
    const playback = new PlaybackService(settings, engine, system, trackRepo, queuedRepo, sessionRepo);

    const t1 = trackFixture(1, 'Alpha');
    const t2 = trackFixture(2, 'Beta');
    const t3 = trackFixture(3, 'Gamma');

    await playback.enqueueAndPlayTracksAsync([t1, t2, t3]);
    expect(playback.currentTrack?.title).toBe('Alpha');
    expect(playback.isPlaying).toBe(true);
    expect(system.lastMediaMetadata?.title).toBe('Alpha');

    // Skip early (<80%) increments skipCount
    await playback.skipToSecondsAsync(30);
    await playback.playNextAsync();
    expect(t1.skipCount).toBe(1);
    expect(t1.playCount).toBe(0);
    expect(playback.currentTrack?.title).toBe('Beta');

    // Skip late (>80%) increments playCount
    await playback.skipToSecondsAsync(85);
    await playback.playNextAsync();
    expect(t2.playCount).toBe(1);
    expect(t2.skipCount).toBe(0);
    expect(playback.currentTrack?.title).toBe('Gamma');

    // Previous after >3s restarts current track
    await playback.skipToSecondsAsync(10);
    await playback.playPreviousAsync();
    expect(playback.currentTrack?.title).toBe('Gamma');
    expect(engine.positionSeconds).toBe(0);

    // Loop modes cycle: None -> All -> One -> None
    expect(playback.toggleLoopMode()).toBe(LoopMode.All);
    await playback.playNextAsync(); // wraps from Gamma -> Alpha
    expect(playback.currentTrack?.title).toBe('Alpha');

    expect(playback.toggleLoopMode()).toBe(LoopMode.One);
    engine.simulateTrackEnd();
    await new Promise((r) => setTimeout(r, 0));
    expect(playback.currentTrack?.title).toBe('Alpha');
    expect(t1.playCount).toBe(1);

    // Shuffle keeps current track first
    expect(playback.toggleIsShuffled()).toBe(true);
    expect(playback.playbackQueue[0].path).toBe(t1.path);

    // Speed clamping and 0.05 stepping
    playback.setPlaybackSpeed(1.23);
    expect(playback.playbackSpeed).toBe(1.25);
    playback.setPlaybackSpeed(5);
    expect(playback.playbackSpeed).toBe(3);

    // Queue persistence + graceful shutdown via LifetimeService (idempotent initialize)
    const desktopWindow = new MockDesktopWindow();
    const confirmSpy = vi.spyOn(desktopWindow, 'confirmClose');
    const discord = new DiscordPresenceService(settings, playback, system);
    const lifetime = new LifetimeService(playback, discord, desktopWindow);
    lifetime.initialize();
    lifetime.initialize();
    desktopWindow.close();
    expect(desktopWindow.closeConfirmed).toBe(true);
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(queuedRepo.getSavedQueuedTracks()).toHaveLength(3);

    // Restore queue into a fresh PlaybackService
    const engine2 = new MockAudioEngine();
    const playback2 = new PlaybackService(settings, engine2, system, trackRepo, queuedRepo, sessionRepo);
    const lookup = new Map([t1, t2, t3].map((t) => [t.path, t]));
    await playback2.restoreQueueIfNeededAsync((p) => lookup.get(p));
    expect(playback2.currentTrack?.path).toBe(t1.path);
    expect(playback2.canResume).toBe(true);
  });

  it('applies all 14 Equalizer presets, switches to manual on band edit, and syncs to audio engine', () => {
    expect(EQUALIZER_PRESETS).toHaveLength(14);
    const engine = new MockAudioEngine();
    const settings = new SettingsService(new InMemorySettingsStore());
    const eq = new EqualizerService(settings, engine);

    eq.setEnabled(true);
    expect(engine.equalizerEnabled).toBe(true);

    eq.selectPreset('rock');
    expect(eq.selectedPresetId()).toBe('rock');
    expect(engine.equalizerGains).toEqual([6, 5, 3, 1, -1, -1, 1, 3, 4, 5]);

    eq.setBandGain(0, 20); // clamps to 12
    expect(eq.selectedPresetId()).toBe(EQUALIZER_MANUAL_PRESET);
    expect(eq.gains()[0]).toBe(12);
    expect(engine.equalizerGains[0]).toBe(12);

    eq.reset();
    expect(eq.selectedPresetId()).toBe('flat');
    expect(eq.gains()).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('indexes folders, skips removed tracks, caches artwork, and backs up/restores ratings', async () => {
    const db = new InMemoryDatabase();
    new DatabaseMigrator(db).migrate();

    const folderRepo = new FolderRepository(db);
    const trackRepo = new TrackRepository(db);
    const folderTrackRepo = new FolderTrackRepository(db);
    const removedRepo = new RemovedTrackRepository(db);
    const albumArtRepo = new AlbumArtworkRepository(db);

    const fs = new InMemoryFileSystem();
    const system = new MockSystemIntegration();
    const meta = new MockMetadataService();
    const img = new MockImageService(fs);
    const settings = new SettingsService(new InMemorySettingsStore());

    folderRepo.addFolder('/Music', 1);
    fs.writeText('/Music/song1.flac', 'audio-bytes');
    fs.writeText('/Music/song2.mp3', 'audio-bytes');
    meta.setMockMetadata({
      ...(await meta.readMetadataAsync('/Music/song1.flac')),
      title: 'Song One',
      album: 'First Album',
      artists: ['Band A'],
      albumArtists: ['Band A'],
      picture: new Uint8Array([0xff, 0xd8, 0xff]),
    });

    const indexer = new CollectionIndexer(
      folderRepo,
      trackRepo,
      folderTrackRepo,
      removedRepo,
      albumArtRepo,
      settings,
      fs,
      meta,
      img,
      system
    );

    const firstRun = await indexer.indexCollectionAsync();
    expect(firstRun.addedCount).toBe(2);
    expect(firstRun.artworkIndexedCount).toBeGreaterThanOrEqual(1);
    expect(trackRepo.getVisibleTracks()).toHaveLength(2);
    expect(albumArtRepo.getAll()).toHaveLength(1);

    // Backup & restore ratings
    const s1 = trackRepo.getTrackByPath('/Music/song1.flac')!;
    trackRepo.updateRating(s1.trackId, 8);
    const backup = new RatingBackupService(trackRepo, fs, system);
    expect(backup.backupRatings()).toBe(1);
    trackRepo.updateRating(s1.trackId, 0);
    expect(backup.restoreRatings()).toBe(1);
    expect(trackRepo.getTrackById(s1.trackId)?.newRating).toBe(8);

    // Delete file from disk -> re-index removes track
    await fs.deleteFileIfExistsAsync('/Music/song2.mp3');
    const secondRun = await indexer.indexCollectionAsync();
    expect(secondRun.removedCount).toBe(1);
    expect(trackRepo.getVisibleTracks()).toHaveLength(1);
  });

  it('LifetimeService supports dispose() -> initialize() re-initialization and confirms close even if persistQueue throws', () => {
    const desktopWindow = new MockDesktopWindow();
    const persistQueue = vi.fn();
    const clearPresence = vi.fn();
    const confirmCloseSpy = vi.spyOn(desktopWindow, 'confirmClose');

    const lifetime = new LifetimeService(
      { persistQueue } as unknown as PlaybackService,
      { clearPresence } as unknown as DiscordPresenceService,
      desktopWindow,
    );

    lifetime.initialize();
    lifetime.dispose();

    // After dispose(), beforeClose$ must not fire until re-initialized.
    desktopWindow.close();
    expect(persistQueue).toHaveBeenCalledTimes(0);
    expect(confirmCloseSpy).toHaveBeenCalledTimes(0);

    // Re-initialize after dispose() must subscribe cleanly on a fresh Subscription.
    lifetime.initialize();
    desktopWindow.close();
    expect(persistQueue).toHaveBeenCalledTimes(1);
    expect(clearPresence).toHaveBeenCalledTimes(1);
    expect(confirmCloseSpy).toHaveBeenCalledTimes(1);

    // Even if persistQueue throws during close, clearPresence and confirmClose still run via finally.
    lifetime.dispose();
    persistQueue.mockImplementationOnce(() => {
      throw new Error('disk full');
    });
    lifetime.initialize();
    expect(() => desktopWindow.close()).not.toThrow();
    expect(clearPresence).toHaveBeenCalledTimes(2);
    expect(confirmCloseSpy).toHaveBeenCalledTimes(2);
  });
});
