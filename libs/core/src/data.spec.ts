import { describe, expect, it } from 'vitest';
import {
  AlbumArtworkRepository,
  AlbumKeyGenerator,
  ArtistArtworkRepository,
  DATABASE_MIGRATIONS,
  DataDelimiter,
  DatabaseMigrator,
  FolderRepository,
  FolderTrackRepository,
  InMemoryDatabase,
  LATEST_DATABASE_VERSION,
  LoopMode,
  PlaylistSessionRepository,
  QueuedTrackRepository,
  RemovedTrackRepository,
  TrackRepository,
  TrackStatisticRepository,
} from './index';

describe('DatabaseMigrator & 9 Repositories', () => {
  it('applies all 14 migrations idempotently and reaches PRAGMA user_version = 14', () => {
    const db = new InMemoryDatabase();
    db.open('/appData/Dyad.db');
    const migrator = new DatabaseMigrator(db);

    expect(migrator.getDatabaseVersion()).toBe(0);
    const version = migrator.migrate();
    expect(version).toBe(LATEST_DATABASE_VERSION);
    expect(migrator.getDatabaseVersion()).toBe(14);
    expect(DATABASE_MIGRATIONS).toHaveLength(14);

    // All 10 tables exist
    for (const table of [
      'Folder', 'Track', 'AlbumArtwork', 'ArtistArtwork', 'FolderTrack',
      'RemovedTrack', 'QueuedTrack', 'TrackStatistic', 'PlaylistSession', 'PlaylistSessionTrack',
    ]) {
      expect(db.tables.has(table)).toBe(true);
    }

    // All 4 indexes exist
    for (const idx of [
      'TrackPathIndex', 'TrackSafePathIndex', 'TrackStatisticSafePathIndex', 'PlaylistSessionTrackPlaylistPathIndex',
    ]) {
      expect(db.indexes.has(idx)).toBe(true);
    }

    // Key columns added by migrations 4, 8, 9, 10, 11, 12, 13
    const trackCols = db.tables.get('Track')!.columns;
    for (const col of [
      'AlbumKey2', 'AlbumKey3', 'NewRating', 'Composers', 'Conductor', 'BeatsPerMinute',
      'ReplayGainTrackGain', 'ReplayGainTrackPeak', 'ReplayGainAlbumGain', 'ReplayGainAlbumPeak', 'ArtistsKey',
    ]) {
      expect(trackCols).toContain(col);
    }
    expect(db.tables.get('AlbumArtwork')!.columns).toContain('IsManuallySet');
    expect(db.tables.get('ArtistArtwork')!.columns).toContain('IsManuallySet');

    // Idempotent second run
    expect(migrator.migrate()).toBe(14);
  });

  it('migrates legacy Rating * 2 into NewRating in Migration8', () => {
    const db = new InMemoryDatabase();
    const migrator = new DatabaseMigrator(db);
    migrator.migrate(DATABASE_MIGRATIONS.slice(0, 7));
    expect(migrator.getDatabaseVersion()).toBe(7);

    db.prepare('INSERT INTO Track (TrackID, Path, SafePath, Rating) VALUES (?, ?, ?, ?);').run(1, '/m/a.mp3', '/m/a.mp3', 4);
    migrator.migrate();
    expect(migrator.getDatabaseVersion()).toBe(14);
    const row = db.prepare('SELECT Rating, NewRating FROM Track WHERE TrackID = ?;').get<{ Rating: number; NewRating: number }>(1);
    expect(row?.NewRating).toBe(8);
  });

  it('performs full CRUD across all 9 repositories', () => {
    const db = new InMemoryDatabase();
    new DatabaseMigrator(db).migrate();

    const folders = new FolderRepository(db);
    const tracks = new TrackRepository(db);
    const folderTracks = new FolderTrackRepository(db);
    const albumArt = new AlbumArtworkRepository(db);
    const artistArt = new ArtistArtworkRepository(db);
    const removed = new RemovedTrackRepository(db);
    const queued = new QueuedTrackRepository(db);
    const stats = new TrackStatisticRepository(db);
    const sessions = new PlaylistSessionRepository(db);

    const folder = folders.addFolder('/Music', 1);
    expect(folders.getFolders()).toHaveLength(1);
    expect(folders.getFolderByPath('/MUSIC')?.folderId).toBe(folder.folderId);

    const trackId = tracks.addTrack({
      artists: DataDelimiter.toDelimitedString(['Daft Punk']),
      genres: DataDelimiter.toDelimitedString(['Electronic']),
      albumTitle: 'Discovery',
      albumArtists: DataDelimiter.toDelimitedString(['Daft Punk']),
      albumKey: AlbumKeyGenerator.generateAlbumKey('Discovery', ['Daft Punk']),
      albumKey2: AlbumKeyGenerator.generateAlbumKey2('Discovery'),
      albumKey3: AlbumKeyGenerator.generateAlbumKey3('/Music/Discovery'),
      artistsKey: DataDelimiter.toDelimitedString(['Daft Punk']),
      path: '/Music/Discovery/01 One More Time.flac',
      safePath: '/music/discovery/01 one more time.flac',
      fileName: '01 One More Time.flac',
      mimeType: 'audio/flac',
      fileSize: 35000000,
      bitRate: 1000,
      sampleRate: 44100,
      trackTitle: 'One More Time',
      trackNumber: 1,
      trackCount: 14,
      discNumber: 1,
      discCount: 1,
      duration: 320000,
      year: 2001,
      hasLyrics: 0,
      dateAdded: 100,
      dateFileCreated: 100,
      dateLastSynced: 100,
      dateFileModified: 100,
      needsIndexing: 0,
      needsAlbumArtworkIndexing: 0,
      indexingSuccess: 1,
      indexingFailureReason: '',
      rating: 0,
      newRating: 0,
      love: 0,
      playCount: 0,
      skipCount: 0,
      dateLastPlayed: 0,
      composers: '',
      conductor: '',
      beatsPerMinute: 123,
      replayGainTrackGain: -6.5,
      replayGainTrackPeak: 0.98,
      replayGainAlbumGain: -6.2,
      replayGainAlbumPeak: 0.99,
    });
    folderTracks.addFolderTrack(folder.folderId, trackId);

    expect(tracks.getVisibleTracks()).toHaveLength(1);
    tracks.updateRating(trackId, 9);
    tracks.updateLove(trackId, 1);
    tracks.updatePlayCountAndDateLastPlayed(trackId, 5, 999);
    tracks.updateSkipCount(trackId, 2);
    const updated = tracks.getTrackById(trackId)!;
    expect(updated.newRating).toBe(9);
    expect(updated.rating).toBe(5);
    expect(updated.love).toBe(1);
    expect(updated.playCount).toBe(5);
    expect(updated.skipCount).toBe(2);

    albumArt.upsert(updated.albumKey, 'art-1', 1);
    expect(albumArt.getByAlbumKey(updated.albumKey)?.isManuallySet).toBe(1);
    albumArt.deleteAllAutoGenerated();
    expect(albumArt.getByAlbumKey(updated.albumKey)).toBeDefined();

    artistArt.upsert('Daft Punk', 'artist-art-1', 0);
    expect(artistArt.getByArtist('Daft Punk')?.artworkId).toBe('artist-art-1');

    removed.addRemovedTrack(trackId, updated.path, 500);
    expect(removed.getRemovedTracks()).toHaveLength(1);
    removed.clearAll();
    expect(removed.getRemovedTracks()).toHaveLength(0);

    queued.saveQueuedTracks([
      { path: updated.path, safePath: updated.safePath, isPlaying: 1, progressSeconds: 42, orderId: 0 },
    ]);
    expect(queued.getSavedQueuedTracks()[0]?.progressSeconds).toBe(42);

    stats.saveStatistic({
      path: updated.path,
      safePath: updated.safePath,
      rating: 9,
      love: 1,
      playCount: 5,
      skipCount: 2,
      dateLastPlayed: 999,
    });
    expect(stats.getByPath(updated.path)?.playCount).toBe(5);

    sessions.saveSession(
      { playlistPath: '/Playlists/Favs.m3u8', loopMode: LoopMode.All, isShuffled: 1 },
      [{ playlistPath: '/Playlists/Favs.m3u8', path: updated.path, orderId: 0, isPlayed: 1 }]
    );
    expect(sessions.getSession('/Playlists/Favs.m3u8')?.isShuffled).toBe(1);
    expect(sessions.getSessionTracks('/Playlists/Favs.m3u8')).toHaveLength(1);
  });
});
