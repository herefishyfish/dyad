import { Inject, Injectable, Optional } from '@angular/core';
import { Subscription } from 'rxjs';
import {
  DYAD_LOGGER,
  DYAD_SYSTEM_INTEGRATION,
  ILogger,
  ISystemIntegration,
} from '../adapters/platform-adapters';
import { MemoryLogger } from '../adapters/in-memory-adapters';
import { APP_INFO } from '../models/constants';
import { ArtistInformation, PlaybackProgress, ReleaseInfo, SimilarArtist, TrackModel } from '../models/domain.models';
import { SettingsService } from '../settings/settings.service';
import { md5Hex } from '../utils/md5';
import { DYAD_HTTP_FETCH, FetchLike } from './lyrics.service';
import { PlaybackService } from './playback.service';

/**
 * Last.fm Web Services 2.0 endpoint configuration.
 * API keys and shared secrets are NEVER hardcoded in this MIT repository;
 * users provide their own Last.fm API credentials via Settings -> Online
 * or via `DYAD_LASTFM_API_KEY` / `DYAD_LASTFM_SHARED_SECRET` environment variables.
 */
export const LASTFM_API_CONFIG = {
  baseUrl: 'https://ws.audioscrobbler.com/2.0/',
} as const;

function readEnvVar(name: string): string {
  try {
    const proc = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process;
    return (proc?.env?.[name] ?? '').trim();
  } catch {
    return '';
  }
}

export function resolveLastFmCredentials(settings?: SettingsService): { apiKey: string; sharedSecret: string } {
  const apiKey = (settings?.get('lastFmApiKey') ?? '').trim() || readEnvVar('DYAD_LASTFM_API_KEY');
  const sharedSecret = (settings?.get('lastFmSharedSecret') ?? '').trim() || readEnvVar('DYAD_LASTFM_SHARED_SECRET');
  return { apiKey, sharedSecret };
}

export function generateLastFmApiSignature(
  method: string,
  params: Record<string, string>,
  sharedSecret: string
): string {
  const entries: Array<[string, string]> = Object.entries({ ...params, method }).filter(
    ([k]) => k !== 'format' && k !== 'api_sig'
  );
  entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const payload = entries.map(([k, v]) => `${k}${v}`).join('') + sharedSecret;
  return md5Hex(payload);
}

// ---------------------------------------------------------------------------
// 1. ArtistInformationService (Last.fm bio & similar artists + MusicBrainz/Fanart)
// ---------------------------------------------------------------------------
@Injectable({ providedIn: 'root' })
export class ArtistInformationService {
  private readonly logger: ILogger;
  private readonly httpFetch: FetchLike;
  private readonly cache = new Map<string, ArtistInformation>();

  constructor(
    private readonly settings: SettingsService,
    @Optional() @Inject(DYAD_LOGGER) logger?: ILogger,
    @Optional() @Inject(DYAD_HTTP_FETCH) customFetch?: FetchLike
  ) {
    this.logger = logger ?? new MemoryLogger();
    this.httpFetch = customFetch ?? ((url, init) => fetch(url, init));
  }

  async getArtistInformationAsync(
    artistName: string,
    lastFmApiKey?: string
  ): Promise<ArtistInformation> {
    const trimmed = (artistName ?? '').trim();
    const empty: ArtistInformation = {
      name: trimmed,
      url: '',
      imageUrl: '',
      biographySummary: '',
      biographyContent: '',
      similarArtists: [],
    };
    if (!trimmed || !this.settings.get('downloadArtistInformationFromLastFm')) {
      return empty;
    }

    const apiKey = (lastFmApiKey ?? '').trim() || resolveLastFmCredentials(this.settings).apiKey;
    if (!apiKey) {
      return empty;
    }

    const cacheKey = trimmed.toLowerCase();
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    try {
      const lang = this.settings.get('language').split('-')[0] || 'en';
      const url = `${LASTFM_API_CONFIG.baseUrl}?method=artist.getinfo&artist=${encodeURIComponent(trimmed)}&autocorrect=1&lang=${encodeURIComponent(lang)}&api_key=${encodeURIComponent(apiKey)}&format=json`;
      const res = await this.httpFetch(url);
      if (!res.ok) return empty;
      const json = (await res.json()) as {
        artist?: {
          name?: string;
          url?: string;
          image?: Array<{ '#text'?: string; size?: string }>;
          bio?: { summary?: string; content?: string };
          similar?: { artist?: Array<{ name?: string; url?: string; image?: Array<{ '#text'?: string; size?: string }> }> };
        };
      };
      const a = json.artist;
      if (!a) return empty;

      const pickImage = (imgs?: Array<{ '#text'?: string; size?: string }>): string => {
        if (!imgs || imgs.length === 0) return '';
        return imgs.find((i) => i.size === 'extralarge')?.['#text'] ?? imgs[imgs.length - 1]?.['#text'] ?? '';
      };

      const similarArtists: SimilarArtist[] = (a.similar?.artist ?? []).map((s) => ({
        name: s.name ?? '',
        url: s.url ?? '',
        imageUrl: pickImage(s.image),
      }));

      const info: ArtistInformation = {
        name: a.name ?? trimmed,
        url: a.url ?? '',
        imageUrl: pickImage(a.image),
        biographySummary: (a.bio?.summary ?? '').replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, '').trim(),
        biographyContent: (a.bio?.content ?? '').replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, '').trim(),
        similarArtists,
      };
      this.cache.set(cacheKey, info);
      return info;
    } catch (err) {
      this.logger.warn(`Failed fetching artist info for ${trimmed}`, 'ArtistInformationService', 'getArtistInformationAsync');
      return empty;
    }
  }
}

// ---------------------------------------------------------------------------
// 2. ScrobblingService (Real Last.fm Web Services 2.0 + ListenBrainz)
// ---------------------------------------------------------------------------
export interface LastFmSignInResult {
  success: boolean;
  sessionKey: string;
  error?: string;
}

@Injectable({ providedIn: 'root' })
export class ScrobblingService {
  private readonly logger: ILogger;
  private readonly httpFetch: FetchLike;
  private readonly subs = new Subscription();

  private initialized = false;
  private canScrobble = false;
  private currentTrack: TrackModel | undefined;
  private currentTrackStartTimeSec = 0;

  constructor(
    private readonly settings: SettingsService,
    private readonly playbackService: PlaybackService,
    @Optional() @Inject(DYAD_LOGGER) logger?: ILogger,
    @Optional() @Inject(DYAD_HTTP_FETCH) customFetch?: FetchLike
  ) {
    this.logger = logger ?? new MemoryLogger();
    this.httpFetch = customFetch ?? ((url, init) => fetch(url, init));
  }

  initialize(): void {
    if (this.initialized) return;
    this.initialized = true;

    this.subs.add(
      this.playbackService.playbackStarted$.subscribe(({ track }) => {
        this.canScrobble = true;
        this.currentTrack = track;
        this.currentTrackStartTimeSec = Math.floor(Date.now() / 1000);
        void this.sendTrackNowPlayingAsync(track);
      })
    );

    this.subs.add(
      this.playbackService.progressChanged$.subscribe((progress) => {
        void this.handlePlaybackProgressChangedAsync(progress);
      })
    );

    this.subs.add(
      this.playbackService.playbackSkipped$.subscribe(() => {
        // Per upstream Dyad: skipping invalidates scrobbling for the current track
        this.canScrobble = false;
      })
    );
  }

  async signInLastFmAsync(username?: string, password?: string): Promise<LastFmSignInResult> {
    const user = (username ?? this.settings.get('lastFmUsername')).trim();
    const pass = password ?? this.settings.get('lastFmPassword');
    if (!user || !pass) {
      return { success: false, sessionKey: '', error: 'Username and password are required.' };
    }
    const { apiKey, sharedSecret } = resolveLastFmCredentials(this.settings);
    if (!apiKey || !sharedSecret) {
      return {
        success: false,
        sessionKey: '',
        error: 'Configure your Last.fm API key and shared secret in Settings -> Online first.',
      };
    }

    try {
      const json = (await this.postLastFmSignedAsync('auth.getMobileSession', {
        username: user,
        password: pass,
      })) as { session?: { key?: string }; error?: number; message?: string } | undefined;

      const key = json?.session?.key ?? '';
      if (key && json?.error === undefined) {
        this.settings.set('lastFmUsername', user);
        this.settings.set('lastFmPassword', pass);
        this.settings.set('lastFmSessionKey', key);
        return { success: true, sessionKey: key };
      }

      this.settings.set('lastFmSessionKey', '');
      return {
        success: false,
        sessionKey: '',
        error: json?.message || 'Last.fm authentication failed.',
      };
    } catch (err) {
      this.logger.error(err, 'Last.fm sign-in failed', 'ScrobblingService', 'signInLastFmAsync');
      return { success: false, sessionKey: '', error: String(err) };
    }
  }

  signOutLastFm(): void {
    this.settings.set('lastFmSessionKey', '');
  }

  async sendTrackNowPlayingAsync(track: TrackModel): Promise<void> {
    const artist = (track.rawFirstArtist || track.artists[0] || '').trim();
    const title = (track.rawTitle || track.title || '').trim();
    if (!artist || !title) return;

    const tasks: Promise<unknown>[] = [];

    if (this.settings.get('enableLastFmScrobbling')) {
      const sk = this.settings.get('lastFmSessionKey').trim();
      if (sk) {
        const params: Record<string, string> = {
          artist,
          track: title,
          sk,
        };
        if (track.rawAlbumTitle?.trim()) {
          params['album'] = track.rawAlbumTitle.trim();
        }
        if (track.durationInSeconds > 0) {
          params['duration'] = Math.round(track.durationInSeconds).toString();
        }
        tasks.push(this.postLastFmSignedAsync('track.updateNowPlaying', params));
      }
    }

    if (this.settings.get('enableListenbrainzScrobbling')) {
      tasks.push(this.submitListenBrainzAsync('playing_now', track));
    }

    await Promise.allSettled(tasks);
  }

  async scrobbleTrackAsync(track: TrackModel, timestampSeconds = Math.floor(Date.now() / 1000)): Promise<boolean> {
    const artist = (track.rawFirstArtist || track.artists[0] || '').trim();
    const title = (track.rawTitle || track.title || '').trim();
    if (!artist || !title) return false;

    let anySuccess = false;

    if (this.settings.get('enableLastFmScrobbling')) {
      const sk = this.settings.get('lastFmSessionKey').trim();
      if (sk) {
        const params: Record<string, string> = {
          artist,
          track: title,
          timestamp: Math.floor(timestampSeconds).toString(),
          sk,
        };
        if (track.rawAlbumTitle?.trim()) {
          params['album'] = track.rawAlbumTitle.trim();
        }
        const json = (await this.postLastFmSignedAsync('track.scrobble', params)) as { error?: number } | undefined;
        if (json && json.error === undefined) {
          anySuccess = true;
        }
      }
    }

    if (this.settings.get('enableListenbrainzScrobbling')) {
      const ok = await this.submitListenBrainzAsync('single', track, timestampSeconds);
      if (ok) anySuccess = true;
    }

    return anySuccess;
  }

  async sendTrackLoveAsync(track: TrackModel, love: boolean): Promise<boolean> {
    const artist = (track.rawFirstArtist || track.artists[0] || '').trim();
    const title = (track.rawTitle || track.title || '').trim();
    if (!artist || !title) return false;

    if (!this.settings.get('enableLastFmScrobbling')) return false;
    const sk = this.settings.get('lastFmSessionKey').trim();
    if (!sk) return false;

    const method = love ? 'track.love' : 'track.unlove';
    const json = (await this.postLastFmSignedAsync(method, {
      artist,
      track: title,
      sk,
    })) as { error?: number } | undefined;
    return Boolean(json && json.error === undefined);
  }

  async validateListenBrainzTokenAsync(token: string): Promise<{ valid: boolean; username: string }> {
    try {
      const res = await this.httpFetch('https://api.listenbrainz.org/1/validate-token', {
        headers: { Authorization: `Token ${token}` },
      });
      if (!res.ok) return { valid: false, username: '' };
      const json = (await res.json()) as { valid?: boolean; user_name?: string };
      return { valid: Boolean(json.valid), username: json.user_name ?? '' };
    } catch {
      return { valid: false, username: '' };
    }
  }

  private async handlePlaybackProgressChangedAsync(progress: PlaybackProgress): Promise<void> {
    if (!this.canScrobble || !this.currentTrack) return;
    // Last.fm / ListenBrainz scrobble threshold: track > 30s and (>= 50% OR >= 4 min played)
    if (progress.totalSeconds > 30) {
      if (progress.progressSeconds >= progress.totalSeconds / 2 || progress.progressSeconds >= 4 * 60) {
        this.canScrobble = false;
        await this.scrobbleTrackAsync(this.currentTrack, this.currentTrackStartTimeSec);
      }
    }
  }

  private async postLastFmSignedAsync(
    method: string,
    extraParams: Record<string, string>
  ): Promise<unknown> {
    try {
      const { apiKey, sharedSecret } = resolveLastFmCredentials(this.settings);
      if (!apiKey || !sharedSecret) {
        return undefined;
      }
      const signedParams: Record<string, string> = {
        ...extraParams,
        api_key: apiKey,
      };
      const apiSig = generateLastFmApiSignature(method, signedParams, sharedSecret);
      const bodyParams = new URLSearchParams();
      bodyParams.set('method', method);
      for (const [k, v] of Object.entries(signedParams)) {
        bodyParams.set(k, v);
      }
      bodyParams.set('api_sig', apiSig);
      bodyParams.set('format', 'json');

      const res = await this.httpFetch(`${LASTFM_API_CONFIG.baseUrl}?method=${encodeURIComponent(method)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: bodyParams.toString(),
      });
      if (!res.ok) return undefined;
      return await res.json();
    } catch (err) {
      this.logger.warn(`Last.fm ${method} failed: ${String(err)}`, 'ScrobblingService', 'postLastFmSignedAsync');
      return undefined;
    }
  }

  private async submitListenBrainzAsync(
    listenType: 'playing_now' | 'single',
    track: TrackModel,
    listenedAt?: number
  ): Promise<boolean> {
    const token = this.settings.get('listenbrainzToken').trim();
    if (!token) return false;
    try {
      const payloadEntry: Record<string, unknown> = {
        track_metadata: {
          artist_name: track.rawFirstArtist || track.artists[0] || '',
          track_name: track.rawTitle || track.title || '',
          release_name: track.rawAlbumTitle || '',
        },
      };
      if (listenType === 'single' && listenedAt !== undefined) {
        payloadEntry['listened_at'] = Math.floor(listenedAt);
      }
      const res = await this.httpFetch('https://api.listenbrainz.org/1/submit-listens', {
        method: 'POST',
        headers: {
          Authorization: `Token ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ listen_type: listenType, payload: [payloadEntry] }),
      });
      return res.ok;
    } catch (err) {
      this.logger.warn(`ListenBrainz submit failed: ${String(err)}`, 'ScrobblingService', 'submitListenBrainzAsync');
      return false;
    }
  }

  dispose(): void {
    this.subs.unsubscribe();
    this.initialized = false;
  }
}

// ---------------------------------------------------------------------------
// 3. UpdateService (GitHub Releases Semver Compare)
// ---------------------------------------------------------------------------
@Injectable({ providedIn: 'root' })
export class UpdateService {
  private readonly httpFetch: FetchLike;

  constructor(
    private readonly settings: SettingsService,
    @Optional() @Inject(DYAD_HTTP_FETCH) customFetch?: FetchLike
  ) {
    this.httpFetch = customFetch ?? ((url, init) => fetch(url, init));
  }

  static compareVersions(a: string, b: string): number {
    const parse = (v: string) =>
      v
        .replace(/^v/i, '')
        .split('-')[0]
        .split('.')
        .map((n) => parseInt(n, 10) || 0);
    const pa = parse(a);
    const pb = parse(b);
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i++) {
      const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
      if (diff !== 0) return diff > 0 ? 1 : -1;
    }
    return 0;
  }

  async checkForUpdatesAsync(currentVersion: string = APP_INFO.version): Promise<ReleaseInfo> {
    const noUpdate: ReleaseInfo = {
      latestVersion: currentVersion,
      isUpdateAvailable: false,
      isPreRelease: false,
      releaseUrl: APP_INFO.repositoryUrl,
    };
    if (!this.settings.get('checkForUpdates')) {
      return noUpdate;
    }

    try {
      const includePre = this.settings.get('checkForUpdatesIncludesPreReleases');
      const res = await this.httpFetch(APP_INFO.releasesApiUrl, {
        headers: { 'User-Agent': `Dyad/${currentVersion}` },
      });
      if (!res.ok) return noUpdate;
      const releases = (await res.json()) as Array<{
        tag_name?: string;
        prerelease?: boolean;
        draft?: boolean;
        html_url?: string;
      }>;
      const candidate = releases.find((r) => !r.draft && (includePre || !r.prerelease));
      if (!candidate?.tag_name) return noUpdate;

      const latest = candidate.tag_name.replace(/^v/i, '');
      const isNewer = UpdateService.compareVersions(latest, currentVersion) > 0;
      return {
        latestVersion: latest,
        isUpdateAvailable: isNewer,
        isPreRelease: Boolean(candidate.prerelease),
        releaseUrl: candidate.html_url ?? APP_INFO.repositoryUrl,
      };
    } catch {
      return noUpdate;
    }
  }
}

// ---------------------------------------------------------------------------
// 4. DiscordPresenceService
// ---------------------------------------------------------------------------
@Injectable({ providedIn: 'root' })
export class DiscordPresenceService {
  private readonly subs = new Subscription();

  constructor(
    private readonly settings: SettingsService,
    private readonly playbackService: PlaybackService,
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration
  ) {}

  initialize(): void {
    this.subs.add(
      this.playbackService.playbackStarted$.subscribe(({ track }) => this.updatePresence(track, true))
    );
    this.subs.add(
      this.playbackService.playbackResumed$.subscribe(() => {
        if (this.playbackService.currentTrack) {
          this.updatePresence(this.playbackService.currentTrack, true);
        }
      })
    );
    this.subs.add(
      this.playbackService.playbackPaused$.subscribe(() => {
        if (this.playbackService.currentTrack) {
          this.updatePresence(this.playbackService.currentTrack, false);
        }
      })
    );
    this.subs.add(
      this.playbackService.playbackStopped$.subscribe(() => this.clearPresence())
    );
  }

  updatePresence(track: TrackModel, isPlaying: boolean): void {
    if (!this.settings.get('enableDiscordRichPresence') || !this.system) return;
    const nowSec = Math.floor(Date.now() / 1000);
    const remainingSec = Math.max(0, Math.floor(this.playbackService.progress.timeRemainingSeconds));
    this.system.setDiscordPresence({
      details: track.title,
      state: `by ${track.artists.join(', ')}`,
      largeImageKey: 'icon',
      largeImageText: `Dyad ${APP_INFO.version}`,
      smallImageKey: isPlaying ? 'play' : 'pause',
      smallImageText: isPlaying ? 'Playing' : 'Paused',
      startTimestamp: isPlaying ? nowSec : undefined,
      endTimestamp: isPlaying && remainingSec > 0 ? nowSec + remainingSec : undefined,
    });
  }

  clearPresence(): void {
    this.system?.clearDiscordPresence();
  }

  dispose(): void {
    this.clearPresence();
    this.subs.unsubscribe();
  }
}
