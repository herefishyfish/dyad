import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Inject,
  Injector,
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
import { Subscription } from 'rxjs';
import {
  AlbumArtworkRepository,
  CollectionIndexer,
  DYAD_CONSTANTS,
  DYAD_DESKTOP_WINDOW,
  DYAD_FILE_SYSTEM,
  DYAD_LOGGER,
  DYAD_METADATA_SERVICE,
  DYAD_SYSTEM_INTEGRATION,
  DataDelimiter,
  FILE_FORMATS,
  IDesktopWindow,
  IFileSystem,
  ILogger,
  IMetadataService,
  ISystemIntegration,
  LifetimeService,
  NotificationService,
  PlaybackService,
  PlayerType,
  SettingsService,
  ThemeTokenService,
  Track,
  TrackModel,
  TrackRepository,
  TranslatorService,
  WindowBounds,
} from '@dyad/core';
import {
  DYAD_MOTION_DURATION,
  DpContextMenuHostComponent,
  DpContextMenuService,
  DpModalHostComponent,
  DpModalService,
  DpNotificationBarComponent,
  DpNotificationSeverity,
  StyleTargetLike,
  animateDyadEntrance,
  applyDpThemeTokens,
} from '@dyad/ui';
import { CollectionActionsService } from './features/collection';
import { CollectionPageComponent } from './features/collection/collection-page.component';
import { DyadDialogService } from './features/dialogs';
import { PlaybackQueueDrawerComponent, PlayerActionsService } from './features/player';
import { WindowChromeRegionsService } from './features/chrome';
import { maybeStartWindowsSelfTest } from './features/chrome/windows-selftest.runner';

type AttachableDesktopWindow = IDesktopWindow & {
  attach(nativeEl: unknown, hostWindow?: unknown): boolean;
  setCloseToTray?(closeToTray: boolean): void;
  setMinimizeToTray?(minimizeToTray: boolean): void;
  setLockPosition?(lockPosition: boolean): void;
  setPlayerMode(mode: PlayerType, bounds?: WindowBounds, alwaysOnTop?: boolean, lockPosition?: boolean): void;
};

function isAttachableDesktopWindow(win: IDesktopWindow | undefined): win is AttachableDesktopWindow {
  return Boolean(win && typeof (win as Partial<AttachableDesktopWindow>).attach === 'function');
}

function parseFullBounds(raw: string): WindowBounds {
  const parts = (raw || '').split(';').map(Number);
  if (parts.length >= 4 && parts.slice(0, 4).every((n) => Number.isFinite(n))) {
    return {
      x: parts[0],
      y: parts[1],
      width: Math.max(DYAD_CONSTANTS.fullPlayerMinWidth, parts[2]),
      height: Math.max(DYAD_CONSTANTS.fullPlayerMinHeight, parts[3]),
      isMaximized: parts[4] === 1,
    };
  }
  return {
    x: 50,
    y: 50,
    width: DYAD_CONSTANTS.fullPlayerDefaultWidth,
    height: DYAD_CONSTANTS.fullPlayerDefaultHeight,
    isMaximized: false,
  };
}

function parseCoverBounds(raw: string): WindowBounds {
  const parts = (raw || '').split(';').map(Number);
  return {
    x: Number.isFinite(parts[0]) ? parts[0] : 50,
    y: Number.isFinite(parts[1]) ? parts[1] : 50,
    width: DYAD_CONSTANTS.coverPlayerWidth,
    height: DYAD_CONSTANTS.coverPlayerHeight,
    isMaximized: false,
  };
}

function trackEntityToModel(t: Track): TrackModel {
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

@Component({
  selector: 'ns-app',
  standalone: true,
  imports: [
    RouterOutlet,
    CollectionPageComponent,
    DpNotificationBarComponent,
    PlaybackQueueDrawerComponent,
    DpModalHostComponent,
    DpContextMenuHostComponent,
  ],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <GridLayout
      [class]="rootClassName()"
      (loaded)="onRootLoaded($event)"
    >
      <div class="dp-app-shell">
        <dp-notification-bar
          [visible]="activeNotification() !== undefined"
          [message]="activeNotification()?.message ?? ''"
          [icon]="activeNotification()?.icon ?? ''"
          [severity]="notificationSeverity()"
          [animateIcon]="activeNotification()?.animateIcon ?? false"
          [showCloseButton]="activeNotification()?.dismissible ?? true"
          [actionLabel]="activeNotification()?.actionLabel ?? ''"
          (dismissed)="notifications.dismiss()"
          (actionClick)="onNotificationAction()"
        />

        <div class="dp-route-viewport">
          @if (collectionMounted()) {
            <div #collectionLayer class="dp-route-layer dp-collection-layer">
              <dp-collection-page [active]="isCollectionRoute()" />
            </div>
          }

          <div
            #overlayRouteLayer
            class="dp-route-layer dp-overlay-route-layer"
            [class.dp-layer-hidden]="isCollectionRoute()"
            [class.dp-layer-visible]="!isCollectionRoute()"
          >
            <router-outlet />
          </div>
        </div>

        <dp-playback-queue-drawer />
        <dp-modal-host />
        <dp-context-menu-host />
      </div>
    </GridLayout>
  `,
})
export class AppComponent implements OnInit, OnDestroy {
  @ViewChild('collectionLayer') collectionLayerRef?: ElementRef<unknown>;
  @ViewChild('overlayRouteLayer') overlayRouteLayerRef?: ElementRef<unknown>;

  readonly themes = inject(ThemeTokenService);
  readonly settings = inject(SettingsService);
  readonly notifications = inject(NotificationService);
  private readonly translator = inject(TranslatorService);
  private readonly playback = inject(PlaybackService);
  private readonly indexer = inject(CollectionIndexer);
  private readonly lifetime = inject(LifetimeService);
  private readonly dialogs = inject(DyadDialogService);
  private readonly modalService = inject(DpModalService);
  private readonly contextMenuService = inject(DpContextMenuService);
  private readonly collectionActions = inject(CollectionActionsService);
  private readonly playerActions = inject(PlayerActionsService);
  private readonly trackRepository = inject(TrackRepository, { optional: true });
  private readonly albumArtworkRepository = inject(AlbumArtworkRepository, { optional: true });
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly chromeRegions = inject(WindowChromeRegionsService);

  private readonly subs = new Subscription();
  private rootStyleTarget: StyleTargetLike | undefined;
  private lastAppliedTokenSignature = '';
  private nativeAttached = false;
  private attachRetryTimer: ReturnType<typeof setInterval> | undefined;
  private boundsSaveTimer: ReturnType<typeof setTimeout> | undefined;
  private unregisterPlayerHandlers: (() => void) | undefined;
  private unregisterQueueOverlayBlocker: (() => void) | undefined;
  private lastRoutePath = '';

  readonly currentRoutePath = signal<string>('/loading');
  readonly collectionMounted = signal<boolean>(false);
  readonly isCollectionRoute = computed<boolean>(() => this.currentRoutePath() === '/collection');

  readonly activeNotification = this.notifications.activeNotification;
  private readonly fontSize = computed<number>(() => this.settings.settings().fontSize);
  readonly rootClassName = computed<string>(() => {
    const isLight = this.themes.isUsingLightTheme();
    const themeSlug = (this.themes.selectedTheme()?.name ?? 'dyad')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    const modeClasses = isLight
      ? 'dp-mode-light default-theme-light'
      : 'dp-mode-dark default-theme-dark';
    return `ns-root dp-app-root dp-theme-${themeSlug} ${modeClasses}`;
  });
  readonly notificationSeverity = computed<DpNotificationSeverity>(() => {
    const n = this.activeNotification();
    if (!n) return 'info';
    if (n.animateIcon) return 'progress';
    return n.severity;
  });

  constructor(
    @Optional() @Inject(DYAD_DESKTOP_WINDOW) private readonly desktopWindow?: IDesktopWindow,
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
    @Optional() @Inject(DYAD_FILE_SYSTEM) private readonly fs?: IFileSystem,
    @Optional() @Inject(DYAD_METADATA_SERVICE) private readonly metadataService?: IMetadataService,
    @Optional() @Inject(DYAD_LOGGER) private readonly logger?: ILogger,
  ) {
    // Live-apply theme tokens + --fontsize ONLY when theme tokens or fontSize actually change
    // (avoids full-tree WinUI 3 / MasonKit CSS restyle storms on unrelated settings writes like tab switches).
    effect(() => {
      const tokens = this.themes.tokens();
      const fontSize = this.fontSize();
      this.applyTokensToRoot({ ...tokens, '--fontsize': String(fontSize) });
    });
  }

  ngOnInit(): void {
    this.unregisterQueueOverlayBlocker = this.chromeRegions.registerOverlayBlocker(() =>
      this.playerActions.queueDrawerOpen(),
    );
    this.wireRouteTransitions();
    this.wireCollectionActionHandlers();
    this.wirePlayerActionHandlers();
    this.wireSystemAndWindowEvents();
    this.wireSettingsSync();
  }

  private wireRouteTransitions(): void {
    const applyRoute = (rawUrl: string) => {
      const path = (rawUrl || '/loading').split('?')[0].split('#')[0] || '/loading';
      const prev = this.lastRoutePath;
      if (path === prev) {
        return;
      }
      this.lastRoutePath = path;
      this.currentRoutePath.set(path);

      if (path === '/collection') {
        const wasMounted = this.collectionMounted();
        if (!wasMounted) {
          this.collectionMounted.set(true);
        }
        this.chromeRegions.forceSync();
        if (wasMounted && prev && prev !== '/loading') {
          animateDyadEntrance(this.collectionLayerRef, 'crossfade', {
            duration: DYAD_MOTION_DURATION.fast,
            fromOpacity: 0.9,
            fromY: 0,
            deferFrame: true,
          });
        }
      } else if (path === '/coverplayer') {
        this.collectionMounted.set(false);
        this.chromeRegions.forceSync();
      } else if (path !== '/loading') {
        this.chromeRegions.forceSync();
        animateDyadEntrance(this.overlayRouteLayerRef, 'screen', {
          duration: DYAD_MOTION_DURATION.normal,
          fromY: 8,
          deferFrame: true,
        });
      }
    };

    applyRoute(this.router.url);
    this.subs.add(
      this.router.events.subscribe((ev) => {
        if (ev instanceof NavigationEnd) {
          applyRoute(ev.urlAfterRedirects || ev.url);
        }
      }),
    );
  }

  ngOnDestroy(): void {
    if (this.attachRetryTimer !== undefined) {
      clearInterval(this.attachRetryTimer);
      this.attachRetryTimer = undefined;
    }
    if (this.boundsSaveTimer !== undefined) {
      clearTimeout(this.boundsSaveTimer);
    }
    this.unregisterQueueOverlayBlocker?.();
    this.unregisterPlayerHandlers?.();
    this.collectionActions.clearHandlers();
    this.lifetime.dispose();
    this.subs.unsubscribe();
  }

  onRootLoaded(event: {
    object?: StyleTargetLike & {
      nativeViewProtected?: unknown;
      nativeView?: unknown;
      getNativeWindow?: () => { windows?: { window?: unknown } } | undefined;
    };
  }): void {
    const rootView = event?.object;
    if (!rootView) return;

    this.rootStyleTarget = rootView;
    const tokens = this.themes.tokens();
    this.applyTokensToRoot({ ...tokens, '--fontsize': String(this.settings.get('fontSize')) }, true);

    if (this.nativeAttached || !isAttachableDesktopWindow(this.desktopWindow)) {
      maybeStartWindowsSelfTest(this.injector);
      return;
    }
    const win = this.desktopWindow;

    const attemptAttach = (): boolean => {
      const nativeEl = rootView.nativeViewProtected ?? rootView.nativeView;
      if (!nativeEl) return false;
      try {
        const hostWindow = rootView.getNativeWindow?.()?.windows?.window;
        const ok = win.attach(nativeEl, hostWindow);
        if (ok) {
          this.nativeAttached = true;
          this.applyInitialWindowPreferences(win);
          this.chromeRegions.forceSync();
          this.logger?.info('Attached native desktop shell to visible host window.', 'AppComponent', 'onRootLoaded');
          maybeStartWindowsSelfTest(this.injector);
        }
        return ok;
      } catch (err) {
        this.logger?.error(err, 'Failed attaching native desktop shell', 'AppComponent', 'onRootLoaded');
        return false;
      }
    };

    if (attemptAttach()) return;

    // NativeScript's (loaded) can fire before WinUI 3 mounts XamlRoot.ContentIslandEnvironment;
    // retry cleanly at 50ms intervals until attached (up to 4s).
    if (this.attachRetryTimer !== undefined) {
      clearInterval(this.attachRetryTimer);
    }
    let attempts = 0;
    this.attachRetryTimer = setInterval(() => {
      attempts += 1;
      if (this.nativeAttached || attemptAttach() || attempts >= 80) {
        if (this.attachRetryTimer !== undefined) {
          clearInterval(this.attachRetryTimer);
          this.attachRetryTimer = undefined;
        }
      }
    }, 50);
  }

  onNotificationAction(): void {
    const url = this.activeNotification()?.actionUrl;
    if (url) {
      void this.system?.openExternalUrlAsync(url);
    }
  }

  private applyTokensToRoot(tokens: Record<string, string>, force = false): void {
    if (!this.rootStyleTarget) {
      return;
    }
    const sig = JSON.stringify(tokens);
    if (!force && sig === this.lastAppliedTokenSignature) {
      return;
    }
    this.lastAppliedTokenSignature = sig;
    applyDpThemeTokens(this.rootStyleTarget, tokens);
  }

  private applyInitialWindowPreferences(win: AttachableDesktopWindow): void {
    win.setUseSystemTitleBar(this.settings.get('useSystemTitleBar'));
    win.setCloseToTray?.(this.settings.get('closeToNotificationArea'));
    win.setMinimizeToTray?.(this.settings.get('minimizeToNotificationArea'));
    win.setLockPosition?.(this.settings.get('miniPlayerLockPosition'));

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

    const mode: PlayerType = this.settings.get('playerType') === 'cover' ? 'cover' : 'full';
    const bounds =
      mode === 'cover'
        ? parseCoverBounds(this.settings.get('coverPlayerPosition'))
        : parseFullBounds(this.settings.get('fullPlayerPositionSizeMaximized'));
    win.setPlayerMode(
      mode,
      bounds,
      mode === 'cover' ? this.settings.get('miniPlayerAlwaysOnTop') : false,
      mode === 'cover' ? this.settings.get('miniPlayerLockPosition') : false,
    );
  }

  private wireCollectionActionHandlers(): void {
    this.collectionActions.registerHandlers({
      onAddFolders: async () => {
        await this.router.navigateByUrl('/managecollection');
      },
      onEditTracks: async (tracks) => {
        const saved = await this.dialogs.showEditTracksDialogAsync(tracks);
        if (saved) {
          this.collectionActions.notifyCollectionUpdated();
        }
      },
      onEditAlbum: async (album) => {
        const changed = await this.dialogs.showEditAlbumDialogAsync(album);
        if (changed) {
          this.collectionActions.notifyCollectionUpdated();
        }
      },
      onEditArtist: async (artist) => {
        const changed = await this.dialogs.showEditArtistDialogAsync(artist);
        if (changed) {
          this.collectionActions.notifyCollectionUpdated();
        }
      },
      onEditColumns: async () => {
        await this.dialogs.showEditColumnsDialogAsync();
      },
      onCreatePlaylist: async (folder) => {
        const created = await this.dialogs.showEditPlaylistDialogAsync(undefined, folder.path);
        if (created) {
          this.collectionActions.notifyPlaylistsUpdated();
        }
      },
      onEditPlaylist: async (playlist) => {
        const saved = await this.dialogs.showEditPlaylistDialogAsync(playlist);
        if (saved) {
          this.collectionActions.notifyPlaylistsUpdated();
        }
      },
      onCreateSmartPlaylist: async (folder) => {
        const created = await this.dialogs.showEditSmartPlaylistDialogAsync(undefined, folder.path);
        if (created) {
          this.collectionActions.notifyPlaylistsUpdated();
        }
      },
      onEditSmartPlaylist: async (playlist) => {
        const saved = await this.dialogs.showEditSmartPlaylistDialogAsync(playlist);
        if (saved) {
          this.collectionActions.notifyPlaylistsUpdated();
        }
      },
      onCreatePlaylistFolder: async () => {
        const name = await this.dialogs.showInputDialogAsync(
          this.translator.get('create-playlist-folder') || 'Create playlist folder',
          { placeholder: this.translator.get('playlist-folder-name') || 'Folder name' },
        );
        if (name && name.trim()) {
          await this.collectionActions.requestCreatePlaylistFolderAsync(name.trim());
        }
      },
      onRenamePlaylistFolder: async (folder) => {
        const nextName = await this.dialogs.showInputDialogAsync(
          this.translator.get('rename-playlist-folder') || 'Rename playlist folder',
          { initialValue: folder.name, placeholder: this.translator.get('playlist-folder-name') || 'Folder name' },
        );
        if (nextName && nextName.trim() && nextName.trim() !== folder.name) {
          await this.collectionActions.requestRenamePlaylistFolderAsync(folder, nextName.trim());
        }
      },
    });
  }

  private wirePlayerActionHandlers(): void {
    this.unregisterPlayerHandlers = this.playerActions.registerHandlers({
      openEqualizer: () => {
        void this.dialogs.showEqualizerDialogAsync();
      },
      switchPlayerMode: (requestedMode) => {
        const currentMode: PlayerType = this.settings.get('playerType') === 'cover' ? 'cover' : 'full';
        const nextMode: PlayerType = requestedMode ?? (currentMode === 'cover' ? 'full' : 'cover');
        this.settings.set('playerType', nextMode);

        if (nextMode === 'cover') {
          const coverBounds = parseCoverBounds(this.settings.get('coverPlayerPosition'));
          this.desktopWindow?.setPlayerMode('cover', coverBounds, this.settings.get('miniPlayerAlwaysOnTop'));
          void this.router.navigateByUrl('/coverplayer');
        } else {
          const fullBounds = parseFullBounds(this.settings.get('fullPlayerPositionSizeMaximized'));
          this.desktopWindow?.setPlayerMode('full', fullBounds, false);
          void this.router.navigateByUrl('/collection');
        }
      },
      navigateBack: () => {
        void this.router.navigateByUrl('/collection');
      },
      navigateToNowPlaying: () => {
        void this.router.navigateByUrl('/nowplaying');
      },
      navigateToHighlights: () => {
        void this.router.navigateByUrl('/highlights');
      },
      navigateToArtist: (artistName) => {
        this.settings.set('selectedCollectionPage', 0);
        this.settings.set('artistsTabSelectedArtist', artistName);
        void this.router.navigateByUrl('/collection');
      },
    });
  }

  private wireSystemAndWindowEvents(): void {
    // Update album cover accent color when track starts and followAlbumCoverColor is active
    this.subs.add(
      this.playback.playbackStarted$.subscribe(({ track }) => {
        if (!this.settings.get('followAlbumCoverColor') || !this.fs || !this.system) return;
        const artKey = this.settings.albumKeyIndex === '3'
          ? track.albumKey3
          : this.settings.albumKeyIndex === '2'
            ? track.albumKey2
            : track.albumKey;
        const art = artKey ? this.albumArtworkRepository?.getByAlbumKey(artKey) : undefined;
        if (art?.artworkId) {
          const coverPath = this.fs.combinePath([
            this.system.getApplicationDataDirectory(),
            'Cache',
            'CoverArt',
            `${art.artworkId}.jpg`,
          ]);
          void this.themes.updateAlbumCoverAccentFromImageAsync(coverPath);
        }
      }),
    );

    // Sync Windows Taskbar thumbar controls on playback state changes
    const syncTaskbar = () => {
      this.system?.updateTaskbarControls({
        isPlaying: this.playback.canPause,
        playPauseLabel: this.playback.canPause
          ? (this.translator.get('pause') || 'Pause')
          : (this.translator.get('play') || 'Play'),
        nextLabel: this.translator.get('next') || 'Next',
        previousLabel: this.translator.get('previous') || 'Previous',
      });
    };
    this.subs.add(this.playback.playbackStarted$.subscribe(syncTaskbar));
    this.subs.add(this.playback.playbackPaused$.subscribe(syncTaskbar));
    this.subs.add(this.playback.playbackResumed$.subscribe(syncTaskbar));
    this.subs.add(this.playback.playbackStopped$.subscribe(syncTaskbar));
    this.subs.add(
      this.translator.languageChanged$.subscribe(() => {
        syncTaskbar();
        this.system?.updateTrayContextMenu({
          showLabel: this.translator.get('show-dyad') || 'Show Dyad',
          exitLabel: this.translator.get('exit') || 'Exit',
        });
      }),
    );

    if (this.desktopWindow) {
      // Persist window bounds debounced 300ms
      this.subs.add(
        this.desktopWindow.boundsChanged$.subscribe((bounds) => {
          if (this.boundsSaveTimer !== undefined) clearTimeout(this.boundsSaveTimer);
          this.boundsSaveTimer = setTimeout(() => {
            if (this.settings.get('playerType') === 'cover') {
              this.settings.set('coverPlayerPosition', `${Math.round(bounds.x)};${Math.round(bounds.y)}`);
            } else {
              const maxFlag = bounds.isMaximized ? 1 : 0;
              this.settings.set(
                'fullPlayerPositionSizeMaximized',
                `${Math.round(bounds.x)};${Math.round(bounds.y)};${Math.round(bounds.width)};${Math.round(bounds.height)};${maxFlag}`,
              );
            }
          }, 300);
        }),
      );

      this.lifetime.initialize();
    }

    if (this.system) {
      this.subs.add(
        this.system.trayShowRequested$.subscribe(() => {
          this.desktopWindow?.showAndFocus();
        }),
      );

      this.subs.add(
        this.system.trayExitRequested$.subscribe(() => {
          try {
            this.lifetime.performClosingTasks();
          } finally {
            this.desktopWindow?.confirmClose();
          }
        }),
      );

      this.subs.add(
        this.system.keyboardShortcut$.subscribe((shortcut) => {
          void this.handleGlobalShortcutAsync(shortcut);
        }),
      );

      this.subs.add(
        this.system.filesOpened$.subscribe((paths) => {
          void this.handleOpenedFilesAsync(paths);
        }),
      );
    }
  }

  private wireSettingsSync(): void {
    this.subs.add(
      this.settings.changed$.subscribe(({ key, value }) => {
        if (key === 'useSystemTitleBar') {
          this.desktopWindow?.setUseSystemTitleBar(Boolean(value));
        } else if (key === 'showIconInNotificationArea') {
          this.system?.setTrayVisible(Boolean(value), this.settings.get('invertNotificationAreaIconColor'));
        } else if (key === 'invertNotificationAreaIconColor') {
          this.system?.updateTrayIcon(Boolean(value));
        } else if (isAttachableDesktopWindow(this.desktopWindow)) {
          if (key === 'closeToNotificationArea') {
            this.desktopWindow.setCloseToTray?.(Boolean(value));
          } else if (key === 'minimizeToNotificationArea') {
            this.desktopWindow.setMinimizeToTray?.(Boolean(value));
          } else if (key === 'miniPlayerAlwaysOnTop' && this.settings.get('playerType') === 'cover') {
            this.desktopWindow.setAlwaysOnTop(Boolean(value));
          } else if (key === 'miniPlayerLockPosition') {
            this.desktopWindow.setLockPosition?.(Boolean(value));
          }
        }
      }),
    );
  }

  private async handleGlobalShortcutAsync(shortcut: string): Promise<void> {
    if (!shortcut) return;

    if (shortcut === 'Escape') {
      if (this.contextMenuService.isOpen()) {
        this.contextMenuService.close();
      } else if (this.modalService.hasOpenModal()) {
        this.modalService.closeTop();
      } else if (this.playerActions.speedPopoverOpen()) {
        this.playerActions.closeSpeedPopover();
      } else if (this.playerActions.queueDrawerOpen()) {
        this.playerActions.closeQueueDrawer();
      }
      return;
    }

    if (shortcut === 'Space' || shortcut === 'MediaPlayPause') {
      await this.playback.togglePlaybackAsync();
      return;
    }

    if (shortcut === this.settings.get('refreshCollectionShortcut')) {
      this.notifications.show(this.translator.get('refreshing') || 'Refreshing collection...', {
        icon: 'las la-sync',
        severity: 'info',
        animateIcon: true,
        dismissible: false,
      });
      await this.indexer.indexCollectionAsync(false);
      this.notifications.dismiss();
      this.collectionActions.notifyCollectionUpdated();
      return;
    }

    if (shortcut === this.settings.get('skipBackwardShortcut') && this.playback.isPlaying) {
      await this.playback.skipBySecondsAsync(-10);
      return;
    }

    if (shortcut === this.settings.get('skipForwardShortcut') && this.playback.isPlaying) {
      await this.playback.skipBySecondsAsync(10);
      return;
    }

    if (shortcut === this.settings.get('searchShortcut')) {
      if (!this.router.url.startsWith('/collection')) {
        await this.router.navigateByUrl('/collection');
      }
    }
  }

  private async handleOpenedFilesAsync(paths: readonly string[]): Promise<void> {
    if (!paths || paths.length === 0) return;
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

    if (audioFiles.length === 0) return;

    const models: TrackModel[] = [];
    for (let i = 0; i < audioFiles.length; i++) {
      const filePath = audioFiles[i];
      const existing = this.trackRepository?.getTrackByPath(filePath);
      if (existing) {
        models.push(trackEntityToModel(existing));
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

    if (models.length > 0) {
      await this.playback.enqueueAndPlayTracksAsync(models);
      this.desktopWindow?.showAndFocus();
    }
  }
}
