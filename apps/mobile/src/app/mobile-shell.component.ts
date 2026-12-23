import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  NO_ERRORS_SCHEMA,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  viewChild,
} from '@angular/core';
import { Application, isAndroid } from '@nativescript/core';
import {
  DpIconComponent,
  DpModalHostComponent,
  DpNotificationBarComponent,
  StyleTargetLike,
  applyDpThemeTokens,
} from '@dyad/ui';
import { MobileAppStateService, MobileNavTab } from './mobile-app-state.service';
import { MobileEqualizerSheetComponent } from './mobile-equalizer-sheet.component';
import { MobileLibraryComponent } from './mobile-library.component';
import {
  animateSlideFadeIn,
  animateSnapBack,
  animateTapBounce,
  animateTrackSwipeTransition,
  measureNativeRect,
  setNativeDragTransform,
} from './mobile-motion';
import { MobileNowPlayingSheetComponent } from './mobile-now-playing-sheet.component';
import { MobilePlaylistsComponent } from './mobile-playlists.component';
import { MobileRemoteSheetComponent } from './mobile-remote-sheet.component';
import { MobileSearchComponent } from './mobile-search.component';
import { MobileSettingsComponent } from './mobile-settings.component';
import { MobileTrackMenuSheetComponent } from './mobile-track-menu-sheet.component';

@Component({
  selector: 'dp-mobile-shell',
  standalone: true,
  imports: [
    DpIconComponent,
    DpModalHostComponent,
    DpNotificationBarComponent,
    MobileLibraryComponent,
    MobileSearchComponent,
    MobilePlaylistsComponent,
    MobileSettingsComponent,
    MobileNowPlayingSheetComponent,
    MobileEqualizerSheetComponent,
    MobileTrackMenuSheetComponent,
    MobileRemoteSheetComponent,
  ],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="m-shell" [style.backgroundColor]="state.mainBg()" [style.color]="state.primaryText()">
      <!-- Top App Bar -->
      <header
        class="m-top-bar"
        [style.backgroundColor]="state.headerBg()"
        [style.borderBottomColor]="state.borderColor()"
      >
        <div class="m-top-brand">
          <img [src]="brandMarkSrc" style="width: 26; height: 26; flex-shrink: 0;" />
          <span class="m-top-title dp-font-brand" [style.color]="state.primaryText()">{{ headerTitle() }}</span>
        </div>

        <div class="m-top-actions">
          <div class="dp-btn m-icon-touch" (tap)="state.remoteOpen.set(true)">
            <dp-icon
              name="las la-cloud"
              [size]="20"
              [color]="state.remoteLibrary.connectionStatus() === 'connected' ? state.accentColor() : state.secondaryText()"
            />
          </div>
          <div class="dp-btn m-icon-touch" (tap)="state.equalizerOpen.set(true)">
            <dp-icon name="las la-sliders-h" [size]="20" [color]="state.equalizer.isEnabled() ? state.accentColor() : state.secondaryText()" />
          </div>
          <div class="dp-btn m-icon-touch" (tap)="state.scanLibraryAsync(false)">
            <dp-icon name="las la-sync" [size]="20" [color]="state.indexer.isIndexing() ? state.accentColor() : state.secondaryText()" />
          </div>
        </div>
      </header>

      <!-- In-App Notification Banner -->
      @if (state.notificationService.activeNotification(); as notif) {
        <dp-notification-bar
          [message]="notif.message"
          [icon]="notif.icon"
          [severity]="notif.severity"
          [animateIcon]="notif.animateIcon"
          [dismissible]="notif.dismissible"
          (dismissed)="state.notificationService.dismiss()"
        />
      }

      <!-- Main Active Tab Content -->
      <main class="m-content" #tabContent>
        @switch (state.activeTab()) {
          @case ('library') {
            <dp-mobile-library />
          }
          @case ('search') {
            <dp-mobile-search />
          }
          @case ('playlists') {
            <dp-mobile-playlists />
          }
          @case ('settings') {
            <dp-mobile-settings />
          }
        }
      </main>

      <!-- Floating Compact Mini-Player Card -->
      @if (currentTrack(); as track) {
        <div class="m-mini-wrap" #miniWrap [style.backgroundColor]="state.mainBg()">
          <div class="m-mini-player" [style.backgroundColor]="state.footerBg()" [style.borderColor]="state.borderColor()">
            <div class="m-mini-progress-track">
              <div
                class="m-mini-progress-fill"
                [style.width.%]="playbackState().progress.progressPercent"
                [style.backgroundColor]="state.accentColor()"
              ></div>
            </div>

            <div class="m-mini-body">
              <div
                class="dp-btn m-mini-tap-area"
                #miniSwipeContent
                (tap)="openNowPlayingSheet()"
                (pan)="onMiniPlayerPan($event)"
              >
                <div class="m-mini-thumb" #miniThumb [style.backgroundColor]="state.colorForKey(track.albumKey || track.title)">
                  @if (track.artworkId) {
                    <img class="m-mini-img" [src]="track.artworkId" />
                  } @else {
                    <dp-icon name="las la-music" [size]="18" color="#ffffff" />
                  }
                </div>
                <div class="m-track-info">
                  <span class="m-mini-title" [style.color]="state.primaryText()">{{ track.title }}</span>
                  <span class="m-mini-artist" [style.color]="state.secondaryText()">{{ track.artists.join(', ') }}</span>
                </div>
              </div>

              <div class="m-mini-controls">
                <div class="dp-btn m-icon-touch" (tap)="skipMiniAnimated('previous', $event)">
                  <dp-icon name="las la-step-backward" [size]="20" [color]="state.secondaryText()" />
                </div>
                <div class="dp-btn m-icon-touch" (tap)="tapControl($event); state.playback.togglePlaybackAsync()">
                  <dp-icon [name]="playbackState().canPause ? 'las la-pause' : 'las la-play'" [size]="22" [color]="state.primaryText()" />
                </div>
                <div class="dp-btn m-icon-touch" (tap)="skipMiniAnimated('next', $event)">
                  <dp-icon name="las la-step-forward" [size]="20" [color]="state.primaryText()" />
                </div>
              </div>
            </div>
          </div>
        </div>
      }

      <!-- Bottom 4-Tab Navigation Bar -->
      <nav
        class="m-bottom-nav"
        [style.backgroundColor]="state.headerBg()"
        [style.borderTopColor]="state.borderColor()"
      >
        @for (tab of navTabs; track tab.id) {
          <div class="dp-btn m-nav-item" (tap)="state.activeTab.set(tab.id)">
            <dp-icon
              [name]="tab.icon"
              [size]="22"
              [color]="state.activeTab() === tab.id ? state.accentColor() : state.secondaryText()"
            />
            <span
              class="m-nav-label"
              [style.color]="state.activeTab() === tab.id ? state.accentColor() : state.secondaryText()"
            >{{ tab.label }}</span>
          </div>
        }
      </nav>

      <!-- Full-Screen Sheets & Bottom Drawers -->
      <dp-mobile-remote-sheet />
      <dp-mobile-now-playing-sheet />
      <dp-mobile-equalizer-sheet />
      <dp-mobile-track-menu-sheet />
      <dp-modal-host />
    </div>
  `,
})
export class MobileShellComponent implements OnInit, OnDestroy {
  readonly state = inject(MobileAppStateService);
  readonly brandMarkSrc: string;
  private backPressedListener: ((args: any) => void) | null = null;

  private readonly miniThumbRef = viewChild<ElementRef>('miniThumb');
  private readonly miniWrapRef = viewChild<ElementRef>('miniWrap');
  private readonly miniSwipeContentRef = viewChild<ElementRef>('miniSwipeContent');
  private readonly tabContentRef = viewChild<ElementRef>('tabContent');
  private hadMiniPlayer = false;
  private lastTab: MobileNavTab | null = null;
  private miniPanActive = false;
  private miniLastDx = 0;
  private suppressMiniTapUntil = 0;

  readonly navTabs: ReadonlyArray<{ id: MobileNavTab; label: string; icon: string }> = [
    { id: 'library', label: 'Library', icon: 'las la-music' },
    { id: 'search', label: 'Search', icon: 'las la-search' },
    { id: 'playlists', label: 'Playlists', icon: 'las la-list' },
    { id: 'settings', label: 'Settings', icon: 'las la-cog' },
  ];

  readonly playbackState = computed(() => this.state.playback.state());
  readonly currentTrack = computed(() => this.playbackState().currentTrack);

  readonly headerTitle = computed(() => {
    switch (this.state.activeTab()) {
      case 'library':
        return 'Dyad';
      case 'search':
        return 'Search';
      case 'playlists':
        return 'Playlists';
      case 'settings':
        return 'Settings';
    }
  });

  constructor() {
    const base = this.state.system.getBundledAssetsDirectory() || 'assets';
    const sep = base.includes('\\') ? '\\' : '/';
    this.brandMarkSrc = `${base.replace(/[\\/]+$/, '')}${sep}images${sep}mark-64.png`;
    effect(() => {
      const tokens = this.state.appearance.tokens();
      const isLight = this.state.appearance.isUsingLightTheme();
      const rootView = Application.getRootView() as unknown as StyleTargetLike | undefined;
      if (rootView) {
        applyDpThemeTokens(rootView, tokens);
      }
      this.state.syncAndroidSystemBarAppearance(isLight);
    });

    // Keep mini-player thumbnail registered for shared-element hero transitions
    effect(() => {
      const thumbEl = this.miniThumbRef();
      this.state.registerMiniThumbElement(thumbEl ?? null);
    });

    // Slide-fade the mini-player card in when a track first loads
    effect(() => {
      const wrapEl = this.miniWrapRef();
      if (wrapEl && !this.hadMiniPlayer) {
        this.hadMiniPlayer = true;
        animateSlideFadeIn(wrapEl, 24, 240);
      } else if (!wrapEl) {
        this.hadMiniPlayer = false;
      }
    });

    // Subtle slide-fade when switching bottom navigation tabs
    effect(() => {
      const tab = this.state.activeTab();
      const contentEl = this.tabContentRef();
      if (this.lastTab !== null && this.lastTab !== tab && contentEl) {
        animateSlideFadeIn(contentEl, 10, 180);
      }
      this.lastTab = tab;
    });
  }

  openNowPlayingSheet(): void {
    if (Date.now() < this.suppressMiniTapUntil) {
      return;
    }
    const rect = measureNativeRect(this.miniThumbRef());
    this.state.openNowPlaying(rect);
  }

  skipMiniAnimated(direction: 'next' | 'previous', event?: unknown): void {
    if (event) {
      animateTapBounce(event);
    }
    animateTrackSwipeTransition(
      this.miniSwipeContentRef(),
      direction,
      () => {
        if (direction === 'next') {
          void this.state.playback.playNextAsync();
        } else {
          void this.state.playback.playPreviousAsync();
        }
      },
      72,
      120,
      200,
      1.0
    );
  }

  onMiniPlayerPan(args: any): void {
    const state = Number(args?.state ?? 0);
    const dx = Number(args?.deltaX ?? 0);
    const dy = Number(args?.deltaY ?? 0);

    if (state === 1) {
      this.miniPanActive = false;
      this.miniLastDx = 0;
      return;
    }

    if (state === 2) {
      if (!this.miniPanActive) {
        if (Math.abs(dx) < 10 || Math.abs(dy) > Math.abs(dx)) {
          return;
        }
        this.miniPanActive = true;
      }
      this.miniLastDx = dx;
      const clampedDx = Math.max(-110, Math.min(110, dx));
      const alpha = 1 - Math.min(0.4, Math.abs(clampedDx) / 140);
      setNativeDragTransform(this.miniSwipeContentRef(), clampedDx, 0, 0, alpha);
      return;
    }

    if (state === 3 || state === 4) {
      if (!this.miniPanActive) {
        return;
      }
      const finalDx = Number.isFinite(dx) && dx !== 0 ? dx : this.miniLastDx;
      this.miniPanActive = false;
      this.miniLastDx = 0;
      this.suppressMiniTapUntil = Date.now() + 260;

      if (finalDx < -50) {
        this.skipMiniAnimated('next');
      } else if (finalDx > 50) {
        this.skipMiniAnimated('previous');
      } else {
        animateSnapBack(this.miniSwipeContentRef(), 180, 1.0);
      }
    }
  }

  tapControl(event: unknown): void {
    animateTapBounce(event);
  }

  ngOnInit(): void {
    void this.state.initializeAsync();
    if (isAndroid && Application.android) {
      this.backPressedListener = (args: any) => {
        if (this.state.handleBackNavigation()) {
          args.cancel = true;
        }
      };
      Application.android.on(Application.android.activityBackPressedEvent, this.backPressedListener);
    }
  }

  ngOnDestroy(): void {
    this.state.registerMiniThumbElement(null);
    if (isAndroid && Application.android && this.backPressedListener) {
      Application.android.off(Application.android.activityBackPressedEvent, this.backPressedListener);
      this.backPressedListener = null;
    }
  }
}
