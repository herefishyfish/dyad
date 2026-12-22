import {
  ChangeDetectionStrategy,
  Component,
  Input,
  NO_ERRORS_SCHEMA,
  OnDestroy,
  signal,
} from '@angular/core';

/**
 * Animated 3-bar (or 5-bar) playing indicator shown next to the currently playing track.
 * Signal-driven so animation works reliably on MasonKit Windows without CSS transitions/keyframes.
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
  readonly barHeights = signal<number[]>([35, 80, 50]);

  private phase = 0;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.syncTimer();
  }

  @Input()
  set playing(value: boolean) {
    this.playingSignal.set(Boolean(value));
    this.syncTimer();
  }
  get playing(): boolean {
    return this.playingSignal();
  }

  @Input()
  set barCount(value: number) {
    const clamped = Math.max(3, Math.min(5, Math.floor(Number(value) || 3)));
    this.barCountSignal.set(clamped);
    this.updateBars();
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
