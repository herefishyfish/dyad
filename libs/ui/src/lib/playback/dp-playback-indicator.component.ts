import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Input,
  NO_ERRORS_SCHEMA,
  OnDestroy,
  effect,
  signal,
  viewChildren,
} from '@angular/core';

let cachedAndroidInterpolator: any = null;

function isAndroidNativeAnimatorAvailable(): boolean {
  try {
    return typeof (globalThis as any)?.android?.animation?.ObjectAnimator?.ofFloat === 'function';
  } catch {
    return false;
  }
}

function getAndroidBarInterpolator(): any | null {
  if (cachedAndroidInterpolator) {
    return cachedAndroidInterpolator;
  }
  try {
    const Cls = (globalThis as any)?.android?.view?.animation?.AccelerateDecelerateInterpolator;
    if (typeof Cls === 'function') {
      cachedAndroidInterpolator = new Cls();
      return cachedAndroidInterpolator;
    }
  } catch {
    // Ignore
  }
  return null;
}

function createJavaFloatArray(values: number[]): any {
  const arrayCtor = Array as unknown as { create?: (type: string, len: number) => any };
  if (typeof arrayCtor.create === 'function') {
    const arr = arrayCtor.create('float', values.length);
    for (let i = 0; i < values.length; i++) {
      arr[i] = values[i];
    }
    return arr;
  }
  return values;
}

function unwrapAndroidBarView(el: ElementRef): any | null {
  try {
    const ns = el?.nativeElement;
    if (!ns || typeof ns !== 'object') return null;
    return ns.android ?? ns.nativeViewProtected ?? ns.nativeView ?? null;
  } catch {
    return null;
  }
}

const BAR_KEYFRAME_PATTERNS: ReadonlyArray<ReadonlyArray<number>> = [
  [0.26, 0.96, 0.34, 0.78, 0.26],
  [0.72, 0.28, 1.0, 0.38, 0.72],
  [0.44, 0.88, 0.24, 0.94, 0.44],
  [0.62, 0.3, 0.92, 0.46, 0.62],
  [0.32, 0.82, 0.42, 0.98, 0.32],
];

/**
 * Animated 3-bar (or 5-bar) playing indicator shown next to the currently playing track.
 * - On Android: GPU-only native `ObjectAnimator` `scaleY` (zero layout churn / zero JS interval).
 * - On Desktop / iOS / Web: signal-driven bar height animation (works without CSS keyframes).
 */
@Component({
  selector: 'dp-playback-indicator',
  standalone: true,
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="dp-playback-indicator"
      [style.height.px]="sizeSignal()"
      [style.width.px]="sizeSignal() + 2"
    >
      @for (heightPct of barHeights(); track $index) {
        <div
          #barEl
          class="dp-playback-indicator-bar"
          [style.height.%]="heightPct"
          [style.backgroundColor]="colorSignal() || null"
        ></div>
      }
    </div>
  `,
})
export class DpPlaybackIndicatorComponent implements OnDestroy {
  private readonly playingSignal = signal<boolean>(true);
  private readonly barCountSignal = signal<number>(3);
  readonly sizeSignal = signal<number>(14);
  readonly colorSignal = signal<string>('');
  readonly barHeights = signal<number[]>(
    isAndroidNativeAnimatorAvailable() ? [100, 100, 100] : [35, 80, 50]
  );

  private readonly barEls = viewChildren<ElementRef>('barEl');
  private readonly useAndroidNativeAnimator = isAndroidNativeAnimatorAvailable();
  private phase = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private androidAnimators: any[] = [];

  constructor() {
    if (this.useAndroidNativeAnimator) {
      effect(() => {
        const bars = this.barEls();
        const isPlaying = this.playingSignal();
        const sizeDip = this.sizeSignal();
        this.syncAndroidBarAnimators(bars, isPlaying, sizeDip);
      });
    } else {
      this.syncTimer();
    }
  }

  @Input()
  set playing(value: boolean) {
    const next = Boolean(value);
    if (next === this.playingSignal()) {
      return;
    }
    this.playingSignal.set(next);
    if (!this.useAndroidNativeAnimator) {
      this.syncTimer();
    }
  }
  get playing(): boolean {
    return this.playingSignal();
  }

  @Input()
  set barCount(value: number) {
    const clamped = Math.max(3, Math.min(5, Math.floor(Number(value) || 3)));
    if (clamped === this.barCountSignal()) {
      return;
    }
    this.barCountSignal.set(clamped);
    if (this.useAndroidNativeAnimator) {
      this.barHeights.set(new Array<number>(clamped).fill(100));
    } else {
      this.updateBars();
    }
  }
  get barCount(): number {
    return this.barCountSignal();
  }

  @Input()
  set size(value: number) {
    const parsed = Number(value);
    this.sizeSignal.set(Number.isFinite(parsed) && parsed > 0 ? parsed : 14);
  }

  @Input()
  set color(value: string) {
    this.colorSignal.set(value ?? '');
  }

  ngOnDestroy(): void {
    this.stopTimer();
    this.stopAndroidAnimators();
  }

  private syncAndroidBarAnimators(
    bars: readonly ElementRef[],
    isPlaying: boolean,
    sizeDip: number
  ): void {
    this.stopAndroidAnimators();
    if (!bars.length) {
      return;
    }
    const ObjectAnimator = (globalThis as any)?.android?.animation?.ObjectAnimator;
    const Runnable = (globalThis as any)?.java?.lang?.Runnable;
    const interpolator = getAndroidBarInterpolator();

    for (let i = 0; i < bars.length; i++) {
      const nativeBar = unwrapAndroidBarView(bars[i]);
      if (!nativeBar || typeof nativeBar.setScaleY !== 'function') {
        continue;
      }
      try {
        const density = Number(
          nativeBar.getResources?.()?.getDisplayMetrics?.()?.density ?? 1
        );
        const measuredH = Number(nativeBar.getHeight?.() ?? 0);
        const fallbackH = Math.max(1, sizeDip * (Number.isFinite(density) && density > 0 ? density : 1));
        nativeBar.setPivotY?.(measuredH > 0 ? measuredH : fallbackH);
        if (measuredH <= 0 && typeof nativeBar.post === 'function' && typeof Runnable === 'function') {
          nativeBar.post(
            new Runnable({
              run: () => {
                try {
                  const h = Number(nativeBar.getHeight?.() ?? 0);
                  if (h > 0) {
                    nativeBar.setPivotY?.(h);
                  }
                } catch {
                  // Ignore
                }
              },
            })
          );
        }

        if (!isPlaying || typeof ObjectAnimator?.ofFloat !== 'function') {
          nativeBar.setScaleY(0.25);
          continue;
        }

        const pattern = BAR_KEYFRAME_PATTERNS[i % BAR_KEYFRAME_PATTERNS.length];
        const anim = ObjectAnimator.ofFloat(nativeBar, 'scaleY', createJavaFloatArray([...pattern]));
        anim.setDuration(720 + i * 130);
        anim.setStartDelay(i * 95);
        anim.setRepeatCount(-1); // ValueAnimator.INFINITE
        anim.setRepeatMode(1); // ValueAnimator.RESTART
        if (interpolator) {
          anim.setInterpolator(interpolator);
        }
        anim.start();
        this.androidAnimators.push(anim);
      } catch {
        // Ignore on detached views
      }
    }
  }

  private stopAndroidAnimators(): void {
    if (this.androidAnimators.length === 0) {
      return;
    }
    for (const anim of this.androidAnimators) {
      try {
        anim?.cancel?.();
      } catch {
        // Ignore
      }
    }
    this.androidAnimators = [];
  }

  private syncTimer(): void {
    this.stopTimer();
    if (!this.playingSignal()) {
      this.barHeights.set(new Array<number>(this.barCountSignal()).fill(25));
      return;
    }
    this.updateBars();
    this.timer = setInterval(() => {
      this.phase = (this.phase + 0.45) % (Math.PI * 2);
      this.updateBars();
    }, 90);
  }

  private updateBars(): void {
    const count = this.barCountSignal();
    const heights: number[] = [];
    for (let i = 0; i < count; i++) {
      const wave = (Math.sin(this.phase + i * 1.35) + 1) / 2;
      heights.push(Math.round(22 + wave * 78));
    }
    this.barHeights.set(heights);
  }

  private stopTimer(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
