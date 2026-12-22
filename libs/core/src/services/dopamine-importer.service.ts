import { Inject, Injectable, Optional } from '@angular/core';
import {
  DYAD_DATABASE,
  DYAD_FILE_SYSTEM,
  DYAD_LOGGER,
  IDatabase,
  IFileSystem,
  ILogger,
} from '../adapters/platform-adapters';
import { MemoryLogger } from '../adapters/in-memory-adapters';
import { FolderRepository, TrackRepository } from '../data/repositories';
import { CollectionIndexer } from './collection-indexer.service';

export interface DopamineImportResult {
  sourcePath: string;
  foldersImported: number;
  tracksMatched: number;
  tracksUpdated: number;
}

interface LegacyFolderRow {
  Path?: string;
  ShowInCollection?: number;
}

interface LegacyTrackRow {
  Path?: string;
  Rating?: number;
  Love?: number;
  PlayCount?: number;
  SkipCount?: number;
  DateLastPlayed?: number;
}

/**
 * Optional read-only importer for migrating an existing Dopamine.db SQLite library
 * (Folder paths + Track ratings, loves, play counts, skip counts, and last-played dates)
 * into Dyad.db without modifying the source Dopamine.db file.
 */
@Injectable({ providedIn: 'root' })
export class DopamineImporterService {
  private readonly logger: ILogger;

  constructor(
    @Inject(DYAD_DATABASE) private readonly db: IDatabase,
    private readonly folderRepo: FolderRepository,
    private readonly trackRepo: TrackRepository,
    @Optional() private readonly indexer?: CollectionIndexer,
    @Optional() @Inject(DYAD_FILE_SYSTEM) private readonly fs?: IFileSystem,
    @Optional() @Inject(DYAD_LOGGER) logger?: ILogger,
  ) {
    this.logger = logger ?? new MemoryLogger();
  }

  async importFromDopamineDbAsync(
    sourceDbPath: string,
    options?: { triggerIndexing?: boolean },
  ): Promise<DopamineImportResult> {
    const trimmed = (sourceDbPath ?? '').trim();
    if (!trimmed) {
      throw new Error('Select a Dopamine.db file to import.');
    }
    if (this.fs && !this.fs.exists(trimmed)) {
      throw new Error(`Database file not found: ${trimmed}`);
    }

    let legacyFolders: LegacyFolderRow[] = [];
    let legacyTracks: LegacyTrackRow[] = [];

    this.db.run('ATTACH DATABASE ? AS dopamine_src;', [trimmed]);
    try {
      try {
        legacyFolders = this.db.query<LegacyFolderRow>(
          'SELECT Path, ShowInCollection FROM dopamine_src.Folder;',
        );
      } catch {
        legacyFolders = [];
      }

      try {
        legacyTracks = this.db.query<LegacyTrackRow>(
          'SELECT Path, Rating, Love, PlayCount, SkipCount, DateLastPlayed FROM dopamine_src.Track;',
        );
      } catch {
        legacyTracks = [];
      }
    } finally {
      try {
        this.db.exec('DETACH DATABASE dopamine_src;');
      } catch {
        // Ignore if already detached
      }
    }

    let foldersImported = 0;
    for (const row of legacyFolders) {
      const folderPath = (row.Path ?? '').trim();
      if (!folderPath) continue;
      if (!this.folderRepo.getFolderByPath(folderPath)) {
        this.folderRepo.addFolder(folderPath, row.ShowInCollection === 0 ? 0 : 1);
        foldersImported++;
      }
    }

    if (options?.triggerIndexing !== false && foldersImported > 0 && this.indexer) {
      await this.indexer.indexCollectionAsync(false);
    }

    // Build lookup by normalized path so Windows case differences still match cleanly
    const trackLookup = new Map<string, LegacyTrackRow>();
    for (const row of legacyTracks) {
      const p = (row.Path ?? '').trim();
      if (!p) continue;
      const hasUserState =
        (row.Rating ?? 0) > 0 ||
        (row.Love ?? 0) !== 0 ||
        (row.PlayCount ?? 0) > 0 ||
        (row.SkipCount ?? 0) > 0 ||
        (row.DateLastPlayed ?? 0) > 0;
      if (hasUserState) {
        trackLookup.set(p.toLowerCase(), row);
      }
    }

    let tracksMatched = 0;
    let tracksUpdated = 0;
    if (trackLookup.size > 0) {
      const existingTracks = this.trackRepo.getAllTracks();
      this.db.transaction(() => {
        for (const t of existingTracks) {
          const match = trackLookup.get((t.path ?? '').toLowerCase());
          if (!match) continue;
          tracksMatched++;
          const rating = Math.max(t.rating ?? 0, Number(match.Rating ?? 0));
          const love = t.love !== 0 ? t.love : Number(match.Love ?? 0);
          const playCount = Math.max(t.playCount ?? 0, Number(match.PlayCount ?? 0));
          const skipCount = Math.max(t.skipCount ?? 0, Number(match.SkipCount ?? 0));
          const dateLastPlayed = Math.max(t.dateLastPlayed ?? 0, Number(match.DateLastPlayed ?? 0));

          if (
            rating !== t.rating ||
            love !== t.love ||
            playCount !== t.playCount ||
            skipCount !== t.skipCount ||
            dateLastPlayed !== t.dateLastPlayed
          ) {
            this.db.run(
              'UPDATE Track SET Rating = ?, NewRating = ?, Love = ?, PlayCount = ?, SkipCount = ?, DateLastPlayed = ? WHERE TrackID = ?;',
              [rating, rating, love, playCount, skipCount, dateLastPlayed, t.trackId],
            );
            tracksUpdated++;
          }
        }
      });
    }

    this.logger.info(
      `Imported Dopamine.db (${trimmed}): ${foldersImported} folder(s), ${tracksUpdated}/${tracksMatched} track(s) updated.`,
      'DopamineImporterService',
      'importFromDopamineDbAsync',
    );

    return {
      sourcePath: trimmed,
      foldersImported,
      tracksMatched,
      tracksUpdated,
    };
  }
}
