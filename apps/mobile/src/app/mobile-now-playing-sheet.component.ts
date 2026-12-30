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
import {
  NsCollectionItemActionEventData,
  NsCollectionItemTapEventData,
  isAndroid,
} from '@nativescript/core';
import { LoopMode, LyricsParser, TrackModel } from '@dyad/core';
import {
  DYAD_MOTION_DURATION,
  DYAD_MOTION_GESTURE,
  DpDrawerComponent,
  DpIconComponent,
  DpLoveComponent,
  DpWaveProgressComponent,
} from '@dyad/ui';
import { MobileAppStateService } from './mobile-app-state.service';
import {
  TrackRowCollectionItem,
  buildTrackRowTemplates,
  toCollectionHexColor,
} from './mobile-collection-templates';
import {
  animateCrossfadeScaleIn,
  animateRowTap,
  animateScaleSpring,
  animateSharedHeroIn,
  animateSharedHeroOut,
  animateSlideFadeIn,
  animateSnapBack,
  animateTapBounce,
  animateTrackSwipeTransition,
  computeDismissDragVisuals,
  resolveTrackSwipeDirection,
  setNativeDragTransform,
  shouldDismissSheet,
} from './mobile-motion';

@Component({
  selector: 'dp-mobile-now-playing-sheet',
  standalone: true,
  imports: [
    DpIconComponent,
    DpWaveProgressComponent,
    DpLoveComponent,
    DpDrawerComponent,
  ],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (hasOpenedOnce()) {
      <div
        class="m-np-overlay"
        #npOverlay
        [style.display]="state.nowPlayingOpen() ? 'flex' : 'none'"
        [style.backgroundColor]="state.surface0()"
      >
        <!-- Layered Ambient Backdrop & Subtle Scrim (zero blur/GPU stall) -->
        <div class="m-np-ambient" [style.backgroundColor]="ambientBackdropColor()"></div>
        <div class="m-np-scrim" [style.backgroundColor]="ambientScrimColor()"></div>

        <!-- Foreground Interactive Layer -->
        <div class="m-np-foreground">
          <!-- Drag handle affordance -->
          <div class="m-np-grabber-row" (pan)="onNowPlayingPan($event, false)">
            <div class="m-np-grabber" [style.backgroundColor]="state.borderStrong()"></div>
          </div>

          <!-- Header -->
          <div class="m-np-header" (pan)="onNowPlayingPan($event, false)">
            <div class="dp-btn m-icon-touch" (tap)="tapAndClose($event)">
              <dp-icon name="las la-angle-down" [size]="22" [color]="state.primaryText()" />
            </div>
            <div class="m-np-header-center">
              <span class="m-np-header-title" [style.color]="state.secondaryText()">NOW PLAYING</span>
              @if (qualityLabel()) {
                <div
                  class="m-np-quality-pill"
                  [style.backgroundColor]="state.accentSubtle()"
                  [style.borderColor]="state.borderAccent()"
                >
                  <span class="m-np-quality-badge" [style.color]="state.accentColor()">{{ qualityLabel() }}</span>
                </div>
              }
            </div>
            <div
              class="dp-btn m-icon-touch"
              [style.backgroundColor]="state.equalizer.isEnabled() ? state.accentSubtle() : 'transparent'"
              (tap)="tapEqualizer($event)"
            >
              <dp-icon
                name="las la-sliders-h"
                [size]="20"
                [color]="state.equalizer.isEnabled() ? state.accentColor() : state.primaryText()"
              />
            </div>
          </div>

          <!-- Cover Art OR Lyrics Panel (swipe down to minimize, swipe left/right to skip track) -->
          <div class="m-np-stage" (pan)="onNowPlayingPan($event, !showLyrics())">
            @if (!showLyrics()) {
              <div
                class="m-np-art"
                #npArt
                [style.width]="state.nowPlayingArtSize()"
                [style.height]="state.nowPlayingArtSize()"
                [style.backgroundColor]="coverFallbackColor()"
                [style.borderColor]="state.borderDefault()"
              >
                @if (currentTrack()?.artworkId) {
                  <img class="m-np-art-img" [src]="currentTrack()!.artworkId" />
                } @else {
                  <dp-icon name="las la-music" [size]="76" color="#ffffff" />
                }
              </div>
            } @else {
              <scroll class="m-np-lyrics-scroll" #npLyrics>
                <div class="m-np-lyrics-box">
                  @if (state.lyricsLoading()) {
                    <span class="m-np-lyrics-empty" [style.color]="state.secondaryText()">Loading lyrics...</span>
                  } @else if (syncedLines().length > 0) {
                    @for (line of syncedLines(); track $index) {
                      <div
                        class="dp-btn m-lyric-line"
                        [style.backgroundColor]="$index === activeLyricIndex() ? state.accentSubtle() : 'transparent'"
                        (tap)="seekTo(line.startTimeSeconds)"
                      >
                        <span
                          [class]="$index === activeLyricIndex() ? 'm-lyric-text-active' : 'm-lyric-text'"
                          [style.color]="$index === activeLyricIndex() ? state.accentColor() : state.secondaryText()"
                        >{{ line.text }}</span>
                      </div>
                    }
                  } @else if (plainLyrics()) {
                    <span class="m-np-lyrics-plain" [style.color]="state.primaryText()">{{ plainLyrics() }}</span>
                  } @else {
                    <span class="m-np-lyrics-empty" [style.color]="state.secondaryText()">No lyrics available for this track.</span>
                  }
                </div>
              </scroll>
            }
          </div>

          <!-- Track Info + Love (choreographed with artwork on horizontal track swipes; zero star ratings) -->
          <div class="m-np-meta-block" #npMetaBlock (pan)="onNowPlayingPan($event, true)">
            <div class="m-np-meta-row">
              <div class="m-np-meta-text">
                <span class="m-np-title" [style.color]="state.primaryText()">{{ currentTrack()?.title || 'Nothing Playing' }}</span>
                <span class="m-np-artist" [style.color]="state.secondaryText()">{{ currentTrack()?.artists?.join(', ') || '' }}</span>
              </div>
              <div class="m-np-feedback">
                <dp-love
                  [love]="currentTrack()?.love ?? 0"
                  [size]="22"
                  [accentColor]="state.accentColor()"
                  (loveChange)="state.updateCurrentTrackLove($event)"
                />
              </div>
            </div>

            @if (currentTrack()?.albumTitle) {
              <div class="m-np-album-row">
                <span class="m-np-album" [style.color]="state.mutedText()">{{ currentTrack()!.albumTitle }}</span>
              </div>
            }
          </div>

          <!-- Scrubber (Native Material 3 / UIKit Slider by default, optional Wave Progress) -->
          <div class="m-np-scrubber">
            @if (state.useWaveScrubber()) {
              <dp-wave-progress
                [progressSeconds]="progressSeconds()"
                [totalSeconds]="totalSeconds()"
                [isPlaying]="canPause()"
                [showWave]="true"
                [thick]="true"
                [accentColor]="state.accentColor()"
                (seekSeconds)="seekTo($event)"
              />
            } @else {
              <M3Slider
                #npSlider
                class="m-np-slider"
                [minValue]="0"
                [maxValue]="sliderMaxSeconds()"
                [color]="state.accentColor()"
                [trackFillColor]="state.accentColor()"
                [thumbColor]="state.accentColor()"
                [trackBackgroundColor]="state.sliderTrackBg()"
                (loaded)="onSliderLoaded($event)"
                (valueChange)="onSliderValueChange($event)"
              />
            }
            <div class="m-np-times">
              <span class="m-time-text" [style.color]="state.secondaryText()">{{ state.formatDuration(displayedProgressSeconds()) }}</span>
              <span class="m-time-text m-time-text-right" [style.color]="state.secondaryText()">{{ state.formatDuration(totalSeconds()) }}</span>
            </div>
          </div>

          <!-- Touch Transport Controls -->
          <div class="m-np-controls">
            <div
              class="dp-btn m-icon-touch"
              [style.backgroundColor]="isShuffled() ? state.accentSoft() : 'transparent'"
              (tap)="tapShuffle($event)"
            >
              <dp-icon
                name="las la-random"
                [size]="21"
                [color]="isShuffled() ? state.accentColor() : state.secondaryText()"
              />
            </div>
            <div class="dp-btn m-np-transport-btn" (tap)="skipTrackAnimated('previous', $event)">
              <dp-icon name="las la-step-backward" [size]="28" [color]="state.primaryText()" />
            </div>
            <div
              class="dp-btn m-np-play-circle"
              [style.backgroundColor]="state.accentColor()"
              (tap)="togglePlayWithBounce($event)"
            >
              <dp-icon
                [name]="canPause() ? 'las la-pause' : 'las la-play'"
                [size]="30"
                [color]="state.primaryButtonText()"
              />
            </div>
            <div class="dp-btn m-np-transport-btn" (tap)="skipTrackAnimated('next', $event)">
              <dp-icon name="las la-step-forward" [size]="28" [color]="state.primaryText()" />
            </div>
            <div
              class="dp-btn m-icon-touch"
              [style.backgroundColor]="loopMode() !== LoopMode.None ? state.accentSoft() : 'transparent'"
              (tap)="tapLoop($event)"
            >
              <dp-icon
                [name]="loopIcon()"
                [size]="21"
                [color]="loopMode() !== LoopMode.None ? state.accentColor() : state.secondaryText()"
              />
            </div>
          </div>

          <!-- Bottom Action Bar (Lyrics / Queue / EQ) -->
          <div class="m-np-actions">
            <div
              class="dp-btn m-np-action-btn"
              [style.backgroundColor]="showLyrics() ? state.accentSoft() : 'transparent'"
              [style.borderColor]="showLyrics() ? state.borderAccent() : 'transparent'"
              (tap)="toggleLyrics($event)"
            >
              <dp-icon name="las la-microphone" [size]="18" [color]="showLyrics() ? state.accentColor() : state.secondaryText()" />
              <span class="m-np-action-label" [style.color]="showLyrics() ? state.accentColor() : state.secondaryText()">Lyrics</span>
            </div>
            <div
              class="dp-btn m-np-action-btn"
              [style.backgroundColor]="state.queueOpen() ? state.accentSoft() : 'transparent'"
              [style.borderColor]="state.queueOpen() ? state.borderAccent() : 'transparent'"
              (tap)="tapQueue($event)"
            >
              <dp-icon name="las la-list-ul" [size]="18" [color]="state.queueOpen() ? state.accentColor() : state.secondaryText()" />
              <span class="m-np-action-label" [style.color]="state.queueOpen() ? state.accentColor() : state.secondaryText()">Queue ({{ queueLength() }})</span>
            </div>
            <div
              class="dp-btn m-np-action-btn"
              [style.backgroundColor]="state.equalizer.isEnabled() ? state.accentSoft() : 'transparent'"
              [style.borderColor]="state.equalizer.isEnabled() ? state.borderAccent() : 'transparent'"
              (tap)="tapEqualizer($event)"
            >
              <dp-icon name="las la-sliders-h" [size]="18" [color]="state.equalizer.isEnabled() ? state.accentColor() : state.secondaryText()" />
              <span class="m-np-action-label" [style.color]="state.equalizer.isEnabled() ? state.accentColor() : state.secondaryText()">EQ</span>
            </div>
          </div>
        </div>

        <!-- Queue Bottom Sheet (lazy-mounted only while open so opening Now Playing never builds 47+ hidden rows) -->
        <dp-drawer
          position="bottom"
          [size]="420"
          [title]="'Playback Queue (' + queueLength() + ')'"
          [open]="state.queueOpen()"
          (openChange)="state.queueOpen.set($event)"
        >
          @if (state.queueOpen()) {
            <div class="m-list-fill">
              <NsCollectionView
                class="m-collection-fill"
                [templates]="queueTemplates()"
                [items]="queueItems()"
                [rowHeight]="62"
                [spanCount]="1"
                [itemSpacing]="0"
                [contentInsetBottom]="12"
                [backgroundColor]="'#00000000'"
                (itemTap)="onQueueItemTap($event)"
                (itemAction)="onQueueItemAction($event)"
              />
            </div>
          }
        </dp-drawer>
      </div>
    }
  `,
})
export class MobileNowPlayingSheetComponent implements OnInit, OnDestroy {
  readonly state = inject(MobileAppStateService);
  readonly LoopMode = LoopMode;

  readonly hasOpenedOnce = signal<boolean>(false);
  readonly showLyrics = signal<boolean>(false);
  readonly isUserScrubbing = signal<boolean>(false);
  readonly scrubPreviewSeconds = signal<number | null>(null);

  private readonly npOverlayRef = viewChild<ElementRef>('npOverlay');
  private readonly npArtRef = viewChild<ElementRef>('npArt');
  private readonly npMetaBlockRef = viewChild<ElementRef>('npMetaBlock');
  private readonly npLyricsRef = viewChild<ElementRef>('npLyrics');
  private readonly npSliderRef = viewChild<ElementRef>('npSlider');

  private wasOpen = false;
  private isClosing = false;
  private heroAnimatingUntil = 0;
  private lastCanPause: boolean | null = null;
  private lastShowLyrics: boolean | null = null;
  private pauseSettleTimer: ReturnType<typeof setTimeout> | null = null;
  private isProgrammaticSliderSync = false;
  private sliderTouchListenerAttached = false;
  private sliderTouchListenerRef: unknown = null;
  private panAxis: 'none' | 'vertical' | 'horizontal' = 'none';
  private lastPanDx = 0;
  private lastPanDy = 0;
  private lastPanTimeMs = 0;
  private panVelocityX = 0;
  private panVelocityY = 0;

  readonly trackByPath = (_index: number, item: TrackModel): string => item.path;

  readonly playbackState = computed(() => this.state.playback.state());
  readonly currentTrack = computed(() => this.playbackState().currentTrack);
  readonly canPause = computed(() => this.playbackState().canPause);
  readonly isShuffled = computed(() => this.playbackState().isShuffled);
  readonly loopMode = computed(() => this.playbackState().loopMode);
  readonly queue = computed(() => this.playbackState().queue);
  readonly queueLength = computed(() => this.queue().length);
  readonly progressSeconds = computed(() => this.playbackState().progress.progressSeconds || 0);
  readonly totalSeconds = computed(() => this.playbackState().progress.totalSeconds || 0);
  readonly qualityLabel = computed(() => this.state.formatAudioQuality(this.currentTrack()));
  readonly sliderMaxSeconds = computed(() => Math.max(1, this.totalSeconds()));
  readonly sliderValueSeconds = computed(() =>
    Math.min(this.sliderMaxSeconds(), Math.max(0, this.progressSeconds()))
  );
  readonly displayedProgressSeconds = computed(
    () => this.scrubPreviewSeconds() ?? this.progressSeconds()
  );

  readonly syncedLines = computed(() => this.state.currentLyrics()?.syncedLines ?? []);
  readonly plainLyrics = computed(() => this.state.currentLyrics()?.plainText ?? '');
  readonly activeLyricIndex = computed(() =>
    this.showLyrics() ? LyricsParser.getActiveLineIndex(this.syncedLines(), this.progressSeconds()) : -1
  );

  readonly coverFallbackColor = computed(() => {
    const t = this.currentTrack();
    return this.state.colorForKey(t?.albumKey || t?.title || 'dyad');
  });

  readonly ambientBackdropColor = computed(() => {
    const t = this.currentTrack();
    const baseHex = t?.artworkId ? this.state.accentColor() : this.coverFallbackColor();
    return this.state.ambientTintForColor(baseHex);
  });

  readonly ambientScrimColor = computed(() =>
    this.state.isLightTheme() ? 'rgba(246, 247, 251, 0.35)' : 'rgba(10, 12, 18, 0.28)'
  );

  readonly loopIcon = computed(() =>
    this.loopMode() === LoopMode.One ? 'las la-redo-alt' : 'las la-sync'
  );

  readonly queueTemplates = computed(() =>
    buildTrackRowTemplates(this.state.collectionThemeColors(), 62)
  );

  readonly queueItems = computed<readonly TrackRowCollectionItem[]>(() => {
    if (!this.state.queueOpen()) {
      return [];
    }
    const activePath = this.currentTrack()?.path ?? '';
    const selectedBg = toCollectionHexColor(this.state.selectedBg(), '#267c3aed');
    const accentColor = toCollectionHexColor(this.state.accentColor(), '#7c3aed');
    const primaryText = toCollectionHexColor(this.state.primaryText(), '#f4f6fb');
    return this.queue().map((track) => {
      const isCurrent = activePath === track.path;
      const hasArtwork = Boolean(track.artworkId);
      return {
        path: track.path,
        title: track.title,
        subtitle: track.artists.join(', '),
        duration: this.state.formatDuration(track.durationInSeconds),
        artworkSrc: track.artworkId || '',
        hasArtwork,
        noArtwork: !hasArtwork,
        fallbackColor: toCollectionHexColor(this.state.colorForKey(track.albumKey || track.title), '#7c3aed'),
        rowBg: isCurrent ? selectedBg : '#00000000',
        titleColor: isCurrent ? accentColor : primaryText,
        isCurrent,
        thumbGlyph: isCurrent ? '▶' : '♪',
      };
    });
  });

  constructor() {
    // Lazy-mount Now Playing overlay on first open and keep mounted across reopens for 90Hz instant reopen
    effect(() => {
      if (this.state.nowPlayingOpen() && !this.hasOpenedOnce()) {
        this.hasOpenedOnce.set(true);
      }
    });

    // Open animation: GPU slide overlay + FLIP shared-element hero from mini-player thumbnail
    effect(() => {
      const open = this.state.nowPlayingOpen();
      const overlayEl = this.npOverlayRef();
      const artEl = this.npArtRef();

      if (open && overlayEl && !this.wasOpen) {
        this.wasOpen = true;
        this.isClosing = false;
        this.lastShowLyrics = this.showLyrics();
        const playing = this.canPause();
        this.lastCanPause = playing;

        // Reset any exit transforms left from previous close before animating in
        this.resetViewTransform(overlayEl);
        if (artEl) {
          this.resetViewTransform(artEl);
        }

        animateSlideFadeIn(overlayEl, 22, DYAD_MOTION_DURATION.screen);
        if (artEl) {
          const fromRect = this.state.nowPlayingHeroRect();
          this.heroAnimatingUntil = Date.now() + DYAD_MOTION_DURATION.sheet + 20;
          animateSharedHeroIn(artEl, fromRect, DYAD_MOTION_DURATION.sheet);

          if (!playing) {
            this.clearPauseSettleTimer();
            this.pauseSettleTimer = setTimeout(() => {
              const latestArt = this.npArtRef();
              if (
                this.state.nowPlayingOpen() &&
                !this.isClosing &&
                !this.showLyrics() &&
                !this.canPause() &&
                latestArt
              ) {
                animateScaleSpring(latestArt, 0.94, DYAD_MOTION_DURATION.normal);
              }
            }, DYAD_MOTION_DURATION.sheet + 30);
          }
        }
      } else if (!open) {
        this.wasOpen = false;
        this.isClosing = false;
        this.lastCanPause = null;
        this.lastShowLyrics = null;
        this.isUserScrubbing.set(false);
        this.scrubPreviewSeconds.set(null);
        this.panAxis = 'none';
        this.clearPauseSettleTimer();
        if (overlayEl) {
          this.resetViewTransform(overlayEl);
        }
        if (artEl) {
          this.resetViewTransform(artEl);
        }
      }
    });

    // Programmatically sync M3Slider position without triggering feedback seeks
    effect(() => {
      const open = this.state.nowPlayingOpen();
      const scrubbing = this.isUserScrubbing();
      const sliderEl = this.npSliderRef();
      const val = this.sliderValueSeconds();
      const maxVal = this.sliderMaxSeconds();
      if (!open || scrubbing || !sliderEl) {
        return;
      }
      const view = sliderEl.nativeElement;
      if (!view) return;
      this.isProgrammaticSliderSync = true;
      try {
        if (typeof view.maxValue === 'number' && view.maxValue !== maxVal) {
          view.maxValue = maxVal;
        }
        view.value = Math.min(maxVal, Math.max(0, val));
      } catch {
        // Ignore on detached native views
      } finally {
        this.isProgrammaticSliderSync = false;
      }
    });

    // Breathing scale on album artwork when playback pauses (0.94) or resumes (1.0)
    effect(() => {
      const open = this.state.nowPlayingOpen();
      const canPause = this.canPause();
      const artEl = this.npArtRef();
      const lyricsVisible = this.showLyrics();

      if (!open || lyricsVisible || this.isClosing || !artEl) {
        return;
      }
      if (this.lastCanPause !== null && this.lastCanPause !== canPause) {
        this.clearPauseSettleTimer();
        if (Date.now() >= this.heroAnimatingUntil) {
          animateScaleSpring(artEl, canPause ? 1.0 : 0.94, DYAD_MOTION_DURATION.screen);
        }
      }
      this.lastCanPause = canPause;
    });

    // Crossfade + subtle scale when toggling between Lyrics and Cover Art
    effect(() => {
      const open = this.state.nowPlayingOpen();
      const lyricsVisible = this.showLyrics();
      const lyricsEl = this.npLyricsRef();
      const artEl = this.npArtRef();

      if (!open || !this.wasOpen || this.isClosing) {
        return;
      }
      if (this.lastShowLyrics !== null && this.lastShowLyrics !== lyricsVisible) {
        if (lyricsVisible && lyricsEl) {
          animateCrossfadeScaleIn(lyricsEl, DYAD_MOTION_DURATION.normal, 1.0);
        } else if (!lyricsVisible && artEl) {
          animateCrossfadeScaleIn(artEl, DYAD_MOTION_DURATION.normal, this.canPause() ? 1.0 : 0.94);
        }
      }
      this.lastShowLyrics = lyricsVisible;
    });
  }

  ngOnInit(): void {
    this.state.registerNowPlayingCloseHandler(() => this.closeSheet());
  }

  ngOnDestroy(): void {
    this.clearPauseSettleTimer();
    this.state.registerNowPlayingCloseHandler(null);
  }

  tapAndClose(event: unknown): void {
    animateTapBounce(event);
    this.closeSheet();
  }

  closeSheet(): void {
    if (!this.state.nowPlayingOpen() || this.isClosing) {
      return;
    }
    this.isClosing = true;
    this.clearPauseSettleTimer();
    this.state.queueOpen.set(false);
    const toRect = this.state.measureMiniThumbRect() ?? this.state.nowPlayingHeroRect();
    animateSharedHeroOut(
      this.npArtRef(),
      toRect,
      this.npOverlayRef(),
      DYAD_MOTION_DURATION.normal,
      () => {
        this.isClosing = false;
        this.state.nowPlayingOpen.set(false);
        this.state.nowPlayingHeroRect.set(null);
      }
    );
  }

  togglePlayWithBounce(event: unknown): void {
    animateTapBounce(event);
    void this.state.playback.togglePlaybackAsync();
  }

  tapShuffle(event: unknown): void {
    animateTapBounce(event);
    this.state.playback.toggleIsShuffled();
  }

  tapLoop(event: unknown): void {
    animateTapBounce(event);
    this.state.playback.toggleLoopMode();
  }

  tapQueue(event: unknown): void {
    animateTapBounce(event);
    this.state.queueOpen.set(true);
  }

  tapEqualizer(event: unknown): void {
    animateTapBounce(event);
    this.state.equalizerOpen.set(true);
  }

  skipTrackAnimated(direction: 'next' | 'previous', event?: unknown): void {
    if (event) {
      animateTapBounce(event);
    }
    const targetScale = this.canPause() ? 1.0 : 0.94;
    const artEl = this.showLyrics() ? null : this.npArtRef();
    animateTrackSwipeTransition(
      artEl,
      direction,
      () => {
        if (direction === 'next') {
          void this.state.playback.playNextAsync();
        } else {
          void this.state.playback.playPreviousAsync();
        }
      },
      120,
      DYAD_MOTION_DURATION.micro,
      DYAD_MOTION_DURATION.normal,
      targetScale,
      this.npMetaBlockRef()
    );
  }

  onNowPlayingPan(args: any, allowHorizontalSwipe: boolean): void {
    if (!this.state.nowPlayingOpen() || this.isClosing) {
      return;
    }
    const state = Number(args?.state ?? 0);
    const dx = Number(args?.deltaX ?? 0);
    const dy = Number(args?.deltaY ?? 0);
    const now = Date.now();

    if (state === 1) {
      this.panAxis = 'none';
      this.lastPanDx = 0;
      this.lastPanDy = 0;
      this.lastPanTimeMs = now;
      this.panVelocityX = 0;
      this.panVelocityY = 0;
      return;
    }

    if (state === 2) {
      if (this.panAxis === 'none') {
        if (Math.abs(dy) < 10 && Math.abs(dx) < 10) {
          return;
        }
        if (allowHorizontalSwipe && Math.abs(dx) > Math.abs(dy) * 1.15) {
          this.panAxis = 'horizontal';
        } else {
          this.panAxis = 'vertical';
        }
      }

      const dt = Math.max(1, now - this.lastPanTimeMs);
      this.panVelocityX = (dx - this.lastPanDx) / dt;
      this.panVelocityY = (dy - this.lastPanDy) / dt;
      this.lastPanDx = dx;
      this.lastPanDy = dy;
      this.lastPanTimeMs = now;

      if (this.panAxis === 'vertical') {
        const visuals = computeDismissDragVisuals(dy);
        // Keep alpha = 1 on full-screen Mason v2 overlay to avoid per-frame 8MB Canvas.saveLayer
        setNativeDragTransform(
          this.npOverlayRef(),
          0,
          visuals.translateY,
          0,
          1,
          visuals.scale
        );
      } else if (this.panAxis === 'horizontal') {
        const artEl = this.npArtRef();
        const baseScale = this.canPause() ? 1.0 : 0.94;
        if (artEl) {
          const rot = Math.max(-8, Math.min(8, dx * 0.032));
          setNativeDragTransform(artEl, dx, 0, rot, 1, baseScale);
        }
        const metaEl = this.npMetaBlockRef();
        if (metaEl) {
          setNativeDragTransform(metaEl, dx * 0.22, 0, 0, 1, 1.0);
        }
      }
      return;
    }

    if (state === 3 || state === 4) {
      const axis = this.panAxis;
      const finalDx = Number.isFinite(dx) && dx !== 0 ? dx : this.lastPanDx;
      const finalDy = Number.isFinite(dy) && dy !== 0 ? dy : this.lastPanDy;
      const finalVelX = this.panVelocityX;
      const finalVelY = this.panVelocityY;
      this.panAxis = 'none';
      this.lastPanDx = 0;
      this.lastPanDy = 0;
      this.panVelocityX = 0;
      this.panVelocityY = 0;

      if (axis === 'vertical') {
        if (shouldDismissSheet(finalDy, finalVelY)) {
          this.closeSheet();
        } else {
          animateSnapBack(this.npOverlayRef(), DYAD_MOTION_DURATION.normal, 1.0);
        }
      } else if (axis === 'horizontal') {
        const targetScale = this.canPause() ? 1.0 : 0.94;
        const dir = resolveTrackSwipeDirection(
          finalDx,
          finalVelX,
          DYAD_MOTION_GESTURE.swipeTrackThresholdDp
        );
        if (dir) {
          this.skipTrackAnimated(dir);
        } else {
          animateSnapBack(this.npArtRef(), DYAD_MOTION_DURATION.normal, targetScale);
          animateSnapBack(this.npMetaBlockRef(), DYAD_MOTION_DURATION.normal, 1.0);
        }
      }
    }
  }

  toggleLyrics(event?: unknown): void {
    if (event) {
      animateTapBounce(event);
    }
    const next = !this.showLyrics();
    this.showLyrics.set(next);
    if (next) {
      void this.state.loadLyricsForTrackAsync();
    }
  }

  onSliderLoaded(args: any): void {
    if (!isAndroid || this.sliderTouchListenerAttached) {
      return;
    }
    try {
      const nativeSlider = args?.object?.android ?? args?.object?.nativeViewProtected;
      if (!nativeSlider || typeof nativeSlider.addOnSliderTouchListener !== 'function') {
        return;
      }
      const TouchListener = (com as any)?.google?.android?.material?.slider?.Slider?.OnSliderTouchListener;
      if (typeof TouchListener !== 'function') {
        return;
      }
      const listener = new TouchListener({
        onStartTrackingTouch: () => {
          this.isUserScrubbing.set(true);
        },
        onStopTrackingTouch: (slider: any) => {
          const finalSec = Number(slider?.getValue?.());
          this.isUserScrubbing.set(false);
          this.scrubPreviewSeconds.set(null);
          if (Number.isFinite(finalSec)) {
            this.seekTo(finalSec);
          }
        },
      });
      this.sliderTouchListenerRef = listener;
      nativeSlider.addOnSliderTouchListener(listener);
      this.sliderTouchListenerAttached = true;
    } catch {
      // Fall back to guarded valueChange handling
    }
  }

  onSliderValueChange(args: any): void {
    if (this.isProgrammaticSliderSync) {
      return;
    }
    const sec = Number(args?.value);
    if (!Number.isFinite(sec)) {
      return;
    }
    if (this.sliderTouchListenerAttached) {
      if (this.isUserScrubbing()) {
        this.scrubPreviewSeconds.set(sec);
      }
      return;
    }
    if (Math.abs(sec - this.playbackState().progress.progressSeconds) > 0.75) {
      this.seekTo(sec);
    }
  }

  seekTo(seconds: number): void {
    void this.state.playback.skipToSecondsAsync(seconds);
  }

  playQueued(track: TrackModel, event?: unknown): void {
    if (event) {
      animateRowTap(event);
    }
    void this.state.playback.playQueuedTrackAsync(track);
  }

  openTrackMenu(track: TrackModel, event?: any): void {
    event?.stopPropagation?.();
    animateTapBounce(event);
    this.state.openTrackMenu(track);
  }

  onQueueItemTap(event: NsCollectionItemTapEventData<TrackRowCollectionItem>): void {
    const track = this.queue()[event?.index ?? -1];
    if (track) {
      this.playQueued(track);
    }
  }

  onQueueItemAction(event: NsCollectionItemActionEventData<TrackRowCollectionItem>): void {
    if (event?.action !== 'more') return;
    const track = this.queue()[event?.index ?? -1];
    if (track) {
      this.openTrackMenu(track);
    }
  }

  private resetViewTransform(el: ElementRef): void {
    try {
      const nsView = el?.nativeElement;
      if (!nsView) return;
      if (isAndroid) {
        const nativeView = nsView.android ?? nsView.nativeViewProtected ?? nsView.nativeView;
        if (nativeView) {
          nativeView.animate?.()?.cancel?.();
          nativeView.setTranslationX?.(0);
          nativeView.setTranslationY?.(0);
          nativeView.setRotation?.(0);
          nativeView.setScaleX?.(1);
          nativeView.setScaleY?.(1);
          nativeView.setAlpha?.(1);
          return;
        }
      }
      nsView.translateX = 0;
      nsView.translateY = 0;
      nsView.rotate = 0;
      nsView.scaleX = 1;
      nsView.scaleY = 1;
      nsView.opacity = 1;
    } catch {
      // Ignore on detached views
    }
  }

  private clearPauseSettleTimer(): void {
    if (this.pauseSettleTimer !== null) {
      clearTimeout(this.pauseSettleTimer);
      this.pauseSettleTimer = null;
    }
  }
}
