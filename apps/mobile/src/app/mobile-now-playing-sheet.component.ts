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
import { isAndroid } from '@nativescript/core';
import { LoopMode, LyricsParser, TrackModel } from '@dyad/core';
import {
  DpDrawerComponent,
  DpIconComponent,
  DpLoveComponent,
  DpPlaybackIndicatorComponent,
  DpVirtualListComponent,
  DpWaveProgressComponent,
} from '@dyad/ui';
import { MobileAppStateService } from './mobile-app-state.service';
import {
  animateCrossfadeScaleIn,
  animateScaleSpring,
  animateSharedHeroIn,
  animateSharedHeroOut,
  animateSlideFadeIn,
  animateSnapBack,
  animateTapBounce,
  animateTrackSwipeTransition,
  setNativeDragTransform,
} from './mobile-motion';

@Component({
  selector: 'dp-mobile-now-playing-sheet',
  standalone: true,
  imports: [
    DpIconComponent,
    DpWaveProgressComponent,
    DpLoveComponent,
    DpDrawerComponent,
    DpVirtualListComponent,
    DpPlaybackIndicatorComponent,
  ],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (state.nowPlayingOpen()) {
      <div
        class="m-np-overlay"
        #npOverlay
        [style.backgroundColor]="state.mainBg()"
      >
        <!-- Drag handle affordance -->
        <div class="m-np-grabber-row" (pan)="onNowPlayingPan($event, false)">
          <div class="m-np-grabber"></div>
        </div>

        <!-- Header -->
        <div class="m-np-header" (pan)="onNowPlayingPan($event, false)">
          <div class="dp-btn m-icon-touch" (tap)="closeSheet()">
            <dp-icon name="las la-angle-down" [size]="22" [color]="state.primaryText()" />
          </div>
          <div class="m-np-header-center">
            <span class="m-np-header-title" [style.color]="state.secondaryText()">NOW PLAYING</span>
            @if (qualityLabel()) {
              <span class="m-np-quality-badge" [style.color]="state.accentColor()">{{ qualityLabel() }}</span>
            }
          </div>
          <div class="dp-btn m-icon-touch" (tap)="state.equalizerOpen.set(true)">
            <dp-icon name="las la-sliders-h" [size]="20" [color]="state.equalizer.isEnabled() ? state.accentColor() : state.primaryText()" />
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
                    <div class="dp-btn m-lyric-line" (tap)="seekTo(line.startTimeSeconds)">
                      <span
                        class="m-lyric-text"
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

        <!-- Track Info + Love -->
        <div class="m-np-meta-row" (pan)="onNowPlayingPan($event, true)">
          <div class="m-np-meta-text">
            <span class="m-np-title" [style.color]="state.primaryText()">{{ currentTrack()?.title || 'Nothing Playing' }}</span>
            <span class="m-np-artist" [style.color]="state.secondaryText()">{{ currentTrack()?.artists?.join(', ') || '' }}</span>
          </div>
          <div class="m-np-feedback">
            <dp-love
              [love]="currentTrack()?.love ?? 0"
              [size]="20"
              [accentColor]="state.accentColor()"
              (loveChange)="state.updateCurrentTrackLove($event)"
            />
          </div>
        </div>

        @if (currentTrack()?.albumTitle) {
          <div class="m-np-album-row" (pan)="onNowPlayingPan($event, true)">
            <span class="m-np-album" [style.color]="state.secondaryText()">{{ currentTrack()!.albumTitle }}</span>
          </div>
        }

        <!-- Scrubber (Native Material 3 / UIKit Slider by default, optional Wave Progress) -->
        <div class="m-np-scrubber">
          @if (state.useWaveScrubber()) {
            <dp-wave-progress
              [progressSeconds]="playbackState().progress.progressSeconds"
              [totalSeconds]="playbackState().progress.totalSeconds"
              [isPlaying]="playbackState().canPause"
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
              [trackBackgroundColor]="state.borderColor()"
              (loaded)="onSliderLoaded($event)"
              (valueChange)="onSliderValueChange($event)"
            />
          }
          <div class="m-np-times">
            <span class="m-time-text" [style.color]="state.secondaryText()">{{ state.formatDuration(displayedProgressSeconds()) }}</span>
            <span class="m-time-text" [style.color]="state.secondaryText()">{{ state.formatDuration(playbackState().progress.totalSeconds) }}</span>
          </div>
        </div>

        <!-- Touch Transport Controls -->
        <div class="m-np-controls">
          <div class="dp-btn m-icon-touch" (tap)="state.playback.toggleIsShuffled()">
            <dp-icon name="las la-random" [size]="22" [color]="playbackState().isShuffled ? state.accentColor() : state.secondaryText()" />
          </div>
          <div class="dp-btn m-icon-touch" (tap)="skipTrackAnimated('previous', $event)">
            <dp-icon name="las la-step-backward" [size]="28" [color]="state.primaryText()" />
          </div>
          <div class="dp-btn m-np-play-circle" [style.backgroundColor]="state.accentColor()" (tap)="togglePlayWithBounce($event)">
            <dp-icon [name]="playbackState().canPause ? 'las la-pause' : 'las la-play'" [size]="30" color="#ffffff" />
          </div>
          <div class="dp-btn m-icon-touch" (tap)="skipTrackAnimated('next', $event)">
            <dp-icon name="las la-step-forward" [size]="28" [color]="state.primaryText()" />
          </div>
          <div class="dp-btn m-icon-touch" (tap)="state.playback.toggleLoopMode()">
            <dp-icon [name]="loopIcon()" [size]="22" [color]="playbackState().loopMode !== LoopMode.None ? state.accentColor() : state.secondaryText()" />
          </div>
        </div>

        <!-- Bottom Action Bar (Lyrics / Queue / EQ) -->
        <div class="m-np-actions">
          <div class="dp-btn m-np-action-btn" (tap)="toggleLyrics()">
            <dp-icon name="las la-microphone" [size]="18" [color]="showLyrics() ? state.accentColor() : state.secondaryText()" />
            <span class="m-np-action-label" [style.color]="showLyrics() ? state.accentColor() : state.secondaryText()">Lyrics</span>
          </div>
          <div class="dp-btn m-np-action-btn" (tap)="state.queueOpen.set(true)">
            <dp-icon name="las la-list-ul" [size]="18" [color]="state.secondaryText()" />
            <span class="m-np-action-label" [style.color]="state.secondaryText()">Queue ({{ playbackState().queue.length }})</span>
          </div>
          <div class="dp-btn m-np-action-btn" (tap)="state.equalizerOpen.set(true)">
            <dp-icon name="las la-sliders-h" [size]="18" [color]="state.equalizer.isEnabled() ? state.accentColor() : state.secondaryText()" />
            <span class="m-np-action-label" [style.color]="state.equalizer.isEnabled() ? state.accentColor() : state.secondaryText()">EQ</span>
          </div>
        </div>

        <!-- Queue Bottom Sheet -->
        <dp-drawer
          position="bottom"
          [size]="420"
          [title]="'Playback Queue (' + playbackState().queue.length + ')'"
          [open]="state.queueOpen()"
          (openChange)="state.queueOpen.set($event)"
        >
          <div class="m-list-fill">
            <dp-virtual-list [items]="playbackState().queue" [itemHeight]="60">
              <ng-template let-track>
                <div class="m-track-row">
                  <div class="dp-btn m-track-row-main" (tap)="playQueued(track)">
                    <div class="m-track-thumb" [style.backgroundColor]="state.colorForKey(track.albumKey || track.title)">
                      @if (track.artworkId) {
                        <img class="m-mini-img" [src]="track.artworkId" />
                      } @else {
                        <dp-icon name="las la-music" [size]="16" color="#ffffff" />
                      }
                    </div>
                    <div class="m-track-info">
                      <span class="m-row-title" [style.color]="currentTrack()?.path === track.path ? state.accentColor() : state.primaryText()">{{ track.title }}</span>
                      <span class="m-row-sub" [style.color]="state.secondaryText()">{{ track.artists.join(', ') }}</span>
                    </div>
                    @if (currentTrack()?.path === track.path) {
                      <dp-playback-indicator [isPlaying]="playbackState().canPause" [color]="state.accentColor()" />
                    }
                    <span class="m-row-dur" [style.color]="state.secondaryText()">{{ state.formatDuration(track.durationInSeconds) }}</span>
                  </div>
                  <div class="dp-btn m-track-more-btn" (tap)="openTrackMenu(track, $event)">
                    <dp-icon name="las la-ellipsis-v" [size]="18" [color]="state.secondaryText()" />
                  </div>
                </div>
              </ng-template>
            </dp-virtual-list>
          </div>
        </dp-drawer>
      </div>
    }
  `,
})
export class MobileNowPlayingSheetComponent implements OnInit, OnDestroy {
  readonly state = inject(MobileAppStateService);
  readonly LoopMode = LoopMode;

  readonly showLyrics = signal<boolean>(false);
  readonly isUserScrubbing = signal<boolean>(false);
  readonly scrubPreviewSeconds = signal<number | null>(null);

  private readonly npOverlayRef = viewChild<ElementRef>('npOverlay');
  private readonly npArtRef = viewChild<ElementRef>('npArt');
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

  readonly playbackState = computed(() => this.state.playback.state());
  readonly currentTrack = computed(() => this.playbackState().currentTrack);
  readonly qualityLabel = computed(() => this.state.formatAudioQuality(this.currentTrack()));
  readonly sliderMaxSeconds = computed(() => Math.max(1, this.playbackState().progress.totalSeconds || 0));
  readonly sliderValueSeconds = computed(() =>
    Math.min(this.sliderMaxSeconds(), Math.max(0, this.playbackState().progress.progressSeconds || 0))
  );
  readonly displayedProgressSeconds = computed(
    () => this.scrubPreviewSeconds() ?? this.playbackState().progress.progressSeconds
  );

  readonly syncedLines = computed(() => this.state.currentLyrics()?.syncedLines ?? []);
  readonly plainLyrics = computed(() => this.state.currentLyrics()?.plainText ?? '');
  readonly activeLyricIndex = computed(() =>
    LyricsParser.getActiveLineIndex(this.syncedLines(), this.playbackState().progress.progressSeconds)
  );

  readonly coverFallbackColor = computed(() => {
    const t = this.currentTrack();
    return this.state.colorForKey(t?.albumKey || t?.title || 'dyad');
  });

  readonly loopIcon = computed(() =>
    this.playbackState().loopMode === LoopMode.One ? 'las la-redo-alt' : 'las la-sync'
  );

  constructor() {
    // Open animation: slide-fade overlay + FLIP shared-element hero from mini-player thumbnail
    effect(() => {
      const open = this.state.nowPlayingOpen();
      const overlayEl = this.npOverlayRef();
      const artEl = this.npArtRef();

      if (open && overlayEl && !this.wasOpen) {
        this.wasOpen = true;
        this.isClosing = false;
        this.lastShowLyrics = this.showLyrics();
        this.lastCanPause = this.playbackState().canPause;

        animateSlideFadeIn(overlayEl, 18, 240);
        if (artEl) {
          const fromRect = this.state.nowPlayingHeroRect();
          this.heroAnimatingUntil = Date.now() + 330;
          animateSharedHeroIn(artEl, fromRect, 300);

          if (!this.playbackState().canPause) {
            this.clearPauseSettleTimer();
            this.pauseSettleTimer = setTimeout(() => {
              const latestArt = this.npArtRef();
              if (this.state.nowPlayingOpen() && !this.isClosing && !this.showLyrics() && !this.playbackState().canPause && latestArt) {
                animateScaleSpring(latestArt, 0.92, 240);
              }
            }, 340);
          }
        }
      } else if (!open) {
        this.wasOpen = false;
        this.isClosing = false;
        this.lastCanPause = null;
        this.lastShowLyrics = null;
        this.isUserScrubbing.set(false);
        this.scrubPreviewSeconds.set(null);
        this.sliderTouchListenerAttached = false;
        this.sliderTouchListenerRef = null;
        this.panAxis = 'none';
        this.clearPauseSettleTimer();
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

    // Breathing scale on album artwork when playback pauses (0.92) or resumes (1.0)
    effect(() => {
      const open = this.state.nowPlayingOpen();
      const canPause = this.playbackState().canPause;
      const artEl = this.npArtRef();
      const lyricsVisible = this.showLyrics();

      if (!open || lyricsVisible || this.isClosing || !artEl) {
        return;
      }
      if (this.lastCanPause !== null && this.lastCanPause !== canPause) {
        this.clearPauseSettleTimer();
        if (Date.now() >= this.heroAnimatingUntil) {
          animateScaleSpring(artEl, canPause ? 1.0 : 0.92, 260);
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
          animateCrossfadeScaleIn(lyricsEl, 200, 1.0);
        } else if (!lyricsVisible && artEl) {
          animateCrossfadeScaleIn(artEl, 220, this.playbackState().canPause ? 1.0 : 0.92);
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

  closeSheet(): void {
    if (!this.state.nowPlayingOpen() || this.isClosing) {
      return;
    }
    this.isClosing = true;
    this.clearPauseSettleTimer();
    this.state.queueOpen.set(false);
    const toRect = this.state.measureMiniThumbRect() ?? this.state.nowPlayingHeroRect();
    animateSharedHeroOut(this.npArtRef(), toRect, this.npOverlayRef(), 220, () => {
      this.isClosing = false;
      this.state.nowPlayingOpen.set(false);
      this.state.nowPlayingHeroRect.set(null);
    });
  }

  togglePlayWithBounce(event: unknown): void {
    animateTapBounce(event);
    void this.state.playback.togglePlaybackAsync();
  }

  skipTrackAnimated(direction: 'next' | 'previous', event?: unknown): void {
    if (event) {
      animateTapBounce(event);
    }
    const targetScale = this.playbackState().canPause ? 1.0 : 0.92;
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
      140,
      230,
      targetScale
    );
  }

  onNowPlayingPan(args: any, allowHorizontalSwipe: boolean): void {
    if (!this.state.nowPlayingOpen() || this.isClosing) {
      return;
    }
    const state = Number(args?.state ?? 0);
    const dx = Number(args?.deltaX ?? 0);
    const dy = Number(args?.deltaY ?? 0);

    if (state === 1) {
      this.panAxis = 'none';
      this.lastPanDx = 0;
      this.lastPanDy = 0;
      return;
    }

    if (state === 2) {
      if (this.panAxis === 'none') {
        if (Math.abs(dy) < 10 && Math.abs(dx) < 10) {
          return;
        }
        if (allowHorizontalSwipe && Math.abs(dx) > Math.abs(dy) * 1.15) {
          this.panAxis = 'horizontal';
        } else if (dy > 0) {
          this.panAxis = 'vertical';
        } else {
          return;
        }
      }

      this.lastPanDx = dx;
      this.lastPanDy = dy;

      if (this.panAxis === 'vertical') {
        const clampedDy = Math.max(0, dy);
        const alpha = 1 - Math.min(0.28, clampedDy / 420);
        setNativeDragTransform(this.npOverlayRef(), 0, clampedDy, 0, alpha);
      } else if (this.panAxis === 'horizontal') {
        const artEl = this.npArtRef();
        if (artEl) {
          const rot = Math.max(-9, Math.min(9, dx * 0.035));
          const alpha = 1 - Math.min(0.35, Math.abs(dx) / 260);
          setNativeDragTransform(artEl, dx, 0, rot, alpha);
        }
      }
      return;
    }

    if (state === 3 || state === 4) {
      const axis = this.panAxis;
      const finalDx = Number.isFinite(dx) && dx !== 0 ? dx : this.lastPanDx;
      const finalDy = Number.isFinite(dy) && dy !== 0 ? dy : this.lastPanDy;
      this.panAxis = 'none';
      this.lastPanDx = 0;
      this.lastPanDy = 0;

      if (axis === 'vertical') {
        if (finalDy > 85) {
          this.closeSheet();
        } else {
          animateSnapBack(this.npOverlayRef(), 220, 1.0);
        }
      } else if (axis === 'horizontal') {
        const targetScale = this.playbackState().canPause ? 1.0 : 0.92;
        if (finalDx < -60) {
          this.skipTrackAnimated('next');
        } else if (finalDx > 60) {
          this.skipTrackAnimated('previous');
        } else {
          animateSnapBack(this.npArtRef(), 220, targetScale);
        }
      }
    }
  }

  toggleLyrics(): void {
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
    // Ignore programmatic [value] syncs from the 100ms playback poll!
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
    // Non-Android fallback (e.g. iOS UISlider): only seek if user moved noticeably away from current progress
    if (Math.abs(sec - this.playbackState().progress.progressSeconds) > 0.75) {
      this.seekTo(sec);
    }
  }

  seekTo(seconds: number): void {
    void this.state.playback.skipToSecondsAsync(seconds);
  }

  playQueued(track: TrackModel): void {
    void this.state.playback.playQueuedTrackAsync(track);
  }

  openTrackMenu(track: TrackModel, event?: any): void {
    event?.stopPropagation?.();
    this.state.openTrackMenu(track);
  }

  private clearPauseSettleTimer(): void {
    if (this.pauseSettleTimer !== null) {
      clearTimeout(this.pauseSettleTimer);
      this.pauseSettleTimer = null;
    }
  }
}
