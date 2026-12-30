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
  signal,
  viewChild,
} from '@angular/core';
import { Application, isAndroid } from '@nativescript/core';
import {
  DYAD_MOTION_DURATION,
  DYAD_MOTION_GESTURE,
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
  animatePillIndicatorIn,
  animateSlideFadeIn,
  animateSnapBack,
  animateTapBounce,
  animateTrackSwipeTransition,
  measureNativeRect,
  resolveTrackSwipeDirection,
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
    <div class="m-shell" [style.backgroundColor]="state.surface0()" [style.color]="state.primaryText()">
      <!-- Top App Bar -->
      <header
        class="m-top-bar"
        [style.backgroundColor]="state.surface2()"
        [style.borderBottomColor]="state.borderColor()"
      >
        <div class="m-top-brand">
          <div class="m-top-logo-wrap">
            <img class="m-top-logo-img" [src]="brandMarkSrc" />
          </div>
          <span class="m-top-title dp-font-brand" [style.color]="state.primaryText()">{{ headerTitle() }}</span>
        </div>

        <div class="m-top-actions">
          <div
            class="dp-btn m-icon-touch"
            [style.backgroundColor]="state.remoteLibrary.connectionStatus() === 'connected' ? state.accentSubtle() : 'transparent'"
            (tap)="tapControl($event); state.remoteOpen.set(true)"
          >
            <dp-icon
              name="las la-cloud"
              [size]="20"
              [color]="state.remoteLibrary.connectionStatus() === 'connected' ? state.accentColor() : state.secondaryText()"
            />
          </div>
          <div
            class="dp-btn m-icon-touch"
            [style.backgroundColor]="state.equalizer.isEnabled() ? state.accentSubtle() : 'transparent'"
            (tap)="tapControl($event); state.equalizerOpen.set(true)"
          >
            <dp-icon
              name="las la-sliders-h"
              [size]="20"
              [color]="state.equalizer.isEnabled() ? state.accentColor() : state.secondaryText()"
            />
          </div>
          <div
            class="dp-btn m-icon-touch"
            [style.backgroundColor]="state.indexer.isIndexing() ? state.accentSubtle() : 'transparent'"
            (tap)="tapControl($event); state.scanLibraryAsync(false)"
          >
            <dp-icon
              name="las la-sync"
              [size]="20"
              [color]="state.indexer.isIndexing() ? state.accentColor() : state.secondaryText()"
            />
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

      <!-- Main Active Tab Content (lazy-mounted once per visited tab, toggled via display:none for <5ms switches) -->
      <main class="m-content" #tabContent>
        @if (visitedLibrary()) {
          <div class="m-list-fill" [style.display]="state.activeTab() === 'library' ? 'flex' : 'none'">
            <dp-mobile-library />
          </div>
        }
        @if (visitedSearch()) {
          <div class="m-list-fill" [style.display]="state.activeTab() === 'search' ? 'flex' : 'none'">
            <dp-mobile-search />
          </div>
        }
        @if (visitedPlaylists()) {
          <div class="m-list-fill" [style.display]="state.activeTab() === 'playlists' ? 'flex' : 'none'">
            <dp-mobile-playlists />
          </div>
        }
        @if (visitedSettings()) {
          <div class="m-list-fill" [style.display]="state.activeTab() === 'settings' ? 'flex' : 'none'">
            <dp-mobile-settings />
          </div>
        }
      </main>

      <!-- Floating Compact Mini-Player Card -->
      @if (currentTrack(); as track) {
        <div class="m-mini-wrap" #miniWrap [style.backgroundColor]="state.surface0()">
          <div
            class="m-mini-player"
            [style.backgroundColor]="state.surface2()"
            [style.borderColor]="state.borderDefault()"
          >
            <div class="m-mini-progress-track" [style.backgroundColor]="state.sliderTrackBg()">
              <div
                #miniProgressFill
                class="m-mini-progress-fill"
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
                <div
                  class="m-mini-thumb"
                  #miniThumb
                  [style.backgroundColor]="state.colorForKey(track.albumKey || track.title)"
                  [style.borderColor]="state.borderColor()"
                >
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
                  <dp-icon name="las la-step-backward" [size]="19" [color]="state.secondaryText()" />
                </div>
                <div class="dp-btn m-mini-play-btn" (tap)="tapControl($event); state.playback.togglePlaybackAsync()">
                  <div class="m-mini-play-circle" [style.backgroundColor]="state.accentSoft()">
                    <dp-icon
                      [name]="canPause() ? 'las la-pause' : 'las la-play'"
                      [size]="19"
                      [color]="state.accentColor()"
                    />
                  </div>
                </div>
                <div class="dp-btn m-icon-touch" (tap)="skipMiniAnimated('next', $event)">
                  <dp-icon name="las la-step-forward" [size]="19" [color]="state.primaryText()" />
                </div>
              </div>
            </div>
          </div>
        </div>
      }

      <!-- Bottom 4-Tab Navigation Bar -->
      <nav
        class="m-bottom-nav"
        [style.backgroundColor]="state.surface2()"
        [style.borderTopColor]="state.borderColor()"
      >
        @for (tab of navTabs; track tab.id) {
          <div class="dp-btn m-nav-item" (tap)="selectNavTab(tab.id, navPill)">
            <div
              #navPill
              class="m-nav-icon-pill"
              [style.backgroundColor]="state.activeTab() === tab.id ? state.accentSoft() : 'transparent'"
            >
              <dp-icon
                [name]="tab.icon"
                [size]="21"
                [color]="state.activeTab() === tab.id ? state.accentColor() : state.secondaryText()"
              />
            </div>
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
  private orientationListener: (() => void) | null = null;

  private readonly miniThumbRef = viewChild<ElementRef>('miniThumb');
  private readonly miniWrapRef = viewChild<ElementRef>('miniWrap');
  private readonly miniSwipeContentRef = viewChild<ElementRef>('miniSwipeContent');
  private readonly miniProgressFillRef = viewChild<ElementRef>('miniProgressFill');
  private readonly tabContentRef = viewChild<ElementRef>('tabContent');
  private hadMiniPlayer = false;
  private lastMiniProgressRatio = -1;
  private lastTab: MobileNavTab | null = null;
  private miniPanActive = false;
  private miniLastDx = 0;
  private miniLastTimeMs = 0;
  private miniVelocityX = 0;
  private suppressMiniTapUntil = 0;

  readonly visitedLibrary = signal<boolean>(true);
  readonly visitedSearch = signal<boolean>(false);
  readonly visitedPlaylists = signal<boolean>(false);
  readonly visitedSettings = signal<boolean>(false);

  readonly navTabs: ReadonlyArray<{ id: MobileNavTab; label: string; icon: string }> = [
    { id: 'library', label: 'Library', icon: 'las la-music' },
    { id: 'search', label: 'Search', icon: 'las la-search' },
    { id: 'playlists', label: 'Playlists', icon: 'las la-list' },
    { id: 'settings', label: 'Settings', icon: 'las la-cog' },
  ];

  readonly playbackState = computed(() => this.state.playback.state());
  readonly currentTrack = computed(() => this.playbackState().currentTrack);
  readonly canPause = computed(() => this.playbackState().canPause);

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
      const barBg = this.state.surface2();
      const rootView = Application.getRootView() as unknown as StyleTargetLike | undefined;
      if (rootView) {
        applyDpThemeTokens(rootView, tokens);
      }
      this.state.syncAndroidSystemBarAppearance(isLight, barBg);
    });

    // Keep mini-player thumbnail registered for shared-element hero transitions
    effect(() => {
      const thumbEl = this.miniThumbRef();
      this.state.registerMiniThumbElement(thumbEl ?? null);
    });

    // Switch audio engine polling cadence between 100ms (Now Playing visible) and 250ms (minimized)
    effect(() => {
      this.state.syncAudioPollInterval(this.state.nowPlayingOpen());
    });

    // Update mini-player progress bar using GPU-only scaleX (zero MasonKit layout passes)
    effect(() => {
      const fillEl = this.miniProgressFillRef();
      const nowPlayingOpen = this.state.nowPlayingOpen();
      const pct = this.playbackState().progress.progressPercent;
      if (!fillEl) {
        this.lastMiniProgressRatio = -1;
        return;
      }
      if (nowPlayingOpen) {
        return;
      }
      const ratio = Math.max(0, Math.min(1, (Number.isFinite(pct) ? pct : 0) / 100));
      if (
        this.lastMiniProgressRatio >= 0 &&
        ratio > 0 &&
        ratio < 1 &&
        Math.abs(ratio - this.lastMiniProgressRatio) < 0.002
      ) {
        return;
      }
      this.lastMiniProgressRatio = ratio;
      this.applyMiniProgressScaleX(fillEl, ratio);
    });

    // Slide-fade the mini-player card in when a track first loads
    effect(() => {
      const wrapEl = this.miniWrapRef();
      if (wrapEl && !this.hadMiniPlayer) {
        this.hadMiniPlayer = true;
        animateSlideFadeIn(wrapEl, 20, DYAD_MOTION_DURATION.normal);
      } else if (!wrapEl) {
        this.hadMiniPlayer = false;
      }
    });

    // Lazy-mount visited bottom tabs once & animate snappy GPU slide when switching
    effect(() => {
      const tab = this.state.activeTab();
      if (tab === 'library' && !this.visitedLibrary()) this.visitedLibrary.set(true);
      else if (tab === 'search' && !this.visitedSearch()) this.visitedSearch.set(true);
      else if (tab === 'playlists' && !this.visitedPlaylists()) this.visitedPlaylists.set(true);
      else if (tab === 'settings' && !this.visitedSettings()) this.visitedSettings.set(true);

      const contentEl = this.tabContentRef();
      if (this.lastTab !== null && this.lastTab !== tab && contentEl) {
        animateSlideFadeIn(contentEl, DYAD_MOTION_GESTURE.panelTranslateY, DYAD_MOTION_DURATION.fast);
      }
      this.lastTab = tab;
    });
  }

  selectNavTab(tabId: MobileNavTab, pillEl?: unknown): void {
    if (this.state.activeTab() !== tabId) {
      this.state.activeTab.set(tabId);
      animatePillIndicatorIn(pillEl, DYAD_MOTION_DURATION.fast);
    } else {
      animateTapBounce(pillEl);
    }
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
      DYAD_MOTION_DURATION.micro,
      DYAD_MOTION_DURATION.normal,
      1.0
    );
  }

  onMiniPlayerPan(args: any): void {
    const state = Number(args?.state ?? 0);
    const dx = Number(args?.deltaX ?? 0);
    const dy = Number(args?.deltaY ?? 0);
    const now = Date.now();

    if (state === 1) {
      this.miniPanActive = false;
      this.miniLastDx = 0;
      this.miniLastTimeMs = now;
      this.miniVelocityX = 0;
      return;
    }

    if (state === 2) {
      if (!this.miniPanActive) {
        if (Math.abs(dx) < 10 || Math.abs(dy) > Math.abs(dx)) {
          return;
        }
        this.miniPanActive = true;
      }
      const dt = Math.max(1, now - this.miniLastTimeMs);
      this.miniVelocityX = (dx - this.miniLastDx) / dt;
      this.miniLastDx = dx;
      this.miniLastTimeMs = now;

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
      const finalVelX = this.miniVelocityX;
      this.miniPanActive = false;
      this.miniLastDx = 0;
      this.miniVelocityX = 0;
      this.suppressMiniTapUntil = Date.now() + 260;

      const swipeDir = resolveTrackSwipeDirection(finalDx, finalVelX, 48);
      if (swipeDir) {
        this.skipMiniAnimated(swipeDir);
      } else {
        animateSnapBack(this.miniSwipeContentRef(), DYAD_MOTION_DURATION.fast, 1.0);
      }
    }
  }

  tapControl(event: unknown): void {
    animateTapBounce(event);
  }

  private applyMiniProgressScaleX(fillEl: ElementRef, ratio: number): void {
    try {
      const nsView = fillEl.nativeElement;
      if (!nsView) return;
      if (isAndroid) {
        const nativeView = nsView.android ?? nsView.nativeViewProtected ?? nsView.nativeView;
        if (nativeView && typeof nativeView.setScaleX === 'function') {
          nativeView.setPivotX?.(0);
          nativeView.setScaleX(ratio);
          return;
        }
      }
      nsView.originX = 0;
      nsView.scaleX = ratio;
    } catch {
      // Ignore on detached views
    }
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
    if (typeof Application?.on === 'function' && Application.orientationChangedEvent) {
      this.orientationListener = () => {
        setTimeout(() => this.state.updateScreenMetrics(), 60);
      };
      Application.on(Application.orientationChangedEvent, this.orientationListener);
    }
  }

  ngOnDestroy(): void {
    this.state.registerMiniThumbElement(null);
    if (isAndroid && Application.android && this.backPressedListener) {
      Application.android.off(Application.android.activityBackPressedEvent, this.backPressedListener);
      this.backPressedListener = null;
    }
    if (typeof Application?.off === 'function' && this.orientationListener && Application.orientationChangedEvent) {
      Application.off(Application.orientationChangedEvent, this.orientationListener);
      this.orientationListener = null;
    }
  }
}
