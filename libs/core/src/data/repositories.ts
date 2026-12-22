import { Inject, Injectable } from '@angular/core';
import { DYAD_DATABASE, IDatabase } from '../adapters/platform-adapters';
import { DYAD_CONSTANTS } from '../models/constants';
import {
  AlbumArtwork,
  ArtistArtwork,
  Folder,
  FolderTrack,
  PlaylistSession,
  PlaylistSessionTrack,
  QueuedTrack,
  RemovedTrack,
  Track,
  TrackStatistic,
} from '../models/domain.models';

export class DataDelimiter {
  static toDelimitedString(values: readonly string[] | undefined): string {
    if (!values || values.length === 0) return '';
    const cleaned = values.map((v) => v.trim()).filter((v) => v.length > 0);
    if (cleaned.length === 0) return '';
    const d = DYAD_CONSTANTS.columnValueDelimiter;
    return `${d}${cleaned.join(`${d}${d}`)}${d}`;
  }

  static fromDelimitedString(delimited: string | undefined | null): string[] {
    if (!delimited) return [];
    return delimited
      .split(DYAD_CONSTANTS.columnValueDelimiter)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  }
}

export class AlbumKeyGenerator {
  static generateAlbumKey(albumTitle: string, albumArtists: readonly string[]): string {
    const title = albumTitle.trim();
    if (!title) return '';
    const items = [title, ...albumArtists.map((a) => a.trim()).filter((a) => a.length > 0)];
    return DataDelimiter.toDelimitedString(items);
  }

  static generateAlbumKey2(albumTitle: string): string {
    const title = albumTitle.trim();
    return title ? DataDelimiter.toDelimitedString([title]) : '';
  }

  static generateAlbumKey3(directoryPath: string): string {
    const dir = directoryPath.trim();
    return dir ? DataDelimiter.toDelimitedString([dir]) : '';
  }
}

function mapTrackRow(r: Record<string, unknown>): Track {
  return {
    trackId: Number(r['TrackID'] ?? 0),
    artists: String(r['Artists'] ?? ''),
    genres: String(r['Genres'] ?? ''),
    albumTitle: String(r['AlbumTitle'] ?? ''),
    albumArtists: String(r['AlbumArtists'] ?? ''),
    albumKey: String(r['AlbumKey'] ?? ''),
    albumKey2: String(r['AlbumKey2'] ?? ''),
    albumKey3: String(r['AlbumKey3'] ?? ''),
    artistsKey: String(r['ArtistsKey'] ?? ''),
    path: String(r['Path'] ?? ''),
    safePath: String(r['SafePath'] ?? ''),
    fileName: String(r['FileName'] ?? ''),
    mimeType: String(r['MimeType'] ?? ''),
    fileSize: Number(r['FileSize'] ?? 0),
    bitRate: Number(r['BitRate'] ?? 0),
    sampleRate: Number(r['SampleRate'] ?? 0),
    trackTitle: String(r['TrackTitle'] ?? ''),
    trackNumber: Number(r['TrackNumber'] ?? 0),
    trackCount: Number(r['TrackCount'] ?? 0),
    discNumber: Number(r['DiscNumber'] ?? 0),
    discCount: Number(r['DiscCount'] ?? 0),
    duration: Number(r['Duration'] ?? 0),
    year: Number(r['Year'] ?? 0),
    hasLyrics: Number(r['HasLyrics'] ?? 0),
    dateAdded: Number(r['DateAdded'] ?? 0),
    dateFileCreated: Number(r['DateFileCreated'] ?? 0),
    dateLastSynced: Number(r['DateLastSynced'] ?? 0),
    dateFileModified: Number(r['DateFileModified'] ?? 0),
    needsIndexing: Number(r['NeedsIndexing'] ?? 0),
    needsAlbumArtworkIndexing: Number(r['NeedsAlbumArtworkIndexing'] ?? 0),
    indexingSuccess: Number(r['IndexingSuccess'] ?? 0),
    indexingFailureReason: String(r['IndexingFailureReason'] ?? ''),
    rating: Number(r['Rating'] ?? 0),
    newRating: Number(r['NewRating'] ?? 0),
    love: Number(r['Love'] ?? 0),
    playCount: Number(r['PlayCount'] ?? 0),
    skipCount: Number(r['SkipCount'] ?? 0),
    dateLastPlayed: Number(r['DateLastPlayed'] ?? 0),
    composers: String(r['Composers'] ?? ''),
    conductor: String(r['Conductor'] ?? ''),
    beatsPerMinute: Number(r['BeatsPerMinute'] ?? 0),
    replayGainTrackGain: Number(r['ReplayGainTrackGain'] ?? 0),
    replayGainTrackPeak: Number(r['ReplayGainTrackPeak'] ?? 0),
    replayGainAlbumGain: Number(r['ReplayGainAlbumGain'] ?? 0),
    replayGainAlbumPeak: Number(r['ReplayGainAlbumPeak'] ?? 0),
  };
}

// 1. FolderRepository
@Injectable({ providedIn: 'root' })
export class FolderRepository {
  constructor(@Inject(DYAD_DATABASE) private readonly db: IDatabase) {}

  getFolders(): Folder[] {
    const rows = this.db.prepare('SELECT FolderID, Path, SafePath, ShowInCollection FROM Folder;').all();
    return rows.map((r) => ({
      folderId: Number(r['FolderID']),
      path: String(r['Path'] ?? ''),
      safePath: String(r['SafePath'] ?? ''),
      showInCollection: Number(r['ShowInCollection'] ?? 1),
    }));
  }

  getFolderByPath(folderPath: string): Folder | undefined {
    const r = this.db
      .prepare('SELECT FolderID, Path, SafePath, ShowInCollection FROM Folder WHERE SafePath = ?;')
      .get(folderPath.toLowerCase());
    if (!r) return undefined;
    return {
      folderId: Number(r['FolderID']),
      path: String(r['Path'] ?? ''),
      safePath: String(r['SafePath'] ?? ''),
      showInCollection: Number(r['ShowInCollection'] ?? 1),
    };
  }

  addFolder(folderPath: string, showInCollection = 1): Folder {
    const safePath = folderPath.toLowerCase();
    const res = this.db
      .prepare('INSERT INTO Folder (Path, SafePath, ShowInCollection) VALUES (?, ?, ?);')
      .run(folderPath, safePath, showInCollection);
    return { folderId: res.lastInsertRowid, path: folderPath, safePath, showInCollection };
  }

  deleteFolder(folderId: number): void {
    this.db.prepare('DELETE FROM Folder WHERE FolderID = ?;').run(folderId);
  }

  setFolderShowInCollection(folderId: number, showInCollection: number): void {
    this.db.prepare('UPDATE Folder SET ShowInCollection = ? WHERE FolderID = ?;').run(showInCollection, folderId);
  }

  setAllFoldersShowInCollection(showInCollection: number): void {
    this.db.prepare('UPDATE Folder SET ShowInCollection = ?;').run(showInCollection);
  }
}

// 2. TrackRepository
@Injectable({ providedIn: 'root' })
export class TrackRepository {
  constructor(@Inject(DYAD_DATABASE) private readonly db: IDatabase) {}

  getAllTracks(): Track[] {
    return this.db.prepare('SELECT * FROM Track;').all().map(mapTrackRow);
  }

  getVisibleTracks(): Track[] {
    const rows = this.db
      .prepare(
        `SELECT t.* FROM Track t
         INNER JOIN FolderTrack ft ON t.TrackID = ft.TrackID
         INNER JOIN Folder f ON ft.FolderID = f.FolderID
         WHERE f.ShowInCollection = 1 AND t.IndexingSuccess = 1;`
      )
      .all();
    return rows.map(mapTrackRow);
  }

  getTrackById(trackId: number): Track | undefined {
    const r = this.db.prepare('SELECT * FROM Track WHERE TrackID = ?;').get(trackId);
    return r ? mapTrackRow(r) : undefined;
  }

  getTrackByPath(filePath: string): Track | undefined {
    const r = this.db.prepare('SELECT * FROM Track WHERE SafePath = ?;').get(filePath.toLowerCase());
    return r ? mapTrackRow(r) : undefined;
  }

  getTracksByPaths(filePaths: readonly string[]): Track[] {
    if (filePaths.length === 0) return [];
    const safePaths = filePaths.map((p) => p.toLowerCase());
    const placeholders = safePaths.map(() => '?').join(', ');
    return this.db
      .prepare(`SELECT * FROM Track WHERE SafePath IN (${placeholders});`)
      .all(...safePaths)
      .map(mapTrackRow);
  }

  getTracksWithWhereClause(whereClause: string): Track[] {
    if (!whereClause.trim()) return this.getVisibleTracks();
    return this.db.prepare(`SELECT * FROM Track t WHERE ${whereClause};`).all().map(mapTrackRow);
  }

  addTrack(track: Omit<Track, 'trackId'>): number {
    const res = this.db
      .prepare(
        `INSERT INTO Track (
          Artists, Genres, AlbumTitle, AlbumArtists, AlbumKey, AlbumKey2, AlbumKey3, ArtistsKey,
          Path, SafePath, FileName, MimeType, FileSize, BitRate, SampleRate,
          TrackTitle, TrackNumber, TrackCount, DiscNumber, DiscCount, Duration, Year, HasLyrics,
          DateAdded, DateFileCreated, DateLastSynced, DateFileModified,
          NeedsIndexing, NeedsAlbumArtworkIndexing, IndexingSuccess, IndexingFailureReason,
          Rating, NewRating, Love, PlayCount, SkipCount, DateLastPlayed,
          Composers, Conductor, BeatsPerMinute,
          ReplayGainTrackGain, ReplayGainTrackPeak, ReplayGainAlbumGain, ReplayGainAlbumPeak
        ) VALUES (
          ?, ?, ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?,
          ?, ?, ?, ?,
          ?, ?, ?, ?, ?, ?,
          ?, ?, ?,
          ?, ?, ?, ?
        );`
      )
      .run(
        track.artists,
        track.genres,
        track.albumTitle,
        track.albumArtists,
        track.albumKey,
        track.albumKey2,
        track.albumKey3,
        track.artistsKey,
        track.path,
        track.safePath,
        track.fileName,
        track.mimeType,
        track.fileSize,
        track.bitRate,
        track.sampleRate,
        track.trackTitle,
        track.trackNumber,
        track.trackCount,
        track.discNumber,
        track.discCount,
        track.duration,
        track.year,
        track.hasLyrics,
        track.dateAdded,
        track.dateFileCreated,
        track.dateLastSynced,
        track.dateFileModified,
        track.needsIndexing,
        track.needsAlbumArtworkIndexing,
        track.indexingSuccess,
        track.indexingFailureReason,
        track.rating,
        track.newRating,
        track.love,
        track.playCount,
        track.skipCount,
        track.dateLastPlayed,
        track.composers,
        track.conductor,
        track.beatsPerMinute,
        track.replayGainTrackGain,
        track.replayGainTrackPeak,
        track.replayGainAlbumGain,
        track.replayGainAlbumPeak
      );
    return res.lastInsertRowid;
  }

  updateTrack(track: Track): void {
    this.db
      .prepare(
        `UPDATE Track SET
          Artists = ?, Genres = ?, AlbumTitle = ?, AlbumArtists = ?,
          AlbumKey = ?, AlbumKey2 = ?, AlbumKey3 = ?, ArtistsKey = ?,
          FileName = ?, MimeType = ?, FileSize = ?, BitRate = ?, SampleRate = ?,
          TrackTitle = ?, TrackNumber = ?, TrackCount = ?, DiscNumber = ?, DiscCount = ?,
          Duration = ?, Year = ?, HasLyrics = ?, DateLastSynced = ?, DateFileModified = ?,
          NeedsIndexing = ?, NeedsAlbumArtworkIndexing = ?, IndexingSuccess = ?, IndexingFailureReason = ?,
          Rating = ?, NewRating = ?, Love = ?, PlayCount = ?, SkipCount = ?, DateLastPlayed = ?,
          Composers = ?, Conductor = ?, BeatsPerMinute = ?,
          ReplayGainTrackGain = ?, ReplayGainTrackPeak = ?, ReplayGainAlbumGain = ?, ReplayGainAlbumPeak = ?
        WHERE TrackID = ?;`
      )
      .run(
        track.artists,
        track.genres,
        track.albumTitle,
        track.albumArtists,
        track.albumKey,
        track.albumKey2,
        track.albumKey3,
        track.artistsKey,
        track.fileName,
        track.mimeType,
        track.fileSize,
        track.bitRate,
        track.sampleRate,
        track.trackTitle,
        track.trackNumber,
        track.trackCount,
        track.discNumber,
        track.discCount,
        track.duration,
        track.year,
        track.hasLyrics,
        track.dateLastSynced,
        track.dateFileModified,
        track.needsIndexing,
        track.needsAlbumArtworkIndexing,
        track.indexingSuccess,
        track.indexingFailureReason,
        track.rating,
        track.newRating,
        track.love,
        track.playCount,
        track.skipCount,
        track.dateLastPlayed,
        track.composers,
        track.conductor,
        track.beatsPerMinute,
        track.replayGainTrackGain,
        track.replayGainTrackPeak,
        track.replayGainAlbumGain,
        track.replayGainAlbumPeak,
        track.trackId
      );
  }

  updateRating(trackId: number, newRating: number): void {
    const legacyRating = Math.round(newRating / 2);
    this.db.prepare('UPDATE Track SET NewRating = ?, Rating = ? WHERE TrackID = ?;').run(newRating, legacyRating, trackId);
  }

  updateLove(trackId: number, love: number): void {
    this.db.prepare('UPDATE Track SET Love = ? WHERE TrackID = ?;').run(love, trackId);
  }

  updatePlayCountAndDateLastPlayed(trackId: number, playCount: number, dateLastPlayed: number): void {
    this.db
      .prepare('UPDATE Track SET PlayCount = ?, DateLastPlayed = ? WHERE TrackID = ?;')
      .run(playCount, dateLastPlayed, trackId);
  }

  updateSkipCount(trackId: number, skipCount: number): void {
    this.db.prepare('UPDATE Track SET SkipCount = ? WHERE TrackID = ?;').run(skipCount, trackId);
  }

  enableNeedsIndexingForAllTracks(): void {
    this.db.prepare('UPDATE Track SET NeedsIndexing = 1;').run();
  }

  enableNeedsAlbumArtworkIndexingForAllTracks(): void {
    this.db.prepare('UPDATE Track SET NeedsAlbumArtworkIndexing = 1;').run();
  }

  clearNeedsAlbumArtworkIndexingForAllTracks(): void {
    this.db.prepare('UPDATE Track SET NeedsAlbumArtworkIndexing = 0 WHERE NeedsAlbumArtworkIndexing = 1;').run();
  }

  deleteTrack(trackId: number): void {
    this.db.prepare('DELETE FROM Track WHERE TrackID = ?;').run(trackId);
  }

  getNumberOfTracks(): number {
    const r = this.db.prepare('SELECT COUNT(*) AS count FROM Track;').get<{ count: number }>();
    return Number(r?.count ?? 0);
  }
}

// 3. AlbumArtworkRepository
@Injectable({ providedIn: 'root' })
export class AlbumArtworkRepository {
  constructor(@Inject(DYAD_DATABASE) private readonly db: IDatabase) {}

  getAll(): AlbumArtwork[] {
    return this.db
      .prepare('SELECT AlbumArtworkID, AlbumKey, ArtworkID, IsManuallySet FROM AlbumArtwork;')
      .all()
      .map((r) => ({
        albumArtworkId: Number(r['AlbumArtworkID']),
        albumKey: String(r['AlbumKey'] ?? ''),
        artworkId: String(r['ArtworkID'] ?? ''),
        isManuallySet: Number(r['IsManuallySet'] ?? 0),
      }));
  }

  getByAlbumKey(albumKey: string): AlbumArtwork | undefined {
    const r = this.db
      .prepare('SELECT AlbumArtworkID, AlbumKey, ArtworkID, IsManuallySet FROM AlbumArtwork WHERE AlbumKey = ?;')
      .get(albumKey);
    if (!r) return undefined;
    return {
      albumArtworkId: Number(r['AlbumArtworkID']),
      albumKey: String(r['AlbumKey'] ?? ''),
      artworkId: String(r['ArtworkID'] ?? ''),
      isManuallySet: Number(r['IsManuallySet'] ?? 0),
    };
  }

  upsert(albumKey: string, artworkId: string, isManuallySet = 0): void {
    const existing = this.getByAlbumKey(albumKey);
    if (existing) {
      this.db
        .prepare('UPDATE AlbumArtwork SET ArtworkID = ?, IsManuallySet = ? WHERE AlbumKey = ?;')
        .run(artworkId, isManuallySet, albumKey);
    } else {
      this.db
        .prepare('INSERT INTO AlbumArtwork (AlbumKey, ArtworkID, IsManuallySet) VALUES (?, ?, ?);')
        .run(albumKey, artworkId, isManuallySet);
    }
  }

  deleteByAlbumKey(albumKey: string): void {
    this.db.prepare('DELETE FROM AlbumArtwork WHERE AlbumKey = ?;').run(albumKey);
  }

  deleteAllAutoGenerated(): void {
    this.db.prepare('DELETE FROM AlbumArtwork WHERE IsManuallySet = 0;').run();
  }
}

// 4. ArtistArtworkRepository
@Injectable({ providedIn: 'root' })
export class ArtistArtworkRepository {
  constructor(@Inject(DYAD_DATABASE) private readonly db: IDatabase) {}

  getAll(): ArtistArtwork[] {
    return this.db
      .prepare('SELECT ArtistArtworkID, Artist, ArtworkID, IsManuallySet FROM ArtistArtwork;')
      .all()
      .map((r) => ({
        artistArtworkId: Number(r['ArtistArtworkID']),
        artist: String(r['Artist'] ?? ''),
        artworkId: String(r['ArtworkID'] ?? ''),
        isManuallySet: Number(r['IsManuallySet'] ?? 0),
      }));
  }

  getByArtist(artist: string): ArtistArtwork | undefined {
    const r = this.db
      .prepare('SELECT ArtistArtworkID, Artist, ArtworkID, IsManuallySet FROM ArtistArtwork WHERE Artist = ?;')
      .get(artist);
    if (!r) return undefined;
    return {
      artistArtworkId: Number(r['ArtistArtworkID']),
      artist: String(r['Artist'] ?? ''),
      artworkId: String(r['ArtworkID'] ?? ''),
      isManuallySet: Number(r['IsManuallySet'] ?? 0),
    };
  }

  upsert(artist: string, artworkId: string, isManuallySet = 0): void {
    const existing = this.getByArtist(artist);
    if (existing) {
      this.db
        .prepare('UPDATE ArtistArtwork SET ArtworkID = ?, IsManuallySet = ? WHERE Artist = ?;')
        .run(artworkId, isManuallySet, artist);
    } else {
      this.db
        .prepare('INSERT INTO ArtistArtwork (Artist, ArtworkID, IsManuallySet) VALUES (?, ?, ?);')
        .run(artist, artworkId, isManuallySet);
    }
  }

  deleteByArtist(artist: string): void {
    this.db.prepare('DELETE FROM ArtistArtwork WHERE Artist = ?;').run(artist);
  }
}

// 5. FolderTrackRepository
@Injectable({ providedIn: 'root' })
export class FolderTrackRepository {
  constructor(@Inject(DYAD_DATABASE) private readonly db: IDatabase) {}

  addFolderTrack(folderId: number, trackId: number): number {
    const res = this.db
      .prepare('INSERT INTO FolderTrack (FolderID, TrackID) VALUES (?, ?);')
      .run(folderId, trackId);
    return res.lastInsertRowid;
  }

  getByFolderId(folderId: number): FolderTrack[] {
    return this.db
      .prepare('SELECT FolderTrackID, FolderID, TrackID FROM FolderTrack WHERE FolderID = ?;')
      .all(folderId)
      .map((r) => ({
        folderTrackId: Number(r['FolderTrackID']),
        folderId: Number(r['FolderID']),
        trackId: Number(r['TrackID']),
      }));
  }

  deleteByFolderId(folderId: number): void {
    this.db.prepare('DELETE FROM FolderTrack WHERE FolderID = ?;').run(folderId);
  }

  deleteByTrackId(trackId: number): void {
    this.db.prepare('DELETE FROM FolderTrack WHERE TrackID = ?;').run(trackId);
  }
}

// 6. RemovedTrackRepository
@Injectable({ providedIn: 'root' })
export class RemovedTrackRepository {
  constructor(@Inject(DYAD_DATABASE) private readonly db: IDatabase) {}

  getRemovedTracks(): RemovedTrack[] {
    return this.db
      .prepare('SELECT TrackID, Path, SafePath, DateRemoved FROM RemovedTrack;')
      .all()
      .map((r) => ({
        trackId: Number(r['TrackID']),
        path: String(r['Path'] ?? ''),
        safePath: String(r['SafePath'] ?? ''),
        dateRemoved: Number(r['DateRemoved'] ?? 0),
      }));
  }

  addRemovedTrack(trackId: number, path: string, dateRemoved: number): void {
    this.db
      .prepare('INSERT OR REPLACE INTO RemovedTrack (TrackID, Path, SafePath, DateRemoved) VALUES (?, ?, ?, ?);')
      .run(trackId, path, path.toLowerCase(), dateRemoved);
  }

  deleteRemovedTrackByPath(path: string): void {
    this.db.prepare('DELETE FROM RemovedTrack WHERE SafePath = ?;').run(path.toLowerCase());
  }

  clearAll(): void {
    this.db.prepare('DELETE FROM RemovedTrack;').run();
  }
}

// 7. QueuedTrackRepository
@Injectable({ providedIn: 'root' })
export class QueuedTrackRepository {
  constructor(@Inject(DYAD_DATABASE) private readonly db: IDatabase) {}

  getSavedQueuedTracks(): QueuedTrack[] {
    return this.db
      .prepare('SELECT QueuedTrackID, Path, SafePath, IsPlaying, ProgressSeconds, OrderID FROM QueuedTrack ORDER BY OrderID ASC;')
      .all()
      .map((r) => ({
        queuedTrackId: Number(r['QueuedTrackID']),
        path: String(r['Path'] ?? ''),
        safePath: String(r['SafePath'] ?? ''),
        isPlaying: Number(r['IsPlaying'] ?? 0),
        progressSeconds: Number(r['ProgressSeconds'] ?? 0),
        orderId: Number(r['OrderID'] ?? 0),
      }));
  }

  saveQueuedTracks(tracks: readonly Omit<QueuedTrack, 'queuedTrackId'>[]): void {
    this.db.transaction(() => {
      this.db.prepare('DELETE FROM QueuedTrack;').run();
      const stmt = this.db.prepare(
        'INSERT INTO QueuedTrack (Path, SafePath, IsPlaying, ProgressSeconds, OrderID) VALUES (?, ?, ?, ?, ?);'
      );
      for (const t of tracks) {
        stmt.run(t.path, t.safePath, t.isPlaying, t.progressSeconds, t.orderId);
      }
    });
  }
}

// 8. TrackStatisticRepository
@Injectable({ providedIn: 'root' })
export class TrackStatisticRepository {
  constructor(@Inject(DYAD_DATABASE) private readonly db: IDatabase) {}

  getByPath(path: string): TrackStatistic | undefined {
    const r = this.db
      .prepare(
        'SELECT TrackStatisticID, Path, SafePath, Rating, Love, PlayCount, SkipCount, DateLastPlayed FROM TrackStatistic WHERE SafePath = ?;'
      )
      .get(path.toLowerCase());
    if (!r) return undefined;
    return {
      trackStatisticId: Number(r['TrackStatisticID']),
      path: String(r['Path'] ?? ''),
      safePath: String(r['SafePath'] ?? ''),
      rating: Number(r['Rating'] ?? 0),
      love: Number(r['Love'] ?? 0),
      playCount: Number(r['PlayCount'] ?? 0),
      skipCount: Number(r['SkipCount'] ?? 0),
      dateLastPlayed: Number(r['DateLastPlayed'] ?? 0),
    };
  }

  saveStatistic(stat: Omit<TrackStatistic, 'trackStatisticId'>): void {
    const existing = this.getByPath(stat.path);
    if (existing) {
      this.db
        .prepare(
          'UPDATE TrackStatistic SET Rating = ?, Love = ?, PlayCount = ?, SkipCount = ?, DateLastPlayed = ? WHERE SafePath = ?;'
        )
        .run(stat.rating, stat.love, stat.playCount, stat.skipCount, stat.dateLastPlayed, stat.safePath);
    } else {
      this.db
        .prepare(
          'INSERT INTO TrackStatistic (Path, SafePath, Rating, Love, PlayCount, SkipCount, DateLastPlayed) VALUES (?, ?, ?, ?, ?, ?, ?);'
        )
        .run(stat.path, stat.safePath, stat.rating, stat.love, stat.playCount, stat.skipCount, stat.dateLastPlayed);
    }
  }
}

// 9. PlaylistSessionRepository
@Injectable({ providedIn: 'root' })
export class PlaylistSessionRepository {
  constructor(@Inject(DYAD_DATABASE) private readonly db: IDatabase) {}

  getSession(playlistPath: string): PlaylistSession | undefined {
    const r = this.db
      .prepare('SELECT PlaylistPath, LoopMode, IsShuffled FROM PlaylistSession WHERE PlaylistPath = ?;')
      .get(playlistPath);
    if (!r) return undefined;
    return {
      playlistPath: String(r['PlaylistPath']),
      loopMode: Number(r['LoopMode'] ?? 1),
      isShuffled: Number(r['IsShuffled'] ?? 0),
    };
  }

  getSessionTracks(playlistPath: string): PlaylistSessionTrack[] {
    return this.db
      .prepare('SELECT PlaylistPath, Path, OrderID, IsPlayed FROM PlaylistSessionTrack WHERE PlaylistPath = ? ORDER BY OrderID ASC;')
      .all(playlistPath)
      .map((r) => ({
        playlistPath: String(r['PlaylistPath']),
        path: String(r['Path']),
        orderId: Number(r['OrderID'] ?? 0),
        isPlayed: Number(r['IsPlayed'] ?? 0),
      }));
  }

  saveSession(session: PlaylistSession, tracks: readonly PlaylistSessionTrack[]): void {
    this.db.transaction(() => {
      this.db.prepare('DELETE FROM PlaylistSessionTrack WHERE PlaylistPath = ?;').run(session.playlistPath);
      this.db
        .prepare('INSERT OR REPLACE INTO PlaylistSession (PlaylistPath, LoopMode, IsShuffled) VALUES (?, ?, ?);')
        .run(session.playlistPath, session.loopMode, session.isShuffled);
      const stmt = this.db.prepare(
        'INSERT INTO PlaylistSessionTrack (PlaylistPath, Path, OrderID, IsPlayed) VALUES (?, ?, ?, ?);'
      );
      for (const t of tracks) {
        stmt.run(session.playlistPath, t.path, t.orderId, t.isPlayed);
      }
    });
  }

  deleteSession(playlistPath: string): void {
    this.db.transaction(() => {
      this.db.prepare('DELETE FROM PlaylistSessionTrack WHERE PlaylistPath = ?;').run(playlistPath);
      this.db.prepare('DELETE FROM PlaylistSession WHERE PlaylistPath = ?;').run(playlistPath);
    });
  }
}
