import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Inject,
  Input,
  NO_ERRORS_SCHEMA,
  OnDestroy,
  Optional,
  ViewChild,
  ViewEncapsulation,
  computed,
  effect,
  signal,
} from '@angular/core';
import { Subscription } from 'rxjs';
import {
  AppearanceService,
  DYAD_DESKTOP_WINDOW,
  IDesktopWindow,
  NowPlayingTab,
  PlaybackService,
  SettingsService,
  TranslatorService,
} from '@dyad/core';
import {
  DYAD_MOTION_DURATION,
  DYAD_MOTION_EASING,
  DpIconComponent,
  DpWindowControlsComponent,
  animateDyadCrossfade,
  prefersReducedMotion,
  unwrapMotionTarget,
} from '@dyad/ui';
import { CollectionPlaybackPaneComponent } from './collection-playback-pane.component';
import { NowPlayingArtistInfoComponent } from './now-playing-artist-info.component';
import { NowPlayingLyricsComponent } from './now-playing-lyrics.component';
import { NowPlayingNothingPlayingComponent } from './now-playing-nothing-playing.component';
import { NowPlayingShowcaseComponent } from './now-playing-showcase.component';
import { PlayerActionsService } from './player-actions.service';
import { PlayerMediaHelperService } from './player-media-helper.service';
import { DpWindowDragRegionDirective } from '../chrome/window-drag-region.directive';

type NowPlayingSubPage = Exclude<NowPlayingTab, 'nothing-playing'>;

/**
 * Full-window immersive Now Playing experience (`/nowplaying`).
 * Features dynamic album-art / artist-image backdrop with dark/light scrim,
 * Back button, 3 sub-page tabs (Showcase / Lyrics / Artist Info), custom window controls,
 * and an auto-hiding bottom playback dock.
 */
@Component({
  selector: 'dp-now-playing',
  standalone: true,
  imports: [
    DpIconComponent,
    DpWindowControlsComponent,
    CollectionPlaybackPaneComponent,
    NowPlayingNothingPlayingComponent,
    NowPlayingShowcaseComponent,
    NowPlayingLyricsComponent,
    NowPlayingArtistInfoComponent,
    DpWindowDragRegionDirective,
  ],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: `
    <div
      class="dp-np-root"
      (pointermove)="onUserActivity()"
      (pointerdown)="onUserActivity()"
    >
      <!-- Full-window Immersive Backdrop -->
      @if (backdropImagePath()) {
        <img class="dp-np-backdrop-img" [src]="backdropImagePath()" />
      }
      <div
        class="dp-np-backdrop-scrim"
        [class.dp-np-backdrop-scrim-light]="isLightTheme()"
      ></div>

      <!-- Foreground Chrome & Content -->
      <div class="dp-np-shell">
        <!-- Top Header -->
        <div
          #npHeader
          class="dp-np-header"
        >
          <!-- Back to Collection -->
          <div class="dp-btn dp-np-back-btn" (tap)="onNavigateBack()">
            <dp-icon name="las la-arrow-left" [size]="18" />
          </div>

          <!-- 3 Sub-page Tabs -->
          @if (hasActiveTrack()) {
            <div class="dp-np-tabs">
              @for (tab of subPageTabs; track tab.id) {
                <div
                  class="dp-btn dp-np-tab"
                  [class.dp-np-tab-active]="activeTab() === tab.id"
                  (tap)="selectTab(tab.id)"
                >
                  <span
                    class="dp-np-tab-label"
                    [class.dp-np-tab-label-active]="activeTab() === tab.id"
                  >{{ t(tab.labelKey, tab.fallback) }}</span>
                  @if (activeTab() === tab.id) {
                    <div class="dp-np-tab-indicator" [style.backgroundColor]="accentColor()"></div>
                  }
                </div>
              }
            </div>
          }

          <!-- Draggable Window Spacer -->
          <div
            class="dp-np-drag-spacer"
            dpWindowDragRegion
            [dpDragHasMaximize]="controlsVisible()"
            [dpDragRightInset]="8"
          ></div>

          <!-- Switch to Cover Player -->
          <div class="dp-btn dp-np-header-btn" (tap)="onSwitchToCoverPlayer()">
            <dp-icon name="las la-compress-arrows-alt" [size]="16" />
          </div>

          <!-- Custom Window Controls Slot -->
          @if (!settingsState().useSystemTitleBar) {
            <dp-window-controls
              [isMaximized]="isMaximized()"
              [highContrast]="!isLightTheme()"
              (minimizeClick)="onMinimize()"
              (maximizeRestoreClick)="onToggleMaximize()"
              (closeClick)="onClose()"
            />
          }
        </div>

        <!-- Active Sub-page Content -->
        <div #npContent class="dp-np-content">
          @if (!hasActiveTrack()) {
            <dp-now-playing-nothing-playing />
          } @else if (activeTab() === 'showcase') {
            <dp-now-playing-showcase />
          } @else if (activeTab() === 'lyrics') {
            <dp-now-playing-lyrics />
          } @else {
            <dp-now-playing-artist-info />
          }
        </div>

        <!-- Persistent Auto-hiding Bottom Playback Controls Bar (kept mounted so stage never jumps!) -->
        <div #npFooter class="dp-np-footer">
          <dp-collection-playback-pane
            [active]="controlsVisible()"
            [showVisualizer]="true"
            [visualizerHeight]="40"
            [showHighlightsButton]="true"
            [translucent]="!isLightTheme()"
          />
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      dp-now-playing {
        display: flex;
        flex-direction: column;
        width: 100%;
        height: 100%;
        flex-grow: 1;
        min-height: 0;
      }

      .dp-np-root {
        position: relative;
        display: flex;
        flex-direction: column;
        width: 100%;
        height: 100%;
        flex-grow: 1;
        min-height: 0;
        background-color: var(--theme-main-background);
        overflow: hidden;
      }

      .dp-np-backdrop-img {
        position: absolute;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
        opacity: 0.22;
      }

      .dp-np-backdrop-scrim {
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        background-color: var(--dp-scrim-strong);
      }

      .dp-np-backdrop-scrim-light {
        background-color: rgba(246, 247, 251, 0.86);
      }

      .dp-np-shell {
        position: relative;
        display: flex;
        flex-direction: column;
        width: 100%;
        height: 100%;
        flex-grow: 1;
        min-height: 0;
      }

      .dp-np-header {
        display: flex;
        flex-direction: row;
        align-items: center;
        width: 100%;
        height: 46;
        flex-shrink: 0;
        padding: 0 8;
        gap: 8;
        background-color: transparent;
      }

      .dp-np-back-btn {
        width: 38;
        height: 36;
        border-radius: 6;
        background-color: transparent;
        color: var(--theme-primary-text);
      }

      .dp-np-back-btn:hover {
        background-color: var(--theme-hovered-item-background);
      }

      .dp-np-tabs {
        display: flex;
        flex-direction: row;
        align-items: center;
        height: 100%;
        gap: 4;
        flex-shrink: 0;
      }

      .dp-np-tab {
        position: relative;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        height: 36;
        padding: 0 14;
        border-radius: 6;
        background-color: transparent;
      }

      .dp-np-tab:hover {
        background-color: var(--theme-hovered-item-background);
      }

      .dp-np-tab-label {
        font-size: 14;
        font-weight: 500;
        color: var(--theme-tab-text);
      }

      .dp-np-tab-label-active {
        font-weight: 700;
        color: var(--theme-selected-tab-text);
      }

      .dp-np-tab-indicator {
        position: absolute;
        left: 14;
        right: 14;
        bottom: 2;
        height: 2;
        border-radius: 1;
      }

      .dp-np-drag-spacer {
        flex-grow: 1;
        height: 100%;
        background-color: transparent;
      }

      .dp-np-header-btn {
        width: 36;
        height: 32;
        border-radius: 6;
        background-color: transparent;
        color: var(--theme-window-button-icon);
      }

      .dp-np-header-btn:hover {
        background-color: var(--theme-hovered-item-background);
      }

      .dp-np-content {
        display: flex;
        flex-direction: column;
        flex-grow: 1;
        width: 100%;
        min-height: 0;
      }

      .dp-np-footer {
        display: flex;
        flex-direction: column;
        width: 100%;
        flex-shrink: 0;
      }
    `,
  ],
})
export class NowPlayingComponent implements OnDestroy {
  @ViewChild('npHeader') npHeaderRef?: ElementRef<unknown>;
  @ViewChild('npContent') npContentRef?: ElementRef<unknown>;
  @ViewChild('npFooter') npFooterRef?: ElementRef<unknown>;

  readonly subPageTabs: ReadonlyArray<{ id: NowPlayingSubPage; labelKey: string; fallback: string }> = [
    { id: 'showcase', labelKey: 'showcase', fallback: 'Showcase' },
    { id: 'lyrics', labelKey: 'lyrics', fallback: 'Lyrics' },
    { id: 'artist-info', labelKey: 'artist-information', fallback: 'Artist info' },
  ];

  readonly activeTab = signal<NowPlayingSubPage>('showcase');
  readonly controlsVisible = signal<boolean>(true);
  readonly isMaximized = signal<boolean>(false);

  private hideTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly subs = new Subscription();
  private lastControlsVisible = true;

  @Input()
  set initialTab(tab: NowPlayingSubPage) {
    if (tab === 'showcase' || tab === 'lyrics' || tab === 'artist-info') {
      this.activeTab.set(tab);
    }
  }

  readonly settingsState = computed(() => this.settings.settings());
  readonly currentTrack = computed(() => this.playbackService.state().currentTrack);
  readonly hasActiveTrack = computed<boolean>(() => this.currentTrack() !== undefined);
  readonly isLightTheme = computed<boolean>(() => this.appearanceService.isUsingLightTheme());

  readonly accentColor = computed(
    () => this.appearanceService.tokens()['--theme-accent-color'] ?? '#4883e0',
  );

  readonly backdropImagePath = computed<string>(() => {
    const track = this.currentTrack();
    if (!track) return '';
    if (this.settingsState().showArtistImagesAsBackground) {
      const artistImg = this.mediaHelper.resolveArtistImagePath(
        track.rawFirstArtist || track.artists[0],
      );
      if (artistImg) {
        return artistImg;
      }
    }
    return this.mediaHelper.resolveTrackCoverArtPath(track);
  });

  constructor(
    private readonly playbackService: PlaybackService,
    private readonly settings: SettingsService,
    private readonly appearanceService: AppearanceService,
    private readonly translator: TranslatorService,
    private readonly playerActions: PlayerActionsService,
    private readonly mediaHelper: PlayerMediaHelperService,
    @Optional() @Inject(DYAD_DESKTOP_WINDOW) private readonly desktopWindow?: IDesktopWindow,
  ) {
    if (this.desktopWindow) {
      this.subs.add(
        this.desktopWindow.isMaximized$.subscribe((max) => this.isMaximized.set(max)),
      );
    }

    effect(() => {
      const keepVisible = this.settingsState().keepPlaybackControlsVisibleOnNowPlayingPage;
      const hasTrack = this.hasActiveTrack();
      if (keepVisible || !hasTrack) {
        this.clearHideTimer();
        this.controlsVisible.set(true);
      } else {
        this.scheduleAutoHide();
      }
    });

    effect(() => {
      const visible = this.controlsVisible();
      if (visible === this.lastControlsVisible) {
        return;
      }
      this.lastControlsVisible = visible;
      this.animateChromeVisibility(visible);
    });
  }

  private animateChromeVisibility(visible: boolean): void {
    const targetOpacity = visible ? 1 : 0;
    for (const ref of [this.npHeaderRef, this.npFooterRef]) {
      const el = unwrapMotionTarget(ref) as {
        nodeType?: number;
        style?: { opacity?: string; pointerEvents?: string };
        opacity?: number;
        animate?: (...args: unknown[]) => unknown;
      } | null;
      if (!el) continue;

      if (typeof el.nodeType === 'number') {
        if (el.style) {
          el.style.opacity = String(targetOpacity);
          el.style.pointerEvents = visible ? '' : 'none';
        }
        if (!prefersReducedMotion() && typeof el.animate === 'function') {
          try {
            el.animate(
              [{ opacity: visible ? 0 : 1 }, { opacity: targetOpacity }],
              {
                duration: DYAD_MOTION_DURATION.normal,
                easing: DYAD_MOTION_EASING.smooth.css,
                fill: 'backwards',
              },
            );
          } catch {
            // Final inline opacity is already applied above.
          }
        }
        continue;
      }

      if (typeof el.animate === 'function') {
        try {
          void Promise.resolve(
            el.animate({
              opacity: targetOpacity,
              duration: DYAD_MOTION_DURATION.normal,
              curve: DYAD_MOTION_EASING.smooth.nsCurve,
            }),
          ).catch(() => {
            el.opacity = targetOpacity;
          });
        } catch {
          el.opacity = targetOpacity;
        }
      } else {
        el.opacity = targetOpacity;
      }
    }
  }

  ngOnDestroy(): void {
    this.clearHideTimer();
    this.subs.unsubscribe();
  }

  t(key: string, fallback: string): string {
    const val = this.translator.get(key);
    return val === key ? fallback : val;
  }

  selectTab(tab: NowPlayingSubPage): void {
    if (this.activeTab() !== tab) {
      this.activeTab.set(tab);
      animateDyadCrossfade(this.npContentRef, { duration: DYAD_MOTION_DURATION.fast, fromY: 6 });
    }
    this.onUserActivity();
  }

  onUserActivity(): void {
    this.controlsVisible.set(true);
    if (
      this.settingsState().keepPlaybackControlsVisibleOnNowPlayingPage ||
      !this.hasActiveTrack()
    ) {
      this.clearHideTimer();
      return;
    }
    this.scheduleAutoHide();
  }

  onNavigateBack(): void {
    this.playerActions.navigateBack();
  }

  onSwitchToCoverPlayer(): void {
    this.playerActions.switchPlayerMode('cover');
  }

  onMinimize(): void {
    this.desktopWindow?.minimize();
  }

  onToggleMaximize(): void {
    this.desktopWindow?.toggleMaximize();
  }

  onClose(): void {
    this.desktopWindow?.close();
  }

  private scheduleAutoHide(): void {
    this.clearHideTimer();
    this.hideTimer = setTimeout(() => {
      if (
        !this.settingsState().keepPlaybackControlsVisibleOnNowPlayingPage &&
        this.hasActiveTrack()
      ) {
        this.controlsVisible.set(false);
      }
    }, 5000);
  }

  private clearHideTimer(): void {
    if (this.hideTimer !== null) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
  }
}
