import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Inject,
  NO_ERRORS_SCHEMA,
  OnDestroy,
  OnInit,
  Optional,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { Subscription, filter } from 'rxjs';
import {
  CollectionIndexer,
  DYAD_FILE_SYSTEM,
  DYAD_METADATA_SERVICE,
  DYAD_SYSTEM_INTEGRATION,
  DataDelimiter,
  FILE_FORMATS,
  IFileSystem,
  IMetadataService,
  ISystemIntegration,
  NotificationService,
  PlaybackService,
  SettingsService,
  ThemeTokenService,
  TrackModel,
  TrackRepository,
} from '@dyad/core';
import {
  DpContextMenuHostComponent,
  DpContextMenuService,
  DpModalHostComponent,
  DpModalService,
  DpNotificationBarComponent,
  DpNotificationSeverity,
  DyadMotionHandle,
  animateDyadEntrance,
  buildDyadDimensionCssTokens,
  buildDyadMotionCssTokens,
} from '@dyad/ui';
import { CollectionActionsService } from '@dyad/desktop-features/collection';
import { DyadDialogService } from '@dyad/desktop-features/dialogs';
import { PlaybackQueueDrawerComponent, PlayerActionsService } from '@dyad/desktop-features/player';

function toThemeClassSlug(name: string): string {
  return `dp-theme-${(name || 'dyad').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
}

function toRouteClass(url: string): string {
  const segment = (url || '').split('?')[0].split('#')[0].replace(/^\/+/, '').split('/')[0] || 'loading';
  return `dp-route-${segment.toLowerCase().replace(/[^a-z0-9-]+/g, '-')}`;
}

@Component({
  selector: 'dp-web-app',
  standalone: true,
  imports: [
    RouterOutlet,
    DpNotificationBarComponent,
    PlaybackQueueDrawerComponent,
    DpModalHostComponent,
    DpContextMenuHostComponent,
  ],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      [class]="shellClasses()"
      [class.dp-mode-light]="appearance.isUsingLightTheme()"
      [class.dp-mode-dark]="!appearance.isUsingLightTheme()"
    >
      @if (activeNotification(); as notif) {
        <dp-notification-bar
          [visible]="true"
          [message]="notif.message"
          [icon]="notif.icon"
          [severity]="toSeverity(notif.severity)"
          [animateIcon]="notif.animateIcon ?? false"
          [showCloseButton]="notif.dismissible ?? true"
          [actionLabel]="notif.actionLabel || ''"
          (dismissed)="notifications.dismiss()"
          (actionClick)="onNotificationAction(notif.actionUrl)"
        />
      }

      <div #routeViewport class="dp-route-viewport">
        <router-outlet (activate)="onRouteActivated()"></router-outlet>
      </div>

      <dp-playback-queue-drawer />
      <dp-modal-host />
      <dp-context-menu-host />
    </div>
  `,
})
export class WebAppComponent implements OnInit, OnDestroy {
  @ViewChild('routeViewport') routeViewportRef?: ElementRef<HTMLElement>;

  readonly appearance = inject(ThemeTokenService);
  readonly settings = inject(SettingsService);
  readonly notifications = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly playback = inject(PlaybackService);
  private readonly indexer = inject(CollectionIndexer);
  private readonly trackRepository = inject(TrackRepository);
  private readonly modalService = inject(DpModalService);
  private readonly contextMenu = inject(DpContextMenuService);
  private readonly dialogs = inject(DyadDialogService);
  private readonly collectionActions = inject(CollectionActionsService);
  private readonly playerActions = inject(PlayerActionsService);

  private readonly subs = new Subscription();
  private activeRouteMotion: DyadMotionHandle | null = null;
  private hasActivatedInitialRoute = false;
  private appliedThemeSlug = '';
  private readonly currentRouteClass = signal<string>(toRouteClass(this.router.url));

  readonly activeNotification = computed(() => this.notifications.activeNotification());
  readonly shellClasses = computed<string>(() => {
    const themeSlug = toThemeClassSlug(this.appearance.selectedTheme().name);
    return `dp-app-root dp-app-shell dp-web-shell ${themeSlug} ${this.currentRouteClass()}`;
  });

  constructor(
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
    @Optional() @Inject(DYAD_FILE_SYSTEM) private readonly fs?: IFileSystem,
    @Optional() @Inject(DYAD_METADATA_SERVICE) private readonly metadataService?: IMetadataService
  ) {
    effect(() => {
      const tokens = this.appearance.tokens();
      const isLight = this.appearance.isUsingLightTheme();
      const fontSize = this.settings.settings().fontSize;
      const themeName = this.appearance.selectedTheme().name;
      this.applyTokensToDocument(tokens, isLight, fontSize, themeName);
    });
  }

  ngOnInit(): void {
    this.registerFeatureHandlers();
    this.wireBrowserSystemEvents();
    this.subs.add(
      this.router.events
        .pipe(filter((ev): ev is NavigationEnd => ev instanceof NavigationEnd))
        .subscribe((ev) => {
          this.currentRouteClass.set(toRouteClass(ev.urlAfterRedirects));
        }),
    );
  }

  ngOnDestroy(): void {
    this.activeRouteMotion?.cancel();
    this.activeRouteMotion = null;
    this.subs.unsubscribe();
  }

  onRouteActivated(): void {
    this.currentRouteClass.set(toRouteClass(this.router.url));
    const host = this.routeViewportRef?.nativeElement;
    if (!host) {
      this.hasActivatedInitialRoute = true;
      return;
    }
    const preset = this.hasActivatedInitialRoute ? 'screen' : 'crossfade';
    this.hasActivatedInitialRoute = true;
    this.activeRouteMotion?.cancel();
    this.activeRouteMotion = animateDyadEntrance(host, preset);
  }

  toSeverity(severity: string): DpNotificationSeverity {
    if (severity === 'success' || severity === 'warning' || severity === 'error') {
      return severity;
    }
    return 'info';
  }

  onNotificationAction(url?: string): void {
    if (url && this.system) {
      void this.system.openExternalUrlAsync(url);
    }
  }

  private applyTokensToDocument(
    tokens: Record<string, string>,
    isLight: boolean,
    fontSize: number,
    themeName: string,
  ): void {
    if (typeof document === 'undefined' || !document.body) return;
    const body = document.body;
    const root = document.documentElement;
    const nextSlug = toThemeClassSlug(themeName);

    body.classList.add('ns-root');
    body.classList.toggle('dp-mode-light', isLight);
    body.classList.toggle('dp-mode-dark', !isLight);
    if (this.appliedThemeSlug && this.appliedThemeSlug !== nextSlug) {
      body.classList.remove(this.appliedThemeSlug);
    }
    body.classList.add(nextSlug);
    this.appliedThemeSlug = nextSlug;

    if (root?.style) {
      root.style.colorScheme = isLight ? 'light' : 'dark';
    }

    const mergedTokens: Record<string, string> = {
      ...buildDyadDimensionCssTokens('px'),
      ...buildDyadMotionCssTokens(),
      ...tokens,
    };
    for (const [key, value] of Object.entries(mergedTokens)) {
      body.style.setProperty(key, value);
    }
    body.style.setProperty('--fontsize', `${fontSize}px`);

    const themeColorMeta = document.querySelector?.('meta[name="theme-color"]');
    const surfaceBg = tokens['--theme-header-background'] || tokens['--theme-main-background'];
    if (themeColorMeta && surfaceBg) {
      themeColorMeta.setAttribute('content', surfaceBg);
    }
  }

  private registerFeatureHandlers(): void {
    this.collectionActions.registerHandlers({
      onAddFolders: async () => {
        await this.router.navigateByUrl('/managecollection');
      },
      onEditTracks: async (tracks) => {
        const saved = await this.dialogs.showEditTracksDialogAsync(tracks);
        if (saved) this.collectionActions.notifyCollectionUpdated();
      },
      onEditAlbum: async (album) => {
        const saved = await this.dialogs.showEditAlbumDialogAsync(album);
        if (saved) this.collectionActions.notifyCollectionUpdated();
      },
      onEditArtist: async (artist) => {
        const saved = await this.dialogs.showEditArtistDialogAsync(artist);
        if (saved) this.collectionActions.notifyCollectionUpdated();
      },
      onEditColumns: async () => {
        await this.dialogs.showEditColumnsDialogAsync();
      },
      onCreatePlaylist: async (folder) => {
        const created = await this.dialogs.showEditPlaylistDialogAsync(undefined, folder.path);
        if (created) this.collectionActions.notifyPlaylistsUpdated();
      },
      onEditPlaylist: async (playlist) => {
        const saved = await this.dialogs.showEditPlaylistDialogAsync(playlist);
        if (saved) this.collectionActions.notifyPlaylistsUpdated();
      },
      onCreateSmartPlaylist: async (folder) => {
        const created = await this.dialogs.showEditSmartPlaylistDialogAsync(undefined, folder.path);
        if (created) this.collectionActions.notifyPlaylistsUpdated();
      },
      onEditSmartPlaylist: async (playlist) => {
        const saved = await this.dialogs.showEditSmartPlaylistDialogAsync(playlist);
        if (saved) this.collectionActions.notifyPlaylistsUpdated();
      },
      onCreatePlaylistFolder: async () => {
        const name = await this.dialogs.showInputDialogAsync('Create playlist folder', {
          placeholder: 'Folder name',
        });
        if (name && name.trim()) {
          await this.collectionActions.requestCreatePlaylistFolderAsync(name.trim());
        }
      },
      onRenamePlaylistFolder: async (folder) => {
        const nextName = await this.dialogs.showInputDialogAsync('Rename playlist folder', {
          initialValue: folder.name,
          placeholder: 'Folder name',
        });
        if (nextName && nextName.trim() && nextName.trim() !== folder.name) {
          await this.collectionActions.requestRenamePlaylistFolderAsync(folder, nextName.trim());
        }
      },
    });

    this.playerActions.registerHandlers({
      openEqualizer: () => void this.dialogs.showEqualizerDialogAsync(),
      switchPlayerMode: (requestedMode) => {
        const isCover = requestedMode ? requestedMode === 'cover' : !this.router.url.startsWith('/coverplayer');
        this.settings.set('playerType', isCover ? 'cover' : 'full');
        void this.router.navigateByUrl(isCover ? '/coverplayer' : '/collection');
      },
      navigateBack: () => void this.router.navigateByUrl('/collection'),
      navigateToNowPlaying: () => void this.router.navigateByUrl('/nowplaying'),
      navigateToHighlights: () => void this.router.navigateByUrl('/highlights'),
      navigateToArtist: (artistName) => {
        this.settings.set('selectedCollectionPage', 0);
        this.settings.set('artistsTabSelectedArtist', artistName);
        void this.router.navigateByUrl('/collection');
      },
    });
  }

  private wireBrowserSystemEvents(): void {
    if (!this.system) return;

    this.subs.add(
      this.system.keyboardShortcut$.subscribe((shortcut) => {
        if (shortcut === 'Escape') {
          if (this.contextMenu.isOpen()) {
            this.contextMenu.close();
          } else if (this.modalService.hasOpenModal()) {
            this.modalService.closeTop(undefined);
          } else if (this.playerActions.speedPopoverOpen()) {
            this.playerActions.closeSpeedPopover();
          } else if (this.playerActions.queueDrawerOpen()) {
            this.playerActions.setQueueDrawerOpen(false);
          }
          return;
        }
        if (shortcut === 'Space' || shortcut === 'MediaPlayPause') {
          void this.playback.togglePlaybackAsync();
          return;
        }
        if (shortcut === this.settings.get('refreshCollectionShortcut')) {
          void this.indexer.indexCollectionAsync(false);
          return;
        }
        if (shortcut === this.settings.get('skipBackwardShortcut') && this.playback.isPlaying) {
          void this.playback.skipBySecondsAsync(-10);
          return;
        }
        if (shortcut === this.settings.get('skipForwardShortcut') && this.playback.isPlaying) {
          void this.playback.skipBySecondsAsync(10);
          return;
        }
        const configuredSearch = this.settings.get('searchShortcut') || 'Ctrl+KeyF';
        if (shortcut === configuredSearch) {
          if (!this.router.url.startsWith('/collection')) {
            void this.router.navigateByUrl('/collection');
          }
        }
      })
    );

    this.subs.add(
      this.system.filesOpened$.subscribe((paths) => {
        void this.handleOpenedAudioFilesAsync(paths);
      })
    );
  }

  private async handleOpenedAudioFilesAsync(paths: readonly string[]): Promise<void> {
    const audioPaths = paths.filter((p) => {
      const ext = this.fs ? this.fs.getFileExtension(p).toLowerCase() : '';
      return FILE_FORMATS.audioExtensions.includes(ext);
    });
    if (audioPaths.length === 0) return;

    const tracks: TrackModel[] = [];
    for (const filePath of audioPaths) {
      const existing = this.trackRepository.getTrackByPath(filePath);
      if (existing) {
        const artists = DataDelimiter.fromDelimitedString(existing.artists);
        tracks.push({
          id: existing.trackId,
          path: existing.path,
          fileName: existing.fileName,
          title: existing.trackTitle || existing.fileName,
          rawTitle: existing.trackTitle,
          artists: artists.length > 0 ? artists : ['Unknown artist'],
          rawFirstArtist: artists[0] ?? '',
          albumTitle: existing.albumTitle || 'Unknown album',
          rawAlbumTitle: existing.albumTitle,
          albumArtists: DataDelimiter.fromDelimitedString(existing.albumArtists),
          albumKey: existing.albumKey,
          albumKey2: existing.albumKey2,
          albumKey3: existing.albumKey3,
          genres: DataDelimiter.fromDelimitedString(existing.genres),
          composers: [],
          conductor: '',
          durationInMilliseconds: existing.duration,
          durationInSeconds: existing.duration / 1000,
          fileSizeInBytes: existing.fileSize,
          bitRate: existing.bitRate,
          sampleRate: existing.sampleRate,
          trackNumber: existing.trackNumber,
          trackCount: existing.trackCount,
          discNumber: existing.discNumber,
          discCount: existing.discCount,
          year: existing.year,
          beatsPerMinute: existing.beatsPerMinute,
          rating: existing.newRating,
          love: existing.love,
          playCount: existing.playCount,
          skipCount: existing.skipCount,
          dateAdded: existing.dateAdded,
          dateFileCreated: existing.dateFileCreated,
          dateLastPlayed: existing.dateLastPlayed,
          replayGainTrackGain: existing.replayGainTrackGain,
          replayGainTrackPeak: existing.replayGainTrackPeak,
          replayGainAlbumGain: existing.replayGainAlbumGain,
          replayGainAlbumPeak: existing.replayGainAlbumPeak,
          hasLyrics: existing.hasLyrics === 1,
        });
      } else if (this.metadataService) {
        const meta = await this.metadataService.readMetadataAsync(filePath, { skipPicture: true });
        tracks.push({
          id: 0,
          path: filePath,
          fileName: this.fs?.getFileName(filePath) ?? filePath,
          title: meta.title || filePath,
          rawTitle: meta.title,
          artists: meta.artists.length > 0 ? meta.artists : ['Unknown artist'],
          rawFirstArtist: meta.artists[0] ?? '',
          albumTitle: meta.album || 'Unknown album',
          rawAlbumTitle: meta.album,
          albumArtists: meta.albumArtists,
          albumKey: '',
          albumKey2: '',
          albumKey3: '',
          genres: meta.genres,
          composers: meta.composers,
          conductor: meta.conductor,
          durationInMilliseconds: meta.durationInMilliseconds,
          durationInSeconds: meta.durationInMilliseconds / 1000,
          fileSizeInBytes: 0,
          bitRate: meta.bitRate,
          sampleRate: meta.sampleRate,
          trackNumber: meta.trackNumber,
          trackCount: meta.trackCount,
          discNumber: meta.discNumber,
          discCount: meta.discCount,
          year: meta.year,
          beatsPerMinute: meta.beatsPerMinute,
          rating: meta.rating,
          love: 0,
          playCount: 0,
          skipCount: 0,
          dateAdded: 0,
          dateFileCreated: 0,
          dateLastPlayed: 0,
          replayGainTrackGain: meta.replayGainTrackGain,
          replayGainTrackPeak: meta.replayGainTrackPeak,
          replayGainAlbumGain: meta.replayGainAlbumGain,
          replayGainAlbumPeak: meta.replayGainAlbumPeak,
          hasLyrics: false,
        });
      }
    }

    if (tracks.length > 0) {
      await this.playback.enqueueAndPlayTracksAsync(tracks, tracks[0]);
    }
  }
}
