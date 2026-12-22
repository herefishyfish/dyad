import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  NO_ERRORS_SCHEMA,
  OnDestroy,
  Output,
  ViewChild,
  computed,
  signal,
} from '@angular/core';
import {
  MasonPointerEventLike,
  getPointerClientPoint,
  measureElementRect,
  tryReleasePointerCapture,
  trySetPointerCapture,
} from '../utils/mason-helpers';
import { clampNumber, pointerToSliderValue } from './slider.math';
import {
  DEFAULT_WAVE_CONFIG,
  generateWaveBarSamples,
  generateWaveSvgPath,
  moveTowards,
} from './wave-progress.math';

/**
 * Dyad's signature playback progress bar supporting both flat progress
 * and animated sinusoidal wave progress (`showWave`) with pointer-captured seek on click/drag.
 */
@Component({
  selector: 'dp-wave-progress',
  standalone: true,
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      #progressHost
      class="dp-wave-progress"
      [class.dp-wave-progress-disabled]="disabledSignal()"
      (pointerdown)="onPointerDown($event)"
      (pointermove)="onPointerMove($event)"
      (pointerup)="onPointerUp($event)"
      (pointercancel)="onPointerUp($event)"
      (pointerenter)="isHovered.set(true)"
      (pointerleave)="isHovered.set(false)"
      (layoutChanged)="onLayoutChanged()"
    >
      <!-- Base unplayed track -->
      <div
        class="dp-wave-track"
        [style.height.px]="trackThickness()"
      ></div>

      <!-- Played flat bar OR animated sinusoidal wave -->
      @if (!showWaveSignal() || amplitudeMultiplier() <= 0.01) {
        <div
          class="dp-wave-flat-fill"
          [style.width.%]="displayPercent()"
          [style.height.px]="trackThickness()"
          [style.backgroundColor]="accentColorSignal() || null"
        ></div>
      } @else {
        <div class="dp-wave-segments" [style.width.%]="displayPercent()">
          @for (offset of waveSamples(); track $index) {
            <div
              class="dp-wave-segment"
              [style.height.px]="trackThickness()"
              [style.marginTop.px]="offset"
              [style.backgroundColor]="accentColorSignal() || null"
            ></div>
          }
        </div>
      }

      <!-- Hover / drag scrub thumb -->
      @if (showThumb()) {
        <div
          class="dp-wave-thumb"
          [style.left.%]="displayPercent()"
        ></div>
      }
    </div>
  `,
})
export class DpWaveProgressComponent implements OnDestroy {
  @ViewChild('progressHost') progressHostRef?: ElementRef<any>;

  private readonly progressSecondsSignal = signal<number>(0);
  private readonly totalSecondsSignal = signal<number>(0);
  private readonly isPlayingSignal = signal<boolean>(false);
  readonly showWaveSignal = signal<boolean>(true);
  readonly thickSignal = signal<boolean>(false);
  readonly disabledSignal = signal<boolean>(false);
  readonly accentColorSignal = signal<string>('');

  readonly isHovered = signal<boolean>(false);
  readonly isDragging = signal<boolean>(false);
  private readonly dragFractionSignal = signal<number>(0);
  private readonly trackWidthSignal = signal<number>(400);

  private readonly wavePhaseSignal = signal<number>(0);
  readonly amplitudeMultiplier = signal<number>(0);

  private animTimer: ReturnType<typeof setInterval> | null = null;
  private lastTickMs = 0;
  private activePointerId: number | undefined;

  @Input()
  set progressSeconds(value: number) {
    const parsed = Number(value);
    this.progressSecondsSignal.set(Number.isFinite(parsed) && parsed >= 0 ? parsed : 0);
  }
  get progressSeconds(): number {
    return this.progressSecondsSignal();
  }

  @Input()
  set totalSeconds(value: number) {
    const parsed = Number(value);
    this.totalSecondsSignal.set(Number.isFinite(parsed) && parsed >= 0 ? parsed : 0);
  }
  get totalSeconds(): number {
    return this.totalSecondsSignal();
  }

  @Input()
  set isPlaying(value: boolean) {
    this.isPlayingSignal.set(Boolean(value));
    this.syncWaveAnimation();
  }
  get isPlaying(): boolean {
    return this.isPlayingSignal();
  }

  @Input()
  set showWave(value: boolean) {
    this.showWaveSignal.set(Boolean(value));
    if (!value) {
      this.amplitudeMultiplier.set(0);
    }
    this.syncWaveAnimation();
  }
  get showWave(): boolean {
    return this.showWaveSignal();
  }

  @Input()
  set thick(value: boolean) {
    this.thickSignal.set(Boolean(value));
  }

  @Input()
  set disabled(value: boolean) {
    this.disabledSignal.set(Boolean(value));
  }

  @Input()
  set accentColor(value: string) {
    this.accentColorSignal.set(value ?? '');
  }

  @Output() readonly seekFraction = new EventEmitter<number>();
  @Output() readonly seekSeconds = new EventEmitter<number>();

  readonly displayFraction = computed<number>(() => {
    if (this.isDragging()) {
      return this.dragFractionSignal();
    }
    const total = this.totalSecondsSignal();
    if (total <= 0) {
      return 0;
    }
    return clampNumber(this.progressSecondsSignal() / total, 0, 1);
  });

  readonly displayPercent = computed<number>(() =>
    Number((this.displayFraction() * 100).toFixed(2)),
  );

  readonly trackThickness = computed<number>(() => (this.thickSignal() ? 4 : 2));

  readonly showThumb = computed<boolean>(
    () =>
      !this.disabledSignal() &&
      this.totalSecondsSignal() > 0 &&
      (this.isHovered() || this.isDragging()),
  );

  readonly playedWidthPx = computed<number>(() => this.trackWidthSignal() * this.displayFraction());

  readonly waveSamples = computed<number[]>(() => {
    const playedWidth = this.playedWidthPx();
    const segmentCount = Math.max(8, Math.min(80, Math.round(playedWidth / 4)));
    return generateWaveBarSamples(
      playedWidth,
      segmentCount,
      this.wavePhaseSignal(),
      this.amplitudeMultiplier(),
      DEFAULT_WAVE_CONFIG,
    );
  });

  /** SVG path representation of the current wave frame (useful for diagnostics/testing). */
  readonly waveSvgPath = computed<string>(() =>
    generateWaveSvgPath(
      this.playedWidthPx(),
      this.wavePhaseSignal(),
      this.amplitudeMultiplier(),
      DEFAULT_WAVE_CONFIG,
    ),
  );

  ngOnDestroy(): void {
    this.stopAnimationTimer();
  }

  onLayoutChanged(): void {
    const rect = measureElementRect(this.progressHostRef?.nativeElement);
    if (rect.width > 0) {
      this.trackWidthSignal.set(rect.width);
    }
  }

  onPointerDown(event: MasonPointerEventLike): void {
    if (this.disabledSignal() || this.totalSecondsSignal() <= 0) {
      return;
    }
    if (event.button !== undefined && event.button !== 0) {
      return;
    }
    event.preventDefault?.();
    this.isDragging.set(true);
    this.activePointerId = event.pointerId;
    trySetPointerCapture(event.currentTarget ?? event.object ?? event.target, event.pointerId);
    this.updateDragFraction(event);
  }

  onPointerMove(event: MasonPointerEventLike): void {
    if (!this.isDragging()) {
      return;
    }
    this.updateDragFraction(event);
  }

  onPointerUp(event: MasonPointerEventLike): void {
    if (!this.isDragging()) {
      return;
    }
    tryReleasePointerCapture(
      event.currentTarget ?? event.object ?? event.target,
      this.activePointerId ?? event.pointerId,
    );
    this.updateDragFraction(event);
    const fraction = this.dragFractionSignal();
    this.isDragging.set(false);
    this.activePointerId = undefined;

    this.seekFraction.emit(fraction);
    this.seekSeconds.emit(Number((fraction * this.totalSecondsSignal()).toFixed(3)));
  }

  private updateDragFraction(event: MasonPointerEventLike): void {
    const rect = measureElementRect(this.progressHostRef?.nativeElement);
    if (rect.width > 0) {
      this.trackWidthSignal.set(rect.width);
    }
    const pt = getPointerClientPoint(event);
    const fraction = pointerToSliderValue({
      clientX: pt.x,
      clientY: pt.y,
      rect,
      orientation: 'horizontal',
      min: 0,
      max: 1,
      step: 0,
    });
    this.dragFractionSignal.set(fraction);
  }

  private syncWaveAnimation(): void {
    const shouldAnimate = this.showWaveSignal() && (this.isPlayingSignal() || this.amplitudeMultiplier() > 0);
    if (!shouldAnimate) {
      this.stopAnimationTimer();
      return;
    }
    if (this.animTimer !== null) {
      return;
    }

    this.lastTickMs = Date.now();
    this.animTimer = setInterval(() => {
      const now = Date.now();
      const deltaSeconds = Math.min(0.1, Math.max(0, (now - this.lastTickMs) / 1000));
      this.lastTickMs = now;

      const targetMult = this.showWaveSignal() && this.isPlayingSignal() ? 1 : 0;
      const nextMult = moveTowards(
        this.amplitudeMultiplier(),
        targetMult,
        DEFAULT_WAVE_CONFIG.waveTransitionSpeed * deltaSeconds,
      );
      this.amplitudeMultiplier.set(nextMult);

      if (targetMult > 0) {
        this.wavePhaseSignal.update(
          (p) => (p + DEFAULT_WAVE_CONFIG.waveSpeed * deltaSeconds) % DEFAULT_WAVE_CONFIG.waveLength,
        );
      }

      if (targetMult === 0 && nextMult <= 0) {
        this.stopAnimationTimer();
      }
    }, 33);
  }

  private stopAnimationTimer(): void {
    if (this.animTimer !== null) {
      clearInterval(this.animTimer);
      this.animTimer = null;
    }
  }
}
