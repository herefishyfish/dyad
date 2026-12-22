import { describe, expect, it } from 'vitest';
import {
  DatabaseMigrator,
  DopamineImporterService,
  FolderRepository,
  IDatabase,
  IDatabaseRunResult,
  IDatabaseStatement,
  InMemoryDatabase,
  InMemoryFileSystem,
  TrackRepository,
} from './index';

class AttachAwareTestDatabase implements IDatabase {
  private readonly inner = new InMemoryDatabase();
  private attached = false;

  constructor(
    private readonly legacyFolders: Array<{ Path: string; ShowInCollection: number }>,
    private readonly legacyTracks: Array<{
      Path: string;
      Rating: number;
      Love: number;
      PlayCount: number;
      SkipCount: number;
      DateLastPlayed: number;
    }>,
  ) {}

  open(dbPath: string): void {
    this.inner.open(dbPath);
  }
  close(): void {
    this.inner.close();
  }
  exec(sql: string): void {
    if (/DETACH DATABASE dopamine_src/i.test(sql)) {
      this.attached = false;
      return;
    }
    this.inner.exec(sql);
  }
  prepare(sql: string): IDatabaseStatement {
    return this.inner.prepare(sql);
  }
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): T[] {
    if (this.attached && /FROM\s+dopamine_src\.Folder/i.test(sql)) {
      return this.legacyFolders as unknown as T[];
    }
    if (this.attached && /FROM\s+dopamine_src\.Track/i.test(sql)) {
      return this.legacyTracks as unknown as T[];
    }
    return this.inner.query<T>(sql, params);
  }
  run(sql: string, params?: unknown[]): IDatabaseRunResult {
    if (/ATTACH DATABASE/i.test(sql)) {
      this.attached = true;
      return { changes: 0, lastInsertRowid: 0 };
    }
    return this.inner.run(sql, params);
  }
  transaction<T>(fn: () => T): T {
    return this.inner.transaction(fn);
  }
}

describe('DopamineImporterService', () => {
  it('imports folders and merges track ratings, loves, play counts, and skip counts from Dopamine.db', async () => {
    const db = new AttachAwareTestDatabase(
      [{ Path: 'D:\\Music\\Electronic', ShowInCollection: 1 }],
      [
        {
          Path: 'd:\\music\\electronic\\01-persona.flac',
          Rating: 8,
          Love: 1,
          PlayCount: 12,
          SkipCount: 2,
          DateLastPlayed: 1700000000,
        },
      ],
    );
    db.open(':memory:');
    new DatabaseMigrator(db).migrate();

    const folderRepo = new FolderRepository(db);
    const trackRepo = new TrackRepository(db);

    // Seed an indexed track in Dyad.db matching the legacy track path (different case)
    trackRepo.addTrack({
      path: 'D:\\Music\\Electronic\\01-Persona.flac',
      safePath: 'd:\\music\\electronic\\01-persona.flac',
      fileName: '01-Persona.flac',
      mimeType: 'audio/flac',
      trackTitle: 'Persona',
      artists: ';Rival Consoles;',
      artistsKey: ';rival consoles;',
      albumTitle: 'Persona',
      albumArtists: ';Rival Consoles;',
      albumKey: ';Persona;;Rival Consoles;',
      albumKey2: ';Persona;',
      albumKey3: ';D:\\Music\\Electronic;',
      genres: ';Electronic;',
      duration: 304000,
      fileSize: 32000000,
      bitRate: 960,
      sampleRate: 44100,
      trackNumber: 1,
      trackCount: 10,
      discNumber: 1,
      discCount: 1,
      year: 2018,
      rating: 0,
      newRating: 0,
      love: 0,
      playCount: 0,
      skipCount: 0,
      dateAdded: 1,
      dateFileCreated: 1,
      dateFileModified: 1,
      dateLastPlayed: 0,
      dateLastSynced: 1,
      indexingSuccess: 1,
      indexingFailureReason: '',
      needsIndexing: 0,
      needsAlbumArtworkIndexing: 0,
      hasLyrics: 0,
      composers: '',
      conductor: '',
      beatsPerMinute: 0,
      replayGainTrackGain: 0,
      replayGainTrackPeak: 0,
      replayGainAlbumGain: 0,
      replayGainAlbumPeak: 0,
    });

    const fs = new InMemoryFileSystem();
    fs.writeText('C:\\Users\\Test\\AppData\\Roaming\\Dopamine\\Dopamine.db', 'sqlite');

    const importer = new DopamineImporterService(db, folderRepo, trackRepo, undefined, fs);
    const res = await importer.importFromDopamineDbAsync(
      'C:\\Users\\Test\\AppData\\Roaming\\Dopamine\\Dopamine.db',
      { triggerIndexing: false },
    );

    expect(res.foldersImported).toBe(1);
    expect(res.tracksMatched).toBe(1);
    expect(res.tracksUpdated).toBe(1);
    expect(folderRepo.getFolders().map((f) => f.path)).toEqual(['D:\\Music\\Electronic']);

    const updated = trackRepo.getAllTracks()[0];
    expect(updated.rating).toBe(8);
    expect(updated.love).toBe(1);
    expect(updated.playCount).toBe(12);
    expect(updated.skipCount).toBe(2);
    expect(updated.dateLastPlayed).toBe(1700000000);
  });
});
