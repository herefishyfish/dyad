import { Inject, Injectable, Optional, inject } from '@angular/core';
import {
  Album,
  AlbumArtworkRepository,
  ArtistArtworkRepository,
  DYAD_FILE_SYSTEM,
  DYAD_METADATA_SERVICE,
  DYAD_SYSTEM_INTEGRATION,
  DataDelimiter,
  IFileSystem,
  IMetadataService,
  ISystemIntegration,
  ScrobblingService,
  SettingsService,
  Track,
  TrackModel,
  TrackRepository,
  TranslatorService,
} from '@dyad/core';

export interface HighlightAlbumItem {
  readonly album: Album;
  readonly coverPath: string;
  readonly tracks: TrackModel[];
  readonly fallbackTint: string;
}

const FALLBACK_TINTS: readonly string[] = [
  '#4883e0',
  '#6260e3',
  '#f0266f',
  '#16a085',
  '#e95420',
  '#98247f',
  '#00908c',
  '#bd93f9',
  '#c9a84c',
  '#3584e4',
  '#f78f1e',
  '#e21839',
];

/**
 * Shared media/artwork/repository helper for Player feature components.
 * Resolves cached cover & artist artwork paths, maps DB Track rows into TrackModels,
 * builds the top-N most-played albums list, and persists track rating/love changes.
 */
@Injectable({ providedIn: 'root' })
export class PlayerMediaHelperService {
  constructor(
    private readonly settings: SettingsService,
    private readonly translator: TranslatorService,
    @Optional() private readonly trackRepository?: TrackRepository,
    @Optional() private readonly albumArtworkRepository?: AlbumArtworkRepository,
    @Optional() private readonly artistArtworkRepository?: ArtistArtworkRepository,
    @Optional() @Inject(DYAD_FILE_SYSTEM) private readonly fs?: IFileSystem,
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
    @Optional() @Inject(DYAD_METADATA_SERVICE) private readonly metadataService?: IMetadataService,
  ) {}

  getActiveAlbumKeyForTrack(track: Pick<TrackModel, 'albumKey' | 'albumKey2' | 'albumKey3'> | Pick<Track, 'albumKey' | 'albumKey2' | 'albumKey3'>): string {
    const idx = this.settings.albumKeyIndex;
    if (idx === '3') return track.albumKey3 || track.albumKey;
    if (idx === '2') return track.albumKey2 || track.albumKey;
    return track.albumKey || track.albumKey2 || track.albumKey3;
  }

  resolveCoverArtPathByArtworkId(artworkId: string | undefined): string {
    if (!artworkId || !this.fs || !this.system) {
      return '';
    }
    const trimmed = artworkId.trim();
    if (!trimmed) {
      return '';
    }
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('file://') || this.fs.isAbsolutePath(trimmed)) {
      return trimmed;
    }
    const coverDir = this.fs.combinePath([this.system.getApplicationDataDirectory(), 'Cache', 'CoverArt']);
    const fileName = trimmed.endsWith('.jpg') || trimmed.endsWith('.png') ? trimmed : `${trimmed}.jpg`;
    const candidate = this.fs.combinePath([coverDir, fileName]);
    return this.fs.exists(candidate) ? candidate : '';
  }

  resolveTrackCoverArtPath(track: TrackModel | undefined): string {
    if (!track) {
      return '';
    }
    if (track.artworkId) {
      const direct = this.resolveCoverArtPathByArtworkId(track.artworkId);
      if (direct) {
        return direct;
      }
    }
    if (this.albumArtworkRepository) {
      const key = this.getActiveAlbumKeyForTrack(track);
      if (key) {
        const entry = this.albumArtworkRepository.getByAlbumKey(key);
        if (entry?.artworkId) {
          return this.resolveCoverArtPathByArtworkId(entry.artworkId);
        }
      }
    }
    return '';
  }

  resolveArtistImagePath(artistName: string | undefined): string {
    const trimmed = (artistName ?? '').trim();
    if (!trimmed || !this.artistArtworkRepository || !this.fs || !this.system) {
      return '';
    }
    const entry = this.artistArtworkRepository.getByArtist(trimmed);
    if (!entry?.artworkId) {
      return '';
    }
    const artDir = this.fs.combinePath([this.system.getApplicationDataDirectory(), 'Cache', 'ArtistArt']);
    const fileName = entry.artworkId.endsWith('.jpg') || entry.artworkId.endsWith('.png')
      ? entry.artworkId
      : `${entry.artworkId}.jpg`;
    const candidate = this.fs.combinePath([artDir, fileName]);
    return this.fs.exists(candidate) ? candidate : '';
  }

  trackRowToModel(row: Track, artworkMap?: ReadonlyMap<string, string>): TrackModel {
    const artists = DataDelimiter.fromDelimitedString(row.artists);
    const albumArtists = DataDelimiter.fromDelimitedString(row.albumArtists);
    const genres = DataDelimiter.fromDelimitedString(row.genres);
    const composers = DataDelimiter.fromDelimitedString(row.composers);
    const activeAlbumKey = this.getActiveAlbumKeyForTrack(row);

    const resolvedArtworkId =
      artworkMap?.get(activeAlbumKey) ??
      (activeAlbumKey ? this.albumArtworkRepository?.getByAlbumKey(activeAlbumKey)?.artworkId : undefined);

    const rawTitle = (row.trackTitle ?? '').trim();
    const rawAlbumTitle = (row.albumTitle ?? '').trim();
    const rawFirstArtist = artists[0] ?? albumArtists[0] ?? '';
    const durationMs = Math.max(0, Number(row.duration) || 0);

    return {
      id: row.trackId,
      path: row.path,
      fileName: row.fileName,
      title: rawTitle || row.fileName || this.translator.get('unknown-title'),
      rawTitle,
      artists: artists.length > 0 ? artists : [this.translator.get('unknown-artist')],
      rawFirstArtist,
      albumTitle: rawAlbumTitle || this.translator.get('unknown-album'),
      rawAlbumTitle,
      albumArtists,
      albumKey: row.albumKey,
      albumKey2: row.albumKey2,
      albumKey3: row.albumKey3,
      genres,
      composers,
      conductor: row.conductor ?? '',
      durationInMilliseconds: durationMs,
      durationInSeconds: durationMs / 1000,
      fileSizeInBytes: Math.max(0, Number(row.fileSize) || 0),
      bitRate: Number(row.bitRate) || 0,
      sampleRate: Number(row.sampleRate) || 0,
      trackNumber: Number(row.trackNumber) || 0,
      trackCount: Number(row.trackCount) || 0,
      discNumber: Number(row.discNumber) || 0,
      discCount: Number(row.discCount) || 0,
      year: Number(row.year) || 0,
      beatsPerMinute: Number(row.beatsPerMinute) || 0,
      rating: Number(row.newRating) || 0,
      love: Number(row.love) || 0,
      playCount: Number(row.playCount) || 0,
      skipCount: Number(row.skipCount) || 0,
      dateAdded: Number(row.dateAdded) || 0,
      dateFileCreated: Number(row.dateFileCreated) || 0,
      dateLastPlayed: Number(row.dateLastPlayed) || 0,
      replayGainTrackGain: Number(row.replayGainTrackGain) || 0,
      replayGainTrackPeak: Number(row.replayGainTrackPeak) || 0,
      replayGainAlbumGain: Number(row.replayGainAlbumGain) || 0,
      replayGainAlbumPeak: Number(row.replayGainAlbumPeak) || 0,
      hasLyrics: row.hasLyrics === 1,
      artworkId: resolvedArtworkId,
    };
  }

  getAllVisibleTrackModels(): TrackModel[] {
    if (!this.trackRepository) {
      return [];
    }
    const artworkMap = this.buildArtworkMap();
    return this.trackRepository
      .getVisibleTracks()
      .map((row) => this.trackRowToModel(row, artworkMap));
  }

  getMostPlayedAlbums(limit = 12): HighlightAlbumItem[] {
    const models = this.getAllVisibleTrackModels();
    if (models.length === 0) {
      return [];
    }

    const grouped = new Map<string, TrackModel[]>();
    for (const track of models) {
      const key = this.getActiveAlbumKeyForTrack(track) || track.albumTitle || track.path;
      const bucket = grouped.get(key);
      if (bucket) {
        bucket.push(track);
      } else {
        grouped.set(key, [track]);
      }
    }

    const items: HighlightAlbumItem[] = [];
    for (const [albumKey, albumTracks] of grouped.entries()) {
      albumTracks.sort((a, b) => {
        if (a.discNumber !== b.discNumber) return a.discNumber - b.discNumber;
        if (a.trackNumber !== b.trackNumber) return a.trackNumber - b.trackNumber;
        return a.title.localeCompare(b.title);
      });

      const first = albumTracks[0];
      let totalPlays = 0;
      let latestPlayed = 0;
      let latestAdded = 0;
      let latestCreated = 0;
      let artworkId = '';

      for (const t of albumTracks) {
        totalPlays += Math.max(0, t.playCount);
        if (t.dateLastPlayed > latestPlayed) latestPlayed = t.dateLastPlayed;
        if (t.dateAdded > latestAdded) latestAdded = t.dateAdded;
        if (t.dateFileCreated > latestCreated) latestCreated = t.dateFileCreated;
        if (!artworkId && t.artworkId) artworkId = t.artworkId;
      }

      const album: Album = {
        albumKey,
        albumTitle: first.albumTitle,
        albumArtists: first.albumArtists.length > 0 ? first.albumArtists : first.artists,
        artists: first.artists,
        year: first.year,
        artworkId,
        dateAdded: latestAdded,
        dateFileCreated: latestCreated,
        dateLastPlayed: latestPlayed,
        playCount: totalPlays,
        trackCount: albumTracks.length,
      };

      const coverPath = this.resolveCoverArtPathByArtworkId(artworkId);
      items.push({
        album,
        coverPath,
        tracks: albumTracks,
        fallbackTint: this.tintForKey(albumKey),
      });
    }

    items.sort((a, b) => {
      if (b.album.playCount !== a.album.playCount) {
        return b.album.playCount - a.album.playCount;
      }
      if (b.album.dateLastPlayed !== a.album.dateLastPlayed) {
        return b.album.dateLastPlayed - a.album.dateLastPlayed;
      }
      return a.album.albumTitle.localeCompare(b.album.albumTitle);
    });

    return items.slice(0, Math.max(1, limit));
  }

  async updateTrackRatingAsync(track: TrackModel, rating: number): Promise<void> {
    const clamped = Math.max(0, Math.min(10, Math.round(rating)));
    track.rating = clamped;
    if (this.trackRepository && track.id > 0) {
      this.trackRepository.updateRating(track.id, clamped);
    }
    if (this.settings.get('saveRatingToAudioFiles') && this.metadataService && track.path) {
      try {
        await this.metadataService.writeMetadataAsync(track.path, { rating: clamped });
      } catch {
        // Ignore tag write failures on read-only media files
      }
    }
  }

  private readonly scrobbling = inject(ScrobblingService, { optional: true });

  updateTrackLove(track: TrackModel, love: number): void {
    const normalized = love > 0 ? 1 : love < 0 ? -1 : 0;
    track.love = normalized;
    if (this.trackRepository && track.id > 0) {
      this.trackRepository.updateLove(track.id, normalized);
    }
    if (this.scrobbling && normalized !== 0) {
      void this.scrobbling.sendTrackLoveAsync(track, normalized === 1);
    } else if (this.scrobbling && normalized === 0) {
      void this.scrobbling.sendTrackLoveAsync(track, false);
    }
  }

  tintForKey(key: string): string {
    let hash = 0;
    for (let i = 0; i < key.length; i++) {
      hash = (hash * 31 + key.charCodeAt(i)) | 0;
    }
    return FALLBACK_TINTS[Math.abs(hash) % FALLBACK_TINTS.length];
  }

  private buildArtworkMap(): Map<string, string> {
    const map = new Map<string, string>();
    if (!this.albumArtworkRepository) {
      return map;
    }
    for (const row of this.albumArtworkRepository.getAll()) {
      if (row.albumKey && row.artworkId) {
        map.set(row.albumKey, row.artworkId);
      }
    }
    return map;
  }
}
