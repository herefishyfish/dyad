import { Inject, Injectable, InjectionToken, Optional } from '@angular/core';
import {
  DYAD_FILE_SYSTEM,
  DYAD_LOGGER,
  DYAD_METADATA_SERVICE,
  DYAD_SYSTEM_INTEGRATION,
  IFileSystem,
  ILogger,
  IMetadataService,
  ISystemIntegration,
} from '../adapters/platform-adapters';
import { MemoryLogger } from '../adapters/in-memory-adapters';
import { LyricsModel, LyricsSourceType, SyncedLyricLine, TrackModel } from '../models/domain.models';
import { SettingsService } from '../settings/settings.service';
import { SearchHelper } from '../utils/search-helper';
import { sha256Hex } from '../utils/sha256';

interface CachedLyricsEntry {
  sourceName: string;
  text: string;
}

export class LyricsParser {
  /**
   * Parses LRC timestamps (`[mm:ss.xx]` or `[mm:ss.xxx]`, supporting multiple tags per line).
   */
  static parseLrc(lrcText: string): SyncedLyricLine[] {
    const lines: SyncedLyricLine[] = [];
    const rawLines = (lrcText ?? '').split(/\r?\n/);
    const tagRegex = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

    for (const rawLine of rawLines) {
      const timestamps: number[] = [];
      let match: RegExpExecArray | null;
      tagRegex.lastIndex = 0;
      while ((match = tagRegex.exec(rawLine)) !== null) {
        const mins = parseInt(match[1], 10);
        const secs = parseInt(match[2], 10);
        const fracRaw = match[3] ?? '0';
        const frac = fracRaw.length === 3 ? parseInt(fracRaw, 10) / 1000 : parseInt(fracRaw.padEnd(2, '0'), 10) / 100;
        timestamps.push(mins * 60 + secs + frac);
      }
      if (timestamps.length === 0) continue;
      const text = rawLine.replace(tagRegex, '').trim();
      for (const startTimeSeconds of timestamps) {
        lines.push({ startTimeSeconds, text });
      }
    }

    lines.sort((a, b) => a.startTimeSeconds - b.startTimeSeconds);
    return lines;
  }

  /**
   * Parses SubRip (.srt) subtitle format (`HH:MM:SS,mmm --> HH:MM:SS,mmm`).
   */
  static parseSrt(srtText: string): SyncedLyricLine[] {
    const blocks = (srtText ?? '').trim().split(/\r?\n\r?\n+/);
    const lines: SyncedLyricLine[] = [];
    const timeRegex = /(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})[,.](\d{3})/;

    for (const block of blocks) {
      const blockLines = block.split(/\r?\n/);
      const timeIdx = blockLines.findIndex((l) => timeRegex.test(l));
      if (timeIdx < 0) continue;
      const m = blockLines[timeIdx].match(timeRegex)!;
      const startTimeSeconds =
        parseInt(m[1], 10) * 3600 +
        parseInt(m[2], 10) * 60 +
        parseInt(m[3], 10) +
        parseInt(m[4], 10) / 1000;
      const endTimeSeconds =
        parseInt(m[5], 10) * 3600 +
        parseInt(m[6], 10) * 60 +
        parseInt(m[7], 10) +
        parseInt(m[8], 10) / 1000;
      const text = blockLines
        .slice(timeIdx + 1)
        .join('\n')
        .replace(/<[^>]+>/g, '')
        .trim();
      if (text.length > 0) {
        lines.push({ startTimeSeconds, endTimeSeconds, text });
      }
    }

    lines.sort((a, b) => a.startTimeSeconds - b.startTimeSeconds);
    return lines;
  }

  static getActiveLineIndex(lines: readonly SyncedLyricLine[], currentSeconds: number): number {
    if (lines.length === 0) return -1;
    let active = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].startTimeSeconds <= currentSeconds) {
        active = i;
      } else {
        break;
      }
    }
    return active;
  }
}

export type FetchLike = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
  json(): Promise<unknown>;
  arrayBuffer?(): Promise<ArrayBuffer>;
}>;

export const DYAD_HTTP_FETCH = new InjectionToken<FetchLike>('DYAD_HTTP_FETCH');

@Injectable({ providedIn: 'root' })
export class LyricsService {
  private readonly logger: ILogger;
  private readonly httpFetch: FetchLike;

  constructor(
    private readonly settings: SettingsService,
    @Optional() @Inject(DYAD_FILE_SYSTEM) private readonly fs?: IFileSystem,
    @Optional() @Inject(DYAD_METADATA_SERVICE) private readonly metadataService?: IMetadataService,
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
    @Optional() @Inject(DYAD_LOGGER) logger?: ILogger,
    @Optional() @Inject(DYAD_HTTP_FETCH) customFetch?: FetchLike
  ) {
    this.logger = logger ?? new MemoryLogger();
    this.httpFetch = customFetch ?? ((url, init) => fetch(url, init));
  }

  static empty(trackPath: string): LyricsModel {
    return {
      trackPath,
      sourceName: '',
      sourceType: LyricsSourceType.None,
      plainText: '',
      syncedLines: [],
    };
  }

  async getLyricsAsync(track: TrackModel): Promise<LyricsModel> {
    // 1. Rich synced lyrics (.srt then .lrc) if enabled
    if (this.settings.get('showRichLyrics') && this.fs) {
      const stemPath = this.getPathWithoutExtension(track.path);
      const srtPath = `${stemPath}.srt`;
      if (this.fs.exists(srtPath)) {
        const raw = this.fs.readText(srtPath);
        const syncedLines = LyricsParser.parseSrt(raw);
        const plainText = syncedLines.map((l) => l.text).join('\n');
        if (plainText.trim()) {
          return { trackPath: track.path, sourceName: 'SRT', sourceType: LyricsSourceType.Srt, plainText, syncedLines };
        }
      }

      const lrcPath = `${stemPath}.lrc`;
      if (this.fs.exists(lrcPath)) {
        const raw = this.fs.readText(lrcPath);
        const syncedLines = LyricsParser.parseLrc(raw);
        const plainText = syncedLines.map((l) => l.text).join('\n');
        if (plainText.trim()) {
          return { trackPath: track.path, sourceName: 'LRC', sourceType: LyricsSourceType.Lrc, plainText, syncedLines };
        }
      }
    }

    // 2. Embedded audio file lyrics
    if (this.metadataService) {
      try {
        const meta = await this.metadataService.readMetadataAsync(track.path, { skipPicture: true });
        if (meta.lyrics && meta.lyrics.trim().length > 0) {
          const syncedLines = LyricsParser.parseLrc(meta.lyrics);
          return {
            trackPath: track.path,
            sourceName: 'Embedded',
            sourceType: LyricsSourceType.Embedded,
            plainText: syncedLines.length > 0 ? syncedLines.map((l) => l.text).join('\n') : meta.lyrics.trim(),
            syncedLines,
          };
        }
      } catch (err) {
        this.logger.warn(`Could not read embedded lyrics for ${track.path}`, 'LyricsService', 'getLyricsAsync');
      }
    }

    // 3. Local JSON lyrics cache
    const cached = await this.readCachedLyricsAsync(track);
    if (cached && cached.plainText.trim().length > 0) {
      return cached;
    }

    // 4. Online fetchers (LRCLIB -> ChartLyrics -> AZLyrics)
    if (this.settings.get('downloadLyricsOnline')) {
      const online = await this.fetchOnlineLyricsAsync(track);
      if (online && online.plainText.trim().length > 0) {
        await this.saveCachedLyricsAsync(track, online);
        return online;
      }
    }

    return LyricsService.empty(track.path);
  }

  getCachePaths(track: TrackModel): { readable: string; legacy: string } | undefined {
    if (!this.fs || !this.system) return undefined;
    const artist = track.rawFirstArtist.trim();
    const title = track.rawTitle.trim();
    if (!artist || !title) return undefined;

    const tags = [artist, title, track.rawAlbumTitle.trim()].map((t) => t.normalize('NFC'));
    const hash = sha256Hex(JSON.stringify(tags));
    const sanitized = SearchHelper.sanitizeFileName(tags.filter(Boolean).join(' - ')).slice(0, 180) || 'lyrics';

    const musicDir = this.system.getMusicDirectory();
    const dir =
      musicDir && this.fs.exists(musicDir)
        ? this.fs.combinePath([musicDir, 'Dyad', 'Lyrics'])
        : this.fs.combinePath([this.system.getApplicationDataDirectory(), 'Lyrics']);

    return {
      readable: this.fs.combinePath([dir, `${sanitized} - ${hash.slice(0, 16)}.json`]),
      legacy: this.fs.combinePath([dir, `${hash}.json`]),
    };
  }

  async readCachedLyricsAsync(track: TrackModel): Promise<LyricsModel | undefined> {
    if (!this.fs) return undefined;
    const paths = this.getCachePaths(track);
    if (!paths) return undefined;

    const candidate = this.fs.exists(paths.readable)
      ? paths.readable
      : this.fs.exists(paths.legacy)
        ? paths.legacy
        : undefined;
    if (!candidate) return undefined;

    try {
      const parsed = JSON.parse(this.fs.readText(candidate)) as Partial<CachedLyricsEntry>;
      if (typeof parsed.text === 'string' && parsed.text.trim().length > 0) {
        const syncedLines = LyricsParser.parseLrc(parsed.text);
        return {
          trackPath: track.path,
          sourceName: typeof parsed.sourceName === 'string' ? parsed.sourceName : 'Cache',
          sourceType: LyricsSourceType.Online,
          plainText: syncedLines.length > 0 ? syncedLines.map((l) => l.text).join('\n') : parsed.text,
          syncedLines,
        };
      }
    } catch {
      return undefined;
    }
    return undefined;
  }

  async saveCachedLyricsAsync(track: TrackModel, lyrics: LyricsModel): Promise<void> {
    if (!this.fs || !lyrics.plainText.trim()) return;
    const paths = this.getCachePaths(track);
    if (!paths) return;
    try {
      const dir = this.fs.getDirectoryPath(paths.readable);
      this.fs.ensureDir(dir);
      const entry: CachedLyricsEntry = { sourceName: lyrics.sourceName, text: lyrics.plainText };
      const tmp = `${paths.readable}.tmp`;
      this.fs.writeText(tmp, JSON.stringify(entry, null, 2));
      this.fs.rename(tmp, paths.readable);
    } catch (err) {
      this.logger.error(err, 'Failed saving cached lyrics', 'LyricsService', 'saveCachedLyricsAsync');
    }
  }

  private async fetchOnlineLyricsAsync(track: TrackModel): Promise<LyricsModel | undefined> {
    const artist = encodeURIComponent(track.rawFirstArtist);
    const title = encodeURIComponent(track.rawTitle);
    const album = encodeURIComponent(track.rawAlbumTitle);

    // 1. LRCLIB (supports both synced LRC and plain lyrics)
    try {
      const url = `https://lrclib.net/api/get?artist_name=${artist}&track_name=${title}&album_name=${album}`;
      const res = await this.httpFetch(url, { headers: { 'User-Agent': 'Dyad/3.0.13' } });
      if (res.ok) {
        const data = (await res.json()) as { syncedLyrics?: string; plainLyrics?: string };
        if (this.settings.get('showRichLyrics') && data.syncedLyrics) {
          const syncedLines = LyricsParser.parseLrc(data.syncedLyrics);
          return {
            trackPath: track.path,
            sourceName: 'LRCLIB',
            sourceType: LyricsSourceType.Online,
            plainText: data.plainLyrics ?? syncedLines.map((l) => l.text).join('\n'),
            syncedLines,
          };
        }
        if (data.plainLyrics) {
          return {
            trackPath: track.path,
            sourceName: 'LRCLIB',
            sourceType: LyricsSourceType.Online,
            plainText: data.plainLyrics,
            syncedLines: [],
          };
        }
      }
    } catch {
      // fall through
    }

    // 2. ChartLyrics XML fallback
    try {
      const url = `http://api.chartlyrics.com/apiv1.asmx/SearchLyricDirect?artist=${artist}&song=${title}`;
      const res = await this.httpFetch(url);
      if (res.ok) {
        const xml = await res.text();
        const match = xml.match(/<Lyric>([\s\S]*?)<\/Lyric>/i);
        const text = (match?.[1] ?? '').trim();
        if (text.length > 0) {
          return {
            trackPath: track.path,
            sourceName: 'ChartLyrics',
            sourceType: LyricsSourceType.Online,
            plainText: text,
            syncedLines: [],
          };
        }
      }
    } catch {
      // ignore
    }

    return undefined;
  }

  private getPathWithoutExtension(filePath: string): string {
    if (!this.fs) return filePath.replace(/\.[^.]+$/, '');
    const dir = this.fs.getDirectoryPath(filePath);
    const stem = this.fs.getFileNameWithoutExtension(filePath);
    return this.fs.combinePath([dir, stem]);
  }
}
