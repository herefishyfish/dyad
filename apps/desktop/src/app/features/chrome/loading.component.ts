import {
  ChangeDetectionStrategy,
  Component,
  Inject,
  NO_ERRORS_SCHEMA,
  OnInit,
  Optional,
  inject,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  APP_INFO,
  CollectionIndexer,
  DYAD_CONSTANTS,
  DYAD_DATABASE,
  DYAD_DESKTOP_WINDOW,
  DYAD_FILE_SYSTEM,
  DYAD_LOGGER,
  DYAD_METADATA_SERVICE,
  DYAD_SYSTEM_INTEGRATION,
  DataDelimiter,
  DatabaseMigrator,
  DiscordPresenceService,
  FILE_FORMATS,
  IDatabase,
  IDesktopWindow,
  IFileSystem,
  ILogger,
  IMetadataService,
  ISystemIntegration,
  LifetimeService,
  NotificationService,
  PlaybackService,
  ScrobblingService,
  SettingsService,
  ThemeTokenService,
  Track,
  TrackModel,
  TrackRepository,
  TranslatorService,
  UpdateService,
} from '@dyad/core';

function entityToTrackModel(t: Track): TrackModel {
  const artists = DataDelimiter.fromDelimitedString(t.artists);
  const albumArtists = DataDelimiter.fromDelimitedString(t.albumArtists);
  return {
    id: t.trackId,
    path: t.path,
    fileName: t.fileName,
    title: t.trackTitle || t.fileName,
    rawTitle: t.trackTitle,
    artists: artists.length > 0 ? artists : ['Unknown artist'],
    rawFirstArtist: artists[0] ?? '',
    albumTitle: t.albumTitle || 'Unknown album',
    rawAlbumTitle: t.albumTitle,
    albumArtists,
    albumKey: t.albumKey,
    albumKey2: t.albumKey2,
    albumKey3: t.albumKey3,
    genres: DataDelimiter.fromDelimitedString(t.genres),
    composers: DataDelimiter.fromDelimitedString(t.composers),
    conductor: t.conductor,
    durationInMilliseconds: t.duration,
    durationInSeconds: t.duration / 1000,
    fileSizeInBytes: t.fileSize,
    bitRate: t.bitRate,
    sampleRate: t.sampleRate,
    trackNumber: t.trackNumber,
    trackCount: t.trackCount,
    discNumber: t.discNumber,
    discCount: t.discCount,
    year: t.year,
    beatsPerMinute: t.beatsPerMinute,
    rating: t.newRating,
    love: t.love,
    playCount: t.playCount,
    skipCount: t.skipCount,
    dateAdded: t.dateAdded,
    dateFileCreated: t.dateFileCreated,
    dateLastPlayed: t.dateLastPlayed,
    replayGainTrackGain: t.replayGainTrackGain,
    replayGainTrackPeak: t.replayGainTrackPeak,
    replayGainAlbumGain: t.replayGainAlbumGain,
    replayGainAlbumPeak: t.replayGainAlbumPeak,
    hasLyrics: t.hasLyrics === 1,
  };
}

/**
 * Branded Dyad startup splash (`/loading`) running the full bootstrap pipeline:
 * SQLite open + 14 migrations, settings load, theme & language apply, OS tray/SMTC/single-instance,
 * queue restore, optional background collection refresh & GitHub update check, then routing.
 */
@Component({
  selector: 'dp-loading-page',
  standalone: true,
  imports: [],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="dp-bg-main"
      style="display: flex; flex-direction: column; align-items: center; justify-content: center; width: 100%; height: 100%; gap: 16;"
    >
      <div
        style="display: flex; align-items: center; justify-content: center; width: 88; height: 88; border-radius: 22; background-color: var(--dp-surface-2); border-width: 1; border-color: var(--dp-border-default);"
      >
        <img
          [src]="brandLogoSrc"
          style="width: 64; height: 64; border-radius: 14;"
        />
      </div>

      <span class="dp-type-display" style="font-size: 28;">Dyad</span>
      <div class="dp-status-pill">
        <span class="dp-type-body-sm" style="color: var(--dp-text-secondary);">{{ statusText() }}</span>
      </div>

      @if (errorText()) {
        <span style="font-size: 12; color: var(--dp-danger); max-width: 420;">{{ errorText() }}</span>
      }
    </div>
  `,
})
export class LoadingComponent implements OnInit {
  private readonly settings = inject(SettingsService);
  private readonly themes = inject(ThemeTokenService);
  private readonly translator = inject(TranslatorService);
  private readonly migrator = inject(DatabaseMigrator, { optional: true });
  private readonly trackRepo = inject(TrackRepository, { optional: true });
  private readonly playback = inject(PlaybackService, { optional: true });
  private readonly indexer = inject(CollectionIndexer, { optional: true });
  private readonly notifications = inject(NotificationService);
  private readonly updateService = inject(UpdateService);
  private readonly lifetime = inject(LifetimeService, { optional: true });
  private readonly scrobbling = inject(ScrobblingService, { optional: true });
  private readonly discord = inject(DiscordPresenceService, { optional: true });
  private readonly router = inject(Router, { optional: true });

  readonly statusText = signal<string>('Starting Dyad...');
  readonly errorText = signal<string>('');
  readonly brandLogoSrc: string;

  constructor(
    @Optional() @Inject(DYAD_DATABASE) private readonly db?: IDatabase,
    @Optional() @Inject(DYAD_FILE_SYSTEM) private readonly fs?: IFileSystem,
    @Optional() @Inject(DYAD_METADATA_SERVICE) private readonly metadataService?: IMetadataService,
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
    @Optional() @Inject(DYAD_DESKTOP_WINDOW) private readonly desktopWindow?: IDesktopWindow,
    @Optional() @Inject(DYAD_LOGGER) private readonly logger?: ILogger,
  ) {
    const base = this.system?.getBundledAssetsDirectory() ?? '/assets';
    const sep = base.includes('\\') ? '\\' : '/';
    this.brandLogoSrc = `${base.replace(/[\\/]+$/, '')}${sep}images${sep}icon.png`;
  }

  async ngOnInit(): Promise<void> {
    await this.bootstrapAsync();
  }

  async bootstrapAsync(): Promise<string> {
    try {
      // 1. Initialize settings
      this.statusText.set('Loading settings...');
      await this.settings.initializeAsync();

      // 2. Open SQLite database & run all 14 migrations
      if (this.db && this.fs && this.system) {
        this.statusText.set('Initializing database...');
        const userData = this.system.getApplicationDataDirectory();
        this.fs.ensureDir(userData);
        const dbPath = this.fs.combinePath([userData, DYAD_CONSTANTS.databaseFileName]);
        this.db.open(dbPath);
        this.migrator?.migrate();
      }

      // 3. Apply language & theme
      this.statusText.set('Applying appearance...');
      this.translator.refreshLanguages();
      this.translator.applyLanguage(this.settings.get('language'));
      this.themes.refreshThemes();

      // 4. Initialize OS integration (titlebar, tray, lifetime, scrobbling, Discord RPC)
      this.desktopWindow?.setUseSystemTitleBar(this.settings.get('useSystemTitleBar'));
      if (this.system) {
        this.system.setTrayVisible(
          this.settings.get('showIconInNotificationArea'),
          this.settings.get('invertNotificationAreaIconColor'),
        );
        this.system.updateTrayContextMenu({
          showLabel: this.translator.get('show-dyad') || 'Show Dyad',
          exitLabel: this.translator.get('exit') || 'Exit',
        });
      }
      this.lifetime?.initialize();
      this.scrobbling?.initialize();
      this.discord?.initialize();

      // 5. Check CLI initial files opened on cold startup; if present, play them immediately
      // instead of restoring the previous paused queue.
      const initialFiles = this.system?.consumeInitialFiles() ?? [];
      let playedInitialFiles = false;
      if (initialFiles.length > 0 && this.playback) {
        this.statusText.set('Opening audio files...');
        playedInitialFiles = await this.playInitialFilesAsync(initialFiles);
      }

      // 6. Restore saved playback queue if enabled (and no cold-start files were played)
      if (!playedInitialFiles && this.playback && this.trackRepo) {
        this.statusText.set('Restoring playback queue...');
        await this.playback.restoreQueueIfNeededAsync((filePath) => {
          const entity = this.trackRepo?.getTrackByPath(filePath);
          return entity ? entityToTrackModel(entity) : undefined;
        });
      }

      // 7. Determine target route
      let targetRoute = '/collection';
      if (this.settings.get('showWelcome')) {
        targetRoute = '/welcome';
      } else if (this.settings.get('playerType') === 'cover') {
        targetRoute = '/coverplayer';
      }

      // 8. Kick off background collection refresh & GitHub release update check
      if (!this.settings.get('showWelcome')) {
        if (this.settings.get('refreshCollectionAutomatically') && this.indexer) {
          if (this.settings.get('showRefreshNotificationAtStartup')) {
            this.notifications.show(this.translator.get('refreshing') || 'Refreshing collection...', {
              icon: 'las la-sync',
              severity: 'info',
              animateIcon: true,
              dismissible: false,
            });
          }
          void this.indexer.indexCollectionAsync(false).then(() => {
            if (this.settings.get('showRefreshNotificationAtStartup')) {
              this.notifications.dismiss();
            }
          });
        }

        if (this.settings.get('checkForUpdates')) {
          void this.updateService.checkForUpdatesAsync(APP_INFO.version).then((release) => {
            if (release.isUpdateAvailable) {
              this.notifications.show(`Dyad ${release.latestVersion} is available`, {
                icon: 'las la-download',
                severity: 'info',
                dismissible: true,
                actionLabel: 'Download',
                actionUrl: release.releaseUrl,
              });
            }
          });
        }
      }

      await this.router?.navigateByUrl(targetRoute);
      return targetRoute;
    } catch (err) {
      this.logger?.error(err, 'Startup bootstrap failed', 'LoadingComponent', 'bootstrapAsync');
      this.errorText.set(String(err));
      return '/collection';
    }
  }

  private async playInitialFilesAsync(paths: readonly string[]): Promise<boolean> {
    if (!this.playback || paths.length === 0) return false;
    const supportedExts = new Set(FILE_FORMATS.audioExtensions.map((e) => e.toLowerCase()));
    const audioFiles: string[] = [];

    for (const rawPath of paths) {
      if (!rawPath) continue;
      if (this.fs && this.fs.exists(rawPath)) {
        try {
          const stat = this.fs.stat(rawPath);
          if (stat.isDirectory) {
            const walked = await this.fs.walkDirectoryAsync(rawPath, FILE_FORMATS.audioExtensions);
            audioFiles.push(...walked.filePaths);
            continue;
          }
        } catch {
          // treat as single file
        }
      }
      const ext = this.fs
        ? this.fs.getFileExtension(rawPath).toLowerCase()
        : (rawPath.match(/\.[^.\\/]+$/)?.[0] ?? '').toLowerCase();
      if (supportedExts.has(ext)) {
        audioFiles.push(rawPath);
      }
    }

    if (audioFiles.length === 0) return false;

    const models: TrackModel[] = [];
    for (let i = 0; i < audioFiles.length; i++) {
      const filePath = audioFiles[i];
      const existing = this.trackRepo?.getTrackByPath(filePath);
      if (existing) {
        models.push(entityToTrackModel(existing));
        continue;
      }
      const fileName = this.fs ? this.fs.getFileName(filePath) : filePath.split(/[\\/]/).pop() ?? filePath;
      const stem = this.fs ? this.fs.getFileNameWithoutExtension(filePath) : fileName.replace(/\.[^.]+$/, '');
      let title = stem;
      let artists: string[] = ['Unknown artist'];
      let albumTitle = 'Unknown album';
      let durationMs = 0;

      if (this.metadataService) {
        try {
          const meta = await this.metadataService.readMetadataAsync(filePath, { skipPicture: true });
          title = meta.title || stem;
          artists = meta.artists.length > 0 ? meta.artists : ['Unknown artist'];
          albumTitle = meta.album || 'Unknown album';
          durationMs = meta.durationInMilliseconds;
        } catch {
          // fallback to filename
        }
      }

      models.push({
        id: -(i + 1),
        path: filePath,
        fileName,
        title,
        rawTitle: title,
        artists,
        rawFirstArtist: artists[0] ?? '',
        albumTitle,
        rawAlbumTitle: albumTitle,
        albumArtists: artists,
        albumKey: '',
        albumKey2: '',
        albumKey3: '',
        genres: [],
        composers: [],
        conductor: '',
        durationInMilliseconds: durationMs,
        durationInSeconds: durationMs / 1000,
        fileSizeInBytes: 0,
        bitRate: 0,
        sampleRate: 0,
        trackNumber: 0,
        trackCount: 0,
        discNumber: 0,
        discCount: 0,
        year: 0,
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
      });
    }

    if (models.length === 0) return false;
    await this.playback.enqueueAndPlayTracksAsync(models);
    this.logger?.info(`Played ${models.length} cold-start CLI audio file(s).`, 'LoadingComponent', 'playInitialFilesAsync');
    return true;
  }
}
