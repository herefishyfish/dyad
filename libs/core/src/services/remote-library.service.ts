import { Inject, Injectable, Optional, Signal, signal } from '@angular/core';
import {
  DYAD_FILE_SYSTEM,
  DYAD_LOGGER,
  DYAD_SYSTEM_INTEGRATION,
  IFileSystem,
  ILogger,
  ISystemIntegration,
} from '../adapters/platform-adapters';
import { MemoryLogger } from '../adapters/in-memory-adapters';
import { AlbumKeyGenerator, DataDelimiter } from '../data/repositories';
import { TrackModel } from '../models/domain.models';
import { SettingsService } from '../settings/settings.service';
import { SearchHelper } from '../utils/search-helper';
import { CollectionIndexer } from './collection-indexer.service';
import { DYAD_HTTP_FETCH, FetchLike } from './lyrics.service';

export type RemoteServerType = 'dyad' | 'subsonic';

export interface RemoteServerConfig {
  type: RemoteServerType;
  url: string;
  pin?: string;
  username?: string;
  password?: string;
}

export interface RemoteServerInfo {
  name: string;
  version: string;
  type: RemoteServerType;
  trackCount: number;
  albumCount: number;
  hostName?: string;
}

export interface RemoteTrack {
  id: string;
  title: string;
  artists: string[];
  albumTitle: string;
  albumArtists: string[];
  albumKey: string;
  trackNumber: number;
  discNumber: number;
  durationInSeconds: number;
  year: number;
  fileName: string;
  artworkId: string;
  artworkUrl: string;
  streamUrl: string;
  bitRate: number;
  sampleRate: number;
}

export interface RemoteAlbum {
  albumKey: string;
  albumTitle: string;
  albumArtists: string[];
  year: number;
  trackCount: number;
  artworkId: string;
  artworkUrl: string;
  tracks: RemoteTrack[];
}

export interface RemoteSyncProgress {
  active: boolean;
  albumTitle: string;
  currentTrackTitle: string;
  completedFiles: number;
  totalFiles: number;
  error?: string;
}

const SUBSONIC_API_VERSION = '1.16.1';
const SUBSONIC_CLIENT_NAME = 'Dyad';

const WINDOWS_RESERVED_NAMES = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  'COM1',
  'COM2',
  'COM3',
  'COM4',
  'COM5',
  'COM6',
  'COM7',
  'COM8',
  'COM9',
  'LPT1',
  'LPT2',
  'LPT3',
  'LPT4',
  'LPT5',
  'LPT6',
  'LPT7',
  'LPT8',
  'LPT9',
]);

function normalizeBaseUrl(rawUrl: string): string {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed) return '';
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  return withScheme.replace(/\/+$/, '');
}

function appendQueryParam(url: string, key: string, value: string): string {
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
}

function appendPinParam(url: string, pin?: string): string {
  const trimmed = (pin ?? '').trim();
  if (!trimmed) return url;
  return appendQueryParam(url, 'pin', trimmed);
}

function normalizeStringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) => String(item ?? '').trim())
      .filter((item) => item.length > 0);
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return [];
    if (trimmed.includes(';')) {
      return DataDelimiter.fromDelimitedString(trimmed);
    }
    return [trimmed];
  }
  return [];
}

function sanitizePathSegment(input: string, fallback: string): string {
  let cleaned = (input ?? '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '')
    .replace(/^\.+/, '');

  if (!cleaned) {
    cleaned = fallback;
  }

  if (WINDOWS_RESERVED_NAMES.has(cleaned.toUpperCase())) {
    cleaned = `_${cleaned}`;
  }

  if (cleaned.length > 120) {
    cleaned = cleaned.slice(0, 120).replace(/[. ]+$/g, '') || fallback;
  }

  return cleaned;
}

function sanitizeCacheKey(input: string, fallback: string): string {
  const cleaned = (input ?? '')
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^[._-]+/, '')
    .slice(0, 96);
  return cleaned || fallback;
}

function stableNegativeTrackId(id: string): number {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const positive = (hash >>> 0) % 1_000_000_000;
  return -(positive || 1);
}

function sortTracks(tracks: RemoteTrack[]): RemoteTrack[] {
  return [...tracks].sort((a, b) => {
    if (a.discNumber !== b.discNumber) return a.discNumber - b.discNumber;
    if (a.trackNumber !== b.trackNumber) return a.trackNumber - b.trackNumber;
    return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
  });
}

function buildSubsonicUrl(
  baseUrl: string,
  endpoint: string,
  cfg: RemoteServerConfig,
  extraParams: Record<string, string> = {},
  includeJsonFormat = true
): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(extraParams)) {
    params.set(k, v);
  }
  params.set('u', (cfg.username ?? '').trim());
  params.set('p', cfg.password ?? '');
  params.set('v', SUBSONIC_API_VERSION);
  params.set('c', SUBSONIC_CLIENT_NAME);
  if (includeJsonFormat) {
    params.set('f', 'json');
  }
  return `${baseUrl}/rest/${endpoint}?${params.toString()}`;
}

interface DyadServerInfoDto {
  name?: string;
  version?: string;
  trackCount?: number;
  albumCount?: number;
  hostName?: string;
  requiresPin?: boolean;
}

interface DyadCatalogTrackDto {
  id?: string | number;
  trackId?: string | number;
  title?: string;
  trackTitle?: string;
  artists?: string[] | string;
  albumTitle?: string;
  albumArtists?: string[] | string;
  albumKey?: string;
  trackNumber?: number;
  discNumber?: number;
  durationInSeconds?: number;
  year?: number;
  fileName?: string;
  artworkId?: string;
  bitRate?: number;
  sampleRate?: number;
}

interface DyadCatalogAlbumDto {
  albumKey?: string;
  albumTitle?: string;
  albumArtists?: string[] | string;
  year?: number;
  trackCount?: number;
  artworkId?: string;
}

interface DyadCatalogDto {
  tracks?: DyadCatalogTrackDto[];
  albums?: DyadCatalogAlbumDto[];
}

interface SubsonicErrorDto {
  code?: number;
  message?: string;
}

interface SubsonicAlbumDto {
  id?: string | number;
  name?: string;
  title?: string;
  artist?: string;
  coverArt?: string;
  songCount?: number;
  year?: number;
  song?: SubsonicSongDto[] | SubsonicSongDto;
}

interface SubsonicSongDto {
  id?: string | number;
  title?: string;
  artist?: string;
  album?: string;
  albumId?: string | number;
  track?: number;
  discNumber?: number;
  duration?: number;
  year?: number;
  path?: string;
  suffix?: string;
  coverArt?: string;
  bitRate?: number;
  samplingRate?: number;
  sampleRate?: number;
}

interface SubsonicEnvelope {
  'subsonic-response'?: {
    status?: string;
    version?: string;
    type?: string;
    serverVersion?: string;
    error?: SubsonicErrorDto;
    albumList2?: {
      album?: SubsonicAlbumDto[] | SubsonicAlbumDto;
    };
    album?: SubsonicAlbumDto;
  };
}

const IDLE_SYNC_PROGRESS: RemoteSyncProgress = {
  active: false,
  albumTitle: '',
  currentTrackTitle: '',
  completedFiles: 0,
  totalFiles: 0,
};

@Injectable({ providedIn: 'root' })
export class RemoteLibraryService {
  private readonly logger: ILogger;
  private readonly httpFetch: FetchLike;

  private readonly configSignal = signal<RemoteServerConfig>({
    type: 'dyad',
    url: '',
    pin: '',
    username: '',
    password: '',
  });
  private readonly connectionStatusSignal = signal<'disconnected' | 'connecting' | 'connected' | 'error'>('disconnected');
  private readonly lastErrorSignal = signal<string>('');
  private readonly serverInfoSignal = signal<RemoteServerInfo | null>(null);
  private readonly remoteAlbumsSignal = signal<RemoteAlbum[]>([]);
  private readonly remoteTracksSignal = signal<RemoteTrack[]>([]);
  private readonly syncProgressSignal = signal<RemoteSyncProgress>({ ...IDLE_SYNC_PROGRESS });

  readonly config: Signal<RemoteServerConfig> = this.configSignal.asReadonly();
  readonly connectionStatus: Signal<'disconnected' | 'connecting' | 'connected' | 'error'> =
    this.connectionStatusSignal.asReadonly();
  readonly lastError: Signal<string> = this.lastErrorSignal.asReadonly();
  readonly serverInfo: Signal<RemoteServerInfo | null> = this.serverInfoSignal.asReadonly();
  readonly remoteAlbums: Signal<RemoteAlbum[]> = this.remoteAlbumsSignal.asReadonly();
  readonly remoteTracks: Signal<RemoteTrack[]> = this.remoteTracksSignal.asReadonly();
  readonly syncProgress: Signal<RemoteSyncProgress> = this.syncProgressSignal.asReadonly();

  constructor(
    private readonly settings: SettingsService,
    @Inject(DYAD_FILE_SYSTEM) private readonly fs: IFileSystem,
    @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system: ISystemIntegration,
    @Optional() @Inject(DYAD_HTTP_FETCH) customFetch?: FetchLike,
    @Optional() private readonly indexer?: CollectionIndexer,
    @Optional() @Inject(DYAD_LOGGER) logger?: ILogger
  ) {
    this.logger = logger ?? new MemoryLogger();
    this.httpFetch = customFetch ?? ((url, init) => fetch(url, init));
    this.loadConfigFromSettings();
  }

  saveConfig(partial: Partial<RemoteServerConfig>): void {
    const current = this.configSignal();
    const nextType: RemoteServerType =
      partial.type !== undefined
        ? partial.type === 'subsonic'
          ? 'subsonic'
          : 'dyad'
        : current.type;
    const nextUrl = partial.url !== undefined ? partial.url.trim() : current.url;
    const nextPin = partial.pin !== undefined ? partial.pin.trim() : (current.pin ?? '');
    const nextUsername = partial.username !== undefined ? partial.username.trim() : (current.username ?? '');
    const nextPassword = partial.password !== undefined ? partial.password : (current.password ?? '');

    this.settings.set('remoteServerType', nextType);
    this.settings.set('remoteServerUrl', nextUrl);
    this.settings.set('remoteServerPin', nextPin);
    this.settings.set('remoteServerUsername', nextUsername);
    this.settings.set('remoteServerPassword', nextPassword);

    this.configSignal.set({
      type: nextType,
      url: nextUrl,
      pin: nextPin,
      username: nextUsername,
      password: nextPassword,
    });
  }

  async connectAndLoadCatalogAsync(overrideConfig?: Partial<RemoteServerConfig>): Promise<boolean> {
    if (overrideConfig) {
      this.saveConfig(overrideConfig);
    }

    const cfg = this.configSignal();
    const baseUrl = normalizeBaseUrl(cfg.url);
    if (!baseUrl) {
      this.lastErrorSignal.set('Server URL is required.');
      this.connectionStatusSignal.set('error');
      return false;
    }

    this.connectionStatusSignal.set('connecting');
    this.lastErrorSignal.set('');

    try {
      if (cfg.type === 'subsonic') {
        return await this.connectSubsonicAsync(baseUrl, cfg);
      }
      return await this.connectDyadAsync(baseUrl, cfg);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(err, `Failed connecting to remote server ${baseUrl}`, 'RemoteLibraryService', 'connectAndLoadCatalogAsync');
      this.lastErrorSignal.set(message || 'Connection failed.');
      this.connectionStatusSignal.set('error');
      return false;
    }
  }

  disconnect(): void {
    this.connectionStatusSignal.set('disconnected');
    this.lastErrorSignal.set('');
    this.serverInfoSignal.set(null);
    this.remoteAlbumsSignal.set([]);
    this.remoteTracksSignal.set([]);
    this.syncProgressSignal.set({ ...IDLE_SYNC_PROGRESS });
  }

  searchRemoteAlbums(query: string): RemoteAlbum[] {
    const albums = this.remoteAlbumsSignal();
    const normalized = SearchHelper.normalize(query);
    if (!normalized) {
      return albums;
    }

    return albums.filter((album) => {
      const trackText = album.tracks
        .map((t) => `${t.title} ${t.artists.join(' ')}`)
        .join(' ');
      const haystack = `${album.albumTitle} ${album.albumArtists.join(' ')} ${album.year || ''} ${trackText}`;
      return SearchHelper.matches(haystack, normalized);
    });
  }

  async getTracksForRemoteAlbumAsync(album: RemoteAlbum): Promise<RemoteTrack[]> {
    if (album.tracks.length > 0) {
      return album.tracks;
    }

    const cfg = this.configSignal();
    if (cfg.type !== 'subsonic') {
      return album.tracks;
    }

    const baseUrl = normalizeBaseUrl(cfg.url);
    if (!baseUrl || !album.albumKey) {
      return [];
    }

    const url = buildSubsonicUrl(baseUrl, 'getAlbum.view', cfg, { id: album.albumKey }, true);
    const res = await this.httpFetch(url);
    if (!res.ok) {
      throw new Error(`Failed to fetch Subsonic album tracks (HTTP ${res.status}).`);
    }

    const json = (await res.json()) as SubsonicEnvelope;
    const sr = json?.['subsonic-response'];
    if (!sr || sr.status !== 'ok') {
      throw new Error(sr?.error?.message || 'Subsonic getAlbum request failed.');
    }

    const rawSongs = sr.album?.song;
    const songList: SubsonicSongDto[] = Array.isArray(rawSongs)
      ? rawSongs
      : rawSongs
        ? [rawSongs]
        : [];

    const mapped = sortTracks(
      songList.map((s) => {
        const id = String(s.id ?? '');
        const title = String(s.title ?? '').trim() || 'Unknown Track';
        const artists = s.artist ? [String(s.artist).trim()].filter(Boolean) : [...album.albumArtists];
        const albumTitle = String(s.album ?? album.albumTitle ?? 'Unknown Album');
        const albumArtists = album.albumArtists.length > 0 ? [...album.albumArtists] : [...artists];
        const trackNumber = Number(s.track ?? 0) || 0;
        const discNumber = Number(s.discNumber ?? 1) || 1;
        const durationInSeconds = Number(s.duration ?? 0) || 0;
        const year = Number(s.year ?? album.year ?? 0) || 0;
        const artworkId = String(s.coverArt ?? album.artworkId ?? '');
        const artworkUrl = artworkId
          ? buildSubsonicUrl(baseUrl, 'getCoverArt.view', cfg, { id: artworkId }, false)
          : album.artworkUrl;
        const streamUrl = buildSubsonicUrl(baseUrl, 'stream.view', cfg, { id }, false);

        const suffix = String(s.suffix ?? '')
          .trim()
          .replace(/^\./, '');
        let fileName = '';
        if (s.path) {
          fileName = this.fs.getFileName(String(s.path));
        }
        if (!fileName) {
          const prefix = trackNumber > 0 ? `${String(trackNumber).padStart(2, '0')} - ` : '';
          const ext = suffix || 'mp3';
          fileName = `${prefix}${sanitizePathSegment(title, id || 'track')}.${ext}`;
        }

        return {
          id,
          title,
          artists: artists.length > 0 ? artists : ['Unknown Artist'],
          albumTitle,
          albumArtists: albumArtists.length > 0 ? albumArtists : ['Unknown Artist'],
          albumKey: String(s.albumId ?? album.albumKey),
          trackNumber,
          discNumber,
          durationInSeconds,
          year,
          fileName,
          artworkId,
          artworkUrl,
          streamUrl,
          bitRate: Number(s.bitRate ?? 0) || 0,
          sampleRate: Number(s.samplingRate ?? s.sampleRate ?? 0) || 0,
        };
      })
    );

    // Update cached album list & aggregate tracks signal
    const updatedAlbums = this.remoteAlbumsSignal().map((a) =>
      a.albumKey === album.albumKey
        ? { ...a, tracks: mapped, trackCount: mapped.length || a.trackCount }
        : a
    );
    this.remoteAlbumsSignal.set(updatedAlbums);

    const existingTracks = this.remoteTracksSignal().filter((t) => t.albumKey !== album.albumKey);
    this.remoteTracksSignal.set([...existingTracks, ...mapped]);

    return mapped;
  }

  async prepareRemoteTrackForPlaybackAsync(track: RemoteTrack): Promise<TrackModel> {
    const cacheDir = this.fs.combinePath([
      this.system.getApplicationDataDirectory(),
      'Cache',
      'RemoteStream',
    ]);
    await this.fs.ensureDirAsync(cacheDir);

    const safeId = sanitizeCacheKey(track.id || track.title, 'track');
    const ext = this.resolveAudioExtension(track.fileName);
    const audioPath = this.fs.combinePath([cacheDir, `${safeId}${ext}`]);

    if (!this.hasNonEmptyFile(audioPath)) {
      const res = await this.httpFetch(track.streamUrl, {
        headers: this.buildAuthHeaders(),
      });
      if (!res.ok) {
        throw new Error(`Failed to download remote track "${track.title}" (HTTP ${res.status}).`);
      }
      const bytes = await this.readResponseBytesAsync(res);
      if (bytes.byteLength === 0) {
        throw new Error(`Remote server returned empty audio stream for "${track.title}".`);
      }
      await this.fs.writeBytesAsync(audioPath, bytes);
    }

    let artworkPath = '';
    if (track.artworkUrl) {
      const safeArtId = sanitizeCacheKey(track.artworkId || track.albumKey || safeId, `art-${safeId}`);
      const candidateArtPath = this.fs.combinePath([cacheDir, `${safeArtId}.jpg`]);
      if (this.hasNonEmptyFile(candidateArtPath)) {
        artworkPath = candidateArtPath;
      } else {
        try {
          const artRes = await this.httpFetch(track.artworkUrl, {
            headers: this.buildAuthHeaders(),
          });
          if (artRes.ok) {
            const artBytes = await this.readResponseBytesAsync(artRes);
            if (artBytes.byteLength > 0) {
              await this.fs.writeBytesAsync(candidateArtPath, artBytes);
              artworkPath = candidateArtPath;
            }
          }
        } catch (err) {
          this.logger.warn(
            `Failed caching remote artwork for "${track.title}": ${String(err)}`,
            'RemoteLibraryService',
            'prepareRemoteTrackForPlaybackAsync'
          );
        }
      }
    }

    const artists = track.artists.length > 0 ? [...track.artists] : ['Unknown Artist'];
    const albumArtists = track.albumArtists.length > 0 ? [...track.albumArtists] : [...artists];
    const albumTitle = track.albumTitle || 'Unknown Album';
    const fileSize = this.safeStatSize(audioPath);
    const durationInSeconds = Math.max(0, Number.isFinite(track.durationInSeconds) ? track.durationInSeconds : 0);

    return {
      id: stableNegativeTrackId(track.id || audioPath),
      path: audioPath,
      fileName: track.fileName || this.fs.getFileName(audioPath),
      title: track.title || this.fs.getFileNameWithoutExtension(audioPath) || 'Unknown Track',
      rawTitle: track.title || '',
      artists,
      rawFirstArtist: artists[0] ?? '',
      albumTitle,
      rawAlbumTitle: track.albumTitle || '',
      albumArtists,
      albumKey: track.albumKey || AlbumKeyGenerator.generateAlbumKey(albumTitle, albumArtists),
      albumKey2: AlbumKeyGenerator.generateAlbumKey2(albumTitle),
      albumKey3: AlbumKeyGenerator.generateAlbumKey3(cacheDir),
      genres: [],
      composers: [],
      conductor: '',
      durationInMilliseconds: Math.round(durationInSeconds * 1000),
      durationInSeconds,
      fileSizeInBytes: fileSize,
      bitRate: track.bitRate || 0,
      sampleRate: track.sampleRate || 0,
      trackNumber: track.trackNumber || 0,
      trackCount: 0,
      discNumber: track.discNumber || 1,
      discCount: 1,
      year: track.year || 0,
      beatsPerMinute: 0,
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
      artworkId: artworkPath || undefined,
    };
  }

  async syncAlbumToDeviceAsync(
    album: RemoteAlbum,
    targetMusicDir: string
  ): Promise<{ downloaded: number; skipped: number; failed: number; destDir: string }> {
    const tracks = album.tracks.length > 0 ? album.tracks : await this.getTracksForRemoteAlbumAsync(album);
    const artistFolder = sanitizePathSegment(
      album.albumArtists[0] || tracks[0]?.artists[0] || '',
      'Unknown Artist'
    );
    const albumFolder = sanitizePathSegment(album.albumTitle || '', 'Unknown Album');
    const destDir = this.fs.combinePath([targetMusicDir, 'Dyad Sync', artistFolder, albumFolder]);
    await this.fs.ensureDirAsync(destDir);

    const displayAlbumTitle = album.albumTitle || albumFolder;
    let downloaded = 0;
    let skipped = 0;
    let failed = 0;
    let completedFiles = 0;
    let lastSyncError: string | undefined;

    this.syncProgressSignal.set({
      active: true,
      albumTitle: displayAlbumTitle,
      currentTrackTitle: '',
      completedFiles: 0,
      totalFiles: tracks.length,
    });

    try {
      if (album.artworkUrl) {
        const coverPath = this.fs.combinePath([destDir, 'cover.jpg']);
        if (!this.hasNonEmptyFile(coverPath)) {
          try {
            const artRes = await this.httpFetch(album.artworkUrl, {
              headers: this.buildAuthHeaders(),
            });
            if (artRes.ok) {
              const artBytes = await this.readResponseBytesAsync(artRes);
              if (artBytes.byteLength > 0) {
                await this.fs.writeBytesAsync(coverPath, artBytes);
              }
            }
          } catch (err) {
            this.logger.warn(
              `Failed downloading cover.jpg for "${displayAlbumTitle}": ${String(err)}`,
              'RemoteLibraryService',
              'syncAlbumToDeviceAsync'
            );
          }
        }
      }

      for (const track of tracks) {
        this.syncProgressSignal.set({
          active: true,
          albumTitle: displayAlbumTitle,
          currentTrackTitle: track.title,
          completedFiles,
          totalFiles: tracks.length,
          error: lastSyncError,
        });

        const safeFileName = this.buildSafeTrackFileName(track);
        const destPath = this.fs.combinePath([destDir, safeFileName]);

        if (this.hasNonEmptyFile(destPath)) {
          skipped += 1;
        } else {
          try {
            const res = await this.httpFetch(track.streamUrl, {
              headers: this.buildAuthHeaders(),
            });
            if (!res.ok) {
              throw new Error(`HTTP ${res.status}`);
            }
            const bytes = await this.readResponseBytesAsync(res);
            if (bytes.byteLength === 0) {
              throw new Error('Empty audio payload');
            }
            await this.fs.writeBytesAsync(destPath, bytes);
            downloaded += 1;
          } catch (err) {
            failed += 1;
            lastSyncError = err instanceof Error ? err.message : String(err);
            this.logger.warn(
              `Failed syncing track "${track.title}": ${lastSyncError}`,
              'RemoteLibraryService',
              'syncAlbumToDeviceAsync'
            );
          }
        }

        completedFiles += 1;
        this.syncProgressSignal.set({
          active: true,
          albumTitle: displayAlbumTitle,
          currentTrackTitle: track.title,
          completedFiles,
          totalFiles: tracks.length,
          error: lastSyncError,
        });
      }

      if (this.indexer && downloaded > 0) {
        try {
          await this.indexer.indexCollectionAsync(false);
        } catch (err) {
          this.logger.warn(
            `Post-sync collection indexing failed: ${String(err)}`,
            'RemoteLibraryService',
            'syncAlbumToDeviceAsync'
          );
        }
      }

      return { downloaded, skipped, failed, destDir };
    } finally {
      this.syncProgressSignal.set({
        active: false,
        albumTitle: displayAlbumTitle,
        currentTrackTitle: '',
        completedFiles,
        totalFiles: tracks.length,
        error: lastSyncError,
      });
    }
  }

  private async connectDyadAsync(baseUrl: string, cfg: RemoteServerConfig): Promise<boolean> {
    const headers = this.buildAuthHeaders(cfg);
    const infoUrl = `${baseUrl}/api/v1/info`;
    const infoRes = await this.httpFetch(infoUrl, { headers });
    if (!infoRes.ok) {
      this.lastErrorSignal.set(
        infoRes.status === 401 || infoRes.status === 403
          ? 'Unauthorized: invalid or missing PIN.'
          : `Failed to reach Dyad server (HTTP ${infoRes.status}).`
      );
      this.connectionStatusSignal.set('error');
      return false;
    }

    const infoDto = (await infoRes.json()) as DyadServerInfoDto;

    const catalogUrl = appendPinParam(`${baseUrl}/api/v1/catalog`, cfg.pin);
    const catalogRes = await this.httpFetch(catalogUrl, { headers });
    if (!catalogRes.ok) {
      this.lastErrorSignal.set(
        catalogRes.status === 401 || catalogRes.status === 403
          ? 'Unauthorized: invalid or missing PIN.'
          : `Failed to load remote catalog (HTTP ${catalogRes.status}).`
      );
      this.connectionStatusSignal.set('error');
      return false;
    }

    const catalogDto = (await catalogRes.json()) as DyadCatalogDto;
    const rawTracks = Array.isArray(catalogDto?.tracks) ? catalogDto.tracks : [];
    const rawAlbums = Array.isArray(catalogDto?.albums) ? catalogDto.albums : [];

    const albumMetaByKey = new Map<string, DyadCatalogAlbumDto>();
    for (const rawAlbum of rawAlbums) {
      if (rawAlbum.albumKey) {
        albumMetaByKey.set(rawAlbum.albumKey, rawAlbum);
      }
    }

    const tracks: RemoteTrack[] = rawTracks.map((raw) => {
      const id = String(raw.id ?? raw.trackId ?? '');
      const title = String(raw.title ?? raw.trackTitle ?? raw.fileName ?? 'Unknown Track').trim() || 'Unknown Track';
      const parsedArtists = normalizeStringList(raw.artists);
      const artists = parsedArtists.length > 0 ? parsedArtists : ['Unknown Artist'];
      const albumTitle = String(raw.albumTitle ?? '').trim() || 'Unknown Album';
      const parsedAlbumArtists = normalizeStringList(raw.albumArtists);
      const albumArtists = parsedAlbumArtists.length > 0 ? parsedAlbumArtists : [...artists];
      const albumKey =
        String(raw.albumKey ?? '').trim() ||
        AlbumKeyGenerator.generateAlbumKey(albumTitle, albumArtists) ||
        albumTitle;
      const serverAlbum = albumMetaByKey.get(albumKey);
      const artworkId = String(raw.artworkId ?? serverAlbum?.artworkId ?? '').trim();
      const artworkUrl = artworkId
        ? appendPinParam(`${baseUrl}/api/v1/artwork/${encodeURIComponent(artworkId)}`, cfg.pin)
        : '';
      const streamUrl = appendPinParam(`${baseUrl}/api/v1/stream/${encodeURIComponent(id)}`, cfg.pin);
      const fileName =
        String(raw.fileName ?? '').trim() || `${sanitizePathSegment(title, id || 'track')}.mp3`;

      return {
        id,
        title,
        artists,
        albumTitle,
        albumArtists,
        albumKey,
        trackNumber: Number(raw.trackNumber ?? 0) || 0,
        discNumber: Number(raw.discNumber ?? 1) || 1,
        durationInSeconds: Number(raw.durationInSeconds ?? 0) || 0,
        year: Number(raw.year ?? 0) || 0,
        fileName,
        artworkId,
        artworkUrl,
        streamUrl,
        bitRate: Number(raw.bitRate ?? 0) || 0,
        sampleRate: Number(raw.sampleRate ?? 0) || 0,
      };
    });

    const tracksByAlbumKey = new Map<string, RemoteTrack[]>();
    for (const track of tracks) {
      let bucket = tracksByAlbumKey.get(track.albumKey);
      if (!bucket) {
        bucket = [];
        tracksByAlbumKey.set(track.albumKey, bucket);
      }
      bucket.push(track);
    }

    const albumKeys = new Set<string>([...tracksByAlbumKey.keys(), ...albumMetaByKey.keys()]);
    const albums: RemoteAlbum[] = [];

    for (const key of albumKeys) {
      const grouped = sortTracks(tracksByAlbumKey.get(key) ?? []);
      const meta = albumMetaByKey.get(key);
      const first = grouped[0];
      const albumTitle = String(meta?.albumTitle ?? first?.albumTitle ?? 'Unknown Album').trim() || 'Unknown Album';
      const metaArtists = normalizeStringList(meta?.albumArtists);
      const albumArtists =
        metaArtists.length > 0
          ? metaArtists
          : first?.albumArtists.length
            ? [...first.albumArtists]
            : ['Unknown Artist'];
      const artworkId = String(meta?.artworkId ?? grouped.find((t) => t.artworkId)?.artworkId ?? '').trim();
      const artworkUrl = artworkId
        ? appendPinParam(`${baseUrl}/api/v1/artwork/${encodeURIComponent(artworkId)}`, cfg.pin)
        : '';

      if (artworkId) {
        for (const t of grouped) {
          if (!t.artworkId) {
            t.artworkId = artworkId;
            t.artworkUrl = artworkUrl;
          }
        }
      }

      albums.push({
        albumKey: key,
        albumTitle,
        albumArtists,
        year: Number(meta?.year ?? 0) || grouped.find((t) => t.year > 0)?.year || 0,
        trackCount: grouped.length || Number(meta?.trackCount ?? 0) || 0,
        artworkId,
        artworkUrl,
        tracks: grouped,
      });
    }

    albums.sort((a, b) => a.albumTitle.localeCompare(b.albumTitle, undefined, { sensitivity: 'base' }));

    const serverInfo: RemoteServerInfo = {
      name: String(infoDto?.name ?? '').trim() || 'Dyad Desktop',
      version: String(infoDto?.version ?? '').trim() || '0.1.0',
      type: 'dyad',
      trackCount: typeof infoDto?.trackCount === 'number' ? infoDto.trackCount : tracks.length,
      albumCount: typeof infoDto?.albumCount === 'number' ? infoDto.albumCount : albums.length,
      hostName: infoDto?.hostName ? String(infoDto.hostName) : undefined,
    };

    this.serverInfoSignal.set(serverInfo);
    this.remoteTracksSignal.set(tracks);
    this.remoteAlbumsSignal.set(albums);
    this.connectionStatusSignal.set('connected');
    this.lastErrorSignal.set('');
    return true;
  }

  private async connectSubsonicAsync(baseUrl: string, cfg: RemoteServerConfig): Promise<boolean> {
    const pingUrl = buildSubsonicUrl(baseUrl, 'ping.view', cfg, {}, true);
    const pingRes = await this.httpFetch(pingUrl);
    if (!pingRes.ok) {
      this.lastErrorSignal.set(`Failed to reach Subsonic server (HTTP ${pingRes.status}).`);
      this.connectionStatusSignal.set('error');
      return false;
    }

    const pingJson = (await pingRes.json()) as SubsonicEnvelope;
    const pingSr = pingJson?.['subsonic-response'];
    if (!pingSr || pingSr.status !== 'ok') {
      this.lastErrorSignal.set(pingSr?.error?.message || 'Subsonic authentication failed.');
      this.connectionStatusSignal.set('error');
      return false;
    }

    const listUrl = buildSubsonicUrl(
      baseUrl,
      'getAlbumList2.view',
      cfg,
      { type: 'alphabeticalByName', size: '500' },
      true
    );
    const listRes = await this.httpFetch(listUrl);
    if (!listRes.ok) {
      this.lastErrorSignal.set(`Failed to load Subsonic album list (HTTP ${listRes.status}).`);
      this.connectionStatusSignal.set('error');
      return false;
    }

    const listJson = (await listRes.json()) as SubsonicEnvelope;
    const listSr = listJson?.['subsonic-response'];
    if (!listSr || listSr.status !== 'ok') {
      this.lastErrorSignal.set(listSr?.error?.message || 'Subsonic getAlbumList2 failed.');
      this.connectionStatusSignal.set('error');
      return false;
    }

    const rawAlbums = listSr.albumList2?.album;
    const albumList: SubsonicAlbumDto[] = Array.isArray(rawAlbums)
      ? rawAlbums
      : rawAlbums
        ? [rawAlbums]
        : [];

    const albums: RemoteAlbum[] = albumList.map((a) => {
      const id = String(a.id ?? '');
      const coverArtId = String(a.coverArt ?? '').trim();
      const artist = String(a.artist ?? '').trim();
      return {
        albumKey: id,
        albumTitle: String(a.name ?? a.title ?? 'Unknown Album').trim() || 'Unknown Album',
        albumArtists: artist ? [artist] : ['Unknown Artist'],
        year: Number(a.year ?? 0) || 0,
        trackCount: Number(a.songCount ?? 0) || 0,
        artworkId: coverArtId,
        artworkUrl: coverArtId
          ? buildSubsonicUrl(baseUrl, 'getCoverArt.view', cfg, { id: coverArtId }, false)
          : '',
        tracks: [],
      };
    });

    const totalTracks = albums.reduce((sum, a) => sum + a.trackCount, 0);
    const serverInfo: RemoteServerInfo = {
      name: String(pingSr.type ?? '').trim() || 'Subsonic Server',
      version: String(pingSr.serverVersion ?? pingSr.version ?? SUBSONIC_API_VERSION),
      type: 'subsonic',
      trackCount: totalTracks,
      albumCount: albums.length,
    };

    this.serverInfoSignal.set(serverInfo);
    this.remoteAlbumsSignal.set(albums);
    this.remoteTracksSignal.set([]);
    this.connectionStatusSignal.set('connected');
    this.lastErrorSignal.set('');
    return true;
  }

  private loadConfigFromSettings(): void {
    const rawType = this.settings.get('remoteServerType');
    this.configSignal.set({
      type: rawType === 'subsonic' ? 'subsonic' : 'dyad',
      url: this.settings.get('remoteServerUrl') ?? '',
      pin: this.settings.get('remoteServerPin') ?? '',
      username: this.settings.get('remoteServerUsername') ?? '',
      password: this.settings.get('remoteServerPassword') ?? '',
    });
  }

  private buildAuthHeaders(cfg: RemoteServerConfig = this.configSignal()): Record<string, string> {
    if (cfg.type === 'dyad' && cfg.pin?.trim()) {
      return { Authorization: `Bearer ${cfg.pin.trim()}` };
    }
    return {};
  }

  private resolveAudioExtension(fileName: string): string {
    const ext = this.fs.getFileExtension(fileName ?? '').toLowerCase();
    if (/^\.[a-z0-9]{2,5}$/.test(ext)) {
      return ext;
    }
    return '.mp3';
  }

  private buildSafeTrackFileName(track: RemoteTrack): string {
    const rawName = (track.fileName ?? '').trim();
    const ext = this.resolveAudioExtension(rawName);
    const rawStem = rawName ? this.fs.getFileNameWithoutExtension(this.fs.getFileName(rawName)) : '';
    const fallbackStem = `${track.trackNumber > 0 ? `${String(track.trackNumber).padStart(2, '0')} - ` : ''}${track.title || track.id || 'track'}`;
    const safeStem = sanitizePathSegment(rawStem || fallbackStem, 'track');
    return `${safeStem}${ext}`;
  }

  private hasNonEmptyFile(filePath: string): boolean {
    return this.fs.exists(filePath) && this.safeStatSize(filePath) > 0;
  }

  private safeStatSize(filePath: string): number {
    try {
      const st = this.fs.stat(filePath);
      return st.isFile ? st.size : 0;
    } catch {
      return 0;
    }
  }

  private async readResponseBytesAsync(res: Awaited<ReturnType<FetchLike>>): Promise<Uint8Array> {
    if (typeof res.arrayBuffer === 'function') {
      const buf = await res.arrayBuffer();
      return new Uint8Array(buf);
    }
    const text = await res.text();
    return new TextEncoder().encode(text);
  }
}
