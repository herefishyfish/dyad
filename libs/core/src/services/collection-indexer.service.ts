import { Inject, Injectable, Optional, signal } from '@angular/core';
import { Observable, Subject } from 'rxjs';
import {
  DYAD_DATABASE,
  DYAD_FILE_SYSTEM,
  DYAD_IMAGE_SERVICE,
  DYAD_LOGGER,
  DYAD_METADATA_SERVICE,
  DYAD_SYSTEM_INTEGRATION,
  IDatabase,
  IFileSystem,
  IImageService,
  ILogger,
  IMetadataService,
  ISystemIntegration,
  TrackMetadata,
} from '../adapters/platform-adapters';
import { MemoryLogger } from '../adapters/in-memory-adapters';
import {
  AlbumArtworkRepository,
  AlbumKeyGenerator,
  DataDelimiter,
  FolderRepository,
  FolderTrackRepository,
  RemovedTrackRepository,
  TrackRepository,
} from '../data/repositories';
import { DYAD_CONSTANTS, EXTERNAL_COVER_ART_PATTERNS, FILE_FORMATS } from '../models/constants';
import { IndexingProgress, Track } from '../models/domain.models';
import { SettingsService } from '../settings/settings.service';
import { FormatHelper } from '../utils/format-helper';

export interface IndexingSummary {
  addedCount: number;
  updatedCount: number;
  removedCount: number;
  artworkIndexedCount: number;
}

const TRACK_BATCH_SIZE = 64;
const ARTWORK_BATCH_SIZE = 8;

@Injectable({ providedIn: 'root' })
export class CollectionIndexer {
  private readonly logger: ILogger;
  private readonly progressSubject = new Subject<IndexingProgress>();
  private readonly finishedSubject = new Subject<IndexingSummary>();
  private readonly isIndexingSignal = signal<boolean>(false);

  readonly isIndexing = this.isIndexingSignal.asReadonly();
  readonly progress$: Observable<IndexingProgress> = this.progressSubject.asObservable();
  readonly indexingFinished$: Observable<IndexingSummary> = this.finishedSubject.asObservable();

  constructor(
    private readonly folderRepository: FolderRepository,
    private readonly trackRepository: TrackRepository,
    private readonly folderTrackRepository: FolderTrackRepository,
    private readonly removedTrackRepository: RemovedTrackRepository,
    private readonly albumArtworkRepository: AlbumArtworkRepository,
    private readonly settings: SettingsService,
    @Inject(DYAD_FILE_SYSTEM) private readonly fs: IFileSystem,
    @Inject(DYAD_METADATA_SERVICE) private readonly metadataService: IMetadataService,
    @Optional() @Inject(DYAD_IMAGE_SERVICE) private readonly imageService?: IImageService,
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
    @Optional() @Inject(DYAD_LOGGER) logger?: ILogger,
    @Optional() @Inject(DYAD_DATABASE) private readonly db?: IDatabase
  ) {
    this.logger = logger ?? new MemoryLogger();
  }

  private runInTransaction<T>(fn: () => T): T {
    if (this.db) {
      return this.db.transaction(fn);
    }
    return fn();
  }

  private yieldToEventLoop(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }

  async indexCollectionAsync(forceReindexAll = false): Promise<IndexingSummary> {
    if (this.isIndexingSignal()) {
      return { addedCount: 0, updatedCount: 0, removedCount: 0, artworkIndexedCount: 0 };
    }

    this.isIndexingSignal.set(true);
    const startMs = Date.now();
    const summary: IndexingSummary = { addedCount: 0, updatedCount: 0, removedCount: 0, artworkIndexedCount: 0 };

    try {
      this.emitProgress({ phase: 'refreshing', percentage: 0, currentCount: 0, totalCount: 0 });
      if (forceReindexAll) {
        this.trackRepository.enableNeedsIndexingForAllTracks();
      }

      const folders = this.folderRepository.getFolders();
      const skipRemoved = this.settings.get('skipRemovedFilesDuringRefresh');
      const removedSafePaths = new Set(
        skipRemoved ? this.removedTrackRepository.getRemovedTracks().map((r) => r.safePath) : []
      );

      // 1. Discover files across watched folders
      const discovered = new Map<string, { path: string; folderId: number }>();
      for (const folder of folders) {
        if (!this.fs.exists(folder.path)) continue;
        const walk = await this.fs.walkDirectoryAsync(folder.path, FILE_FORMATS.audioExtensions);
        for (const filePath of walk.filePaths) {
          const safe = filePath.toLowerCase();
          if (removedSafePaths.has(safe)) continue;
          if (!discovered.has(safe)) {
            discovered.set(safe, { path: filePath, folderId: folder.folderId });
          }
        }
      }

      this.logger.info(
        `Discovered ${discovered.size} audio file(s) across ${folders.length} folder(s) in ${Date.now() - startMs} ms.`,
        'CollectionIndexer',
        'indexCollectionAsync'
      );

      // 2. Remove tracks no longer present on disk or outside watched folders
      const existingTracks = this.trackRepository.getAllTracks();
      const existingBySafePath = new Map<string, Track>();
      const tracksToRemove: Track[] = [];
      for (const track of existingTracks) {
        existingBySafePath.set(track.safePath, track);
        if (!discovered.has(track.safePath) || !this.fs.exists(track.path)) {
          tracksToRemove.push(track);
        }
      }

      if (tracksToRemove.length > 0) {
        this.runInTransaction(() => {
          for (const t of tracksToRemove) {
            this.folderTrackRepository.deleteByTrackId(t.trackId);
            this.trackRepository.deleteTrack(t.trackId);
            summary.removedCount += 1;
          }
        });
        this.emitProgress({
          phase: 'removing-tracks',
          percentage: 100,
          currentCount: tracksToRemove.length,
          totalCount: tracksToRemove.length,
        });
      }

      // 3. Add new tracks & update modified / flagged tracks
      const discoveredList = Array.from(discovered.values());
      const toAdd: Array<{ path: string; folderId: number }> = [];
      const toUpdate: Array<{ track: Track; path: string }> = [];

      for (const item of discoveredList) {
        const existing = existingBySafePath.get(item.path.toLowerCase());
        if (!existing) {
          toAdd.push(item);
        } else {
          const stat = this.fs.stat(item.path);
          if (existing.needsIndexing === 1 || stat.modifiedTicks > existing.dateFileModified) {
            toUpdate.push({ track: existing, path: item.path });
          }
        }
      }

      let failedAddCount = 0;
      let lastLoggedAdd = 0;
      for (let batchStart = 0; batchStart < toAdd.length; batchStart += TRACK_BATCH_SIZE) {
        const batch = toAdd.slice(batchStart, batchStart + TRACK_BATCH_SIZE);
        const built = await Promise.all(
          batch.map(async (item) => {
            try {
              const trackEntity = await this.buildTrackEntityAsync(item.path);
              return { item, trackEntity, err: undefined as unknown };
            } catch (err) {
              return { item, trackEntity: undefined, err };
            }
          })
        );

        this.runInTransaction(() => {
          for (const entry of built) {
            if (entry.trackEntity) {
              try {
                const trackId = this.trackRepository.addTrack(entry.trackEntity);
                this.folderTrackRepository.addFolderTrack(entry.item.folderId, trackId);
                summary.addedCount += 1;
              } catch (err) {
                failedAddCount += 1;
                if (failedAddCount <= 25) {
                  this.logger.error(err, `Failed persisting track ${entry.item.path}`, 'CollectionIndexer', 'indexCollectionAsync');
                }
              }
            } else if (entry.err) {
              failedAddCount += 1;
              if (failedAddCount <= 25) {
                this.logger.error(entry.err, `Failed adding track ${entry.item.path}`, 'CollectionIndexer', 'indexCollectionAsync');
              }
            }
          }
        });

        const processed = Math.min(batchStart + batch.length, toAdd.length);
        this.emitProgress({
          phase: 'adding-tracks',
          percentage: Math.round((processed / toAdd.length) * 100),
          currentCount: processed,
          totalCount: toAdd.length,
        });

        if (processed - lastLoggedAdd >= 1000 || processed === toAdd.length) {
          lastLoggedAdd = processed;
          this.logger.info(
            `Indexed ${processed}/${toAdd.length} tracks (+${summary.addedCount} added, ${failedAddCount} skipped/failed) in ${Date.now() - startMs} ms.`,
            'CollectionIndexer',
            'indexCollectionAsync'
          );
        }

        if (processed < toAdd.length) {
          await this.yieldToEventLoop();
        }
      }

      for (let batchStart = 0; batchStart < toUpdate.length; batchStart += TRACK_BATCH_SIZE) {
        const batch = toUpdate.slice(batchStart, batchStart + TRACK_BATCH_SIZE);
        const built = await Promise.all(
          batch.map(async ({ track, path }) => {
            try {
              const updated = await this.buildTrackEntityAsync(path, track);
              return { track, path, updated, err: undefined as unknown };
            } catch (err) {
              return { track, path, updated: undefined, err };
            }
          })
        );

        this.runInTransaction(() => {
          for (const entry of built) {
            if (entry.updated) {
              try {
                this.trackRepository.updateTrack({ ...entry.updated, trackId: entry.track.trackId });
                summary.updatedCount += 1;
              } catch (err) {
                this.logger.error(err, `Failed persisting updated track ${entry.path}`, 'CollectionIndexer', 'indexCollectionAsync');
              }
            } else if (entry.err) {
              this.logger.error(entry.err, `Failed updating track ${entry.path}`, 'CollectionIndexer', 'indexCollectionAsync');
            }
          }
        });

        const processed = Math.min(batchStart + batch.length, toUpdate.length);
        this.emitProgress({
          phase: 'updating-tracks',
          percentage: Math.round((processed / toUpdate.length) * 100),
          currentCount: processed,
          totalCount: toUpdate.length,
        });

        if (processed < toUpdate.length) {
          await this.yieldToEventLoop();
        }
      }

      // 4. Index missing album artwork
      const artStartMs = Date.now();
      summary.artworkIndexedCount = await this.indexMissingAlbumArtworkAsync();

      const totalMs = Date.now() - startMs;
      this.logger.info(
        `Collection indexing complete in ${totalMs} ms (artwork pass ${Date.now() - artStartMs} ms): +${summary.addedCount} added, ${summary.updatedCount} updated, -${summary.removedCount} removed, ${summary.artworkIndexedCount} covers indexed.`,
        'CollectionIndexer',
        'indexCollectionAsync'
      );

      this.emitProgress({ phase: 'done', percentage: 100, currentCount: 0, totalCount: 0 });
      this.finishedSubject.next(summary);
      return summary;
    } finally {
      this.isIndexingSignal.set(false);
    }
  }

  private async buildTrackEntityAsync(filePath: string, existing?: Track): Promise<Omit<Track, 'trackId'>> {
    const stat = this.fs.stat(filePath);
    const meta: TrackMetadata = await this.metadataService.readMetadataAsync(filePath, { skipPicture: true });
    const nowTicks = FormatHelper.dateToTicks(Date.now());
    const dirPath = this.fs.getDirectoryPath(filePath);
    const albumArtists = meta.albumArtists.length > 0 ? meta.albumArtists : meta.artists;
    const albumKey = AlbumKeyGenerator.generateAlbumKey(meta.album, albumArtists);
    const albumKey2 = AlbumKeyGenerator.generateAlbumKey2(meta.album);
    const albumKey3 = AlbumKeyGenerator.generateAlbumKey3(dirPath);
    const artistsKey = DataDelimiter.toDelimitedString(meta.artists);

    return {
      artists: DataDelimiter.toDelimitedString(meta.artists),
      genres: DataDelimiter.toDelimitedString(meta.genres),
      albumTitle: meta.album,
      albumArtists: DataDelimiter.toDelimitedString(meta.albumArtists),
      albumKey,
      albumKey2,
      albumKey3,
      artistsKey,
      path: filePath,
      safePath: filePath.toLowerCase(),
      fileName: this.fs.getFileName(filePath),
      mimeType: meta.mimeType,
      fileSize: stat.size,
      bitRate: meta.bitRate,
      sampleRate: meta.sampleRate,
      trackTitle: meta.title || this.fs.getFileNameWithoutExtension(filePath),
      trackNumber: meta.trackNumber,
      trackCount: meta.trackCount,
      discNumber: meta.discNumber,
      discCount: meta.discCount,
      duration: meta.durationInMilliseconds,
      year: meta.year,
      hasLyrics: meta.lyrics.trim().length > 0 ? 1 : 0,
      dateAdded: existing?.dateAdded ?? nowTicks,
      dateFileCreated: stat.createdTicks,
      dateLastSynced: nowTicks,
      dateFileModified: stat.modifiedTicks,
      needsIndexing: 0,
      needsAlbumArtworkIndexing: 1,
      indexingSuccess: 1,
      indexingFailureReason: '',
      rating: existing?.rating ?? Math.round(meta.rating / 2),
      newRating: existing?.newRating ?? meta.rating,
      love: existing?.love ?? 0,
      playCount: existing?.playCount ?? 0,
      skipCount: existing?.skipCount ?? 0,
      dateLastPlayed: existing?.dateLastPlayed ?? 0,
      composers: DataDelimiter.toDelimitedString(meta.composers),
      conductor: meta.conductor,
      beatsPerMinute: meta.beatsPerMinute,
      replayGainTrackGain: meta.replayGainTrackGain,
      replayGainTrackPeak: meta.replayGainTrackPeak,
      replayGainAlbumGain: meta.replayGainAlbumGain,
      replayGainAlbumPeak: meta.replayGainAlbumPeak,
    };
  }

  private async indexMissingAlbumArtworkAsync(): Promise<number> {
    if (!this.imageService || !this.system) return 0;
    const tracks = this.trackRepository.getAllTracks().filter((t) => t.needsAlbumArtworkIndexing === 1);
    if (tracks.length === 0) return 0;

    const coverDir = this.fs.combinePath([this.system.getApplicationDataDirectory(), 'Cache', 'CoverArt']);
    this.fs.ensureDir(coverDir);

    // Group candidate track paths by unique album key (up to 3 fallback candidates per album)
    const candidatesByKey = new Map<string, string[]>();
    for (const track of tracks) {
      const key = this.getActiveAlbumKey(track);
      if (!key) continue;
      let list = candidatesByKey.get(key);
      if (!list) {
        list = [track.path];
        candidatesByKey.set(key, list);
      } else if (list.length < 3) {
        list.push(track.path);
      }
    }

    const keysToProcess: Array<{ key: string; paths: string[] }> = [];
    for (const [key, paths] of candidatesByKey.entries()) {
      const existingArt = this.albumArtworkRepository.getByAlbumKey(key);
      if (!existingArt || existingArt.isManuallySet === 0) {
        keysToProcess.push({ key, paths });
      }
    }

    let indexedCount = 0;
    const totalAlbums = keysToProcess.length;

    for (let batchStart = 0; batchStart < totalAlbums; batchStart += ARTWORK_BATCH_SIZE) {
      const batch = keysToProcess.slice(batchStart, batchStart + ARTWORK_BATCH_SIZE);
      const results = await Promise.all(
        batch.map(async ({ key, paths }) => {
          for (const trackPath of paths) {
            try {
              const artworkId = await this.extractAndCacheCoverAsync(trackPath, coverDir);
              if (artworkId) {
                return { key, artworkId };
              }
            } catch {
              // try next candidate track in album
            }
          }
          return { key, artworkId: undefined as string | undefined };
        })
      );

      this.runInTransaction(() => {
        for (const r of results) {
          if (r.artworkId) {
            this.albumArtworkRepository.upsert(r.key, r.artworkId, 0);
            indexedCount += 1;
          }
        }
      });

      const processed = Math.min(batchStart + batch.length, totalAlbums);
      this.emitProgress({
        phase: 'updating-album-artwork',
        percentage: Math.round((processed / totalAlbums) * 100),
        currentCount: processed,
        totalCount: totalAlbums,
      });

      if (processed < totalAlbums) {
        await this.yieldToEventLoop();
      }
    }

    this.trackRepository.clearNeedsAlbumArtworkIndexingForAllTracks();
    return indexedCount;
  }

  private async extractAndCacheCoverAsync(trackPath: string, coverDir: string): Promise<string | undefined> {
    if (!this.imageService) return undefined;
    const artworkId = `album-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    const destPath = this.fs.combinePath([coverDir, `${artworkId}.jpg`]);

    // 1. Embedded artwork
    try {
      const meta = await this.metadataService.readMetadataAsync(trackPath, { skipPicture: false });
      if (meta.picture && meta.picture.byteLength > 0) {
        await this.imageService.resizeToJpegFileAsync(
          meta.picture,
          destPath,
          DYAD_CONSTANTS.cachedArtworkMaximumSize,
          DYAD_CONSTANTS.cachedArtworkJpegQuality
        );
        return artworkId;
      }
    } catch {
      // fall through to external artwork
    }

    // 2. External sidecar artwork in track directory (case-insensitive match for Folder.jpg / Cover.jpg on Linux/Android)
    const dir = this.fs.getDirectoryPath(trackPath);
    const stem = this.fs.getFileNameWithoutExtension(trackPath);
    const wantedNames = EXTERNAL_COVER_ART_PATTERNS.map((p) => p.replace('%filename%', stem).toLowerCase());
    let candidatePath: string | undefined;

    for (const pattern of EXTERNAL_COVER_ART_PATTERNS) {
      const candidateName = pattern.replace('%filename%', stem);
      const exactPath = this.fs.combinePath([dir, candidateName]);
      if (this.fs.exists(exactPath)) {
        candidatePath = exactPath;
        break;
      }
    }

    if (!candidatePath) {
      try {
        const dirFiles = this.fs.getFilesInDirectory(dir, true);
        const byLower = new Map<string, string>();
        for (const f of dirFiles) {
          byLower.set(this.fs.getFileName(f).toLowerCase(), f);
        }
        for (const wanted of wantedNames) {
          const matched = byLower.get(wanted);
          if (matched) {
            candidatePath = matched;
            break;
          }
        }
      } catch {
        // ignore directory read errors
      }
    }

    if (candidatePath) {
      await this.imageService.resizeFileToJpegFileAsync(
        candidatePath,
        destPath,
        DYAD_CONSTANTS.cachedArtworkMaximumSize,
        DYAD_CONSTANTS.cachedArtworkJpegQuality
      );
      return artworkId;
    }

    return undefined;
  }

  private getActiveAlbumKey(track: Track): string {
    const idx = this.settings.albumKeyIndex;
    if (idx === '3') return track.albumKey3;
    if (idx === '2') return track.albumKey2;
    return track.albumKey;
  }

  private emitProgress(progress: IndexingProgress): void {
    this.progressSubject.next(progress);
  }
}
