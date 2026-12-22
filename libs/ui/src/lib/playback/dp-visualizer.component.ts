import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  NO_ERRORS_SCHEMA,
  OnDestroy,
  Output,
  computed,
  signal,
} from '@angular/core';
import {
  VisualizerStyle,
  computeFlameMetrics,
  nextVisualizerStyle,
  resampleFrequencyBins,
  smoothVisualizerBins,
} from './visualizer.math';

/**
 * MasonKit reactive audio frequency visualizer supporting `bars`, `lines`, and `flames`
 * modes with 32–64 bins rendered from a `Uint8Array` at configurable frame rate (5–60 fps).
 */
@Component({
  selector: 'dp-visualizer',
  standalone: true,
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="dp-visualizer"
      [class]="'dp-visualizer dp-visualizer-' + styleSignal()"
      [style.height.px]="heightSignal()"
      (tap)="onTap()"
    >
      @if (styleSignal() === 'bars') {
        @for (level of renderedLevels(); track $index) {
          <div class="dp-vis-slot">
            <div
              class="dp-vis-bar"
              [style.height.%]="barPercent(level)"
              [style.backgroundColor]="accentColorSignal() || null"
            ></div>
          </div>
        }
      } @else if (styleSignal() === 'lines') {
        @for (level of renderedLevels(); track $index) {
          <div class="dp-vis-slot">
            <div
              class="dp-vis-line"
              [style.height.%]="barPercent(level)"
              [style.backgroundColor]="accentColorSignal() || null"
            ></div>
          </div>
        }
      } @else {
        @for (flame of flameMetrics(); track $index) {
          <div class="dp-vis-slot dp-vis-flame-slot">
            <div
              class="dp-vis-flame-outer"
              [style.height.%]="flame.bodyPercent"
              [style.opacity]="flame.opacity"
              [style.backgroundColor]="accentColorSignal() || null"
            >
              <div
                class="dp-vis-flame-core"
                [style.height.%]="flame.corePercent"
                [style.backgroundColor]="secondaryColorSignal() || null"
              ></div>
            </div>
          </div>
        }
      }
    </div>
  `,
})
export class DpVisualizerComponent implements OnDestroy {
  readonly styleSignal = signal<VisualizerStyle>('bars');
  private readonly barCountSignal = signal<number>(48);
  private readonly frameRateSignal = signal<number>(30);
  private readonly activeSignal = signal<boolean>(true);
  readonly heightSignal = signal<number>(64);
  readonly accentColorSignal = signal<string>('');
  readonly secondaryColorSignal = signal<string>('');
  private readonly cycleOnTapSignal = signal<boolean>(false);

  private externalData: Uint8Array | readonly number[] | null = null;
  private dataProvider: (() => Uint8Array | readonly number[] | null | undefined) | null = null;
  private timerId: ReturnType<typeof setInterval> | null = null;

  readonly renderedLevels = signal<number[]>(new Array<number>(48).fill(0));

  readonly flameMetrics = computed(() =>
    this.renderedLevels().map((level) => computeFlameMetrics(level)),
  );

  @Input()
  set style(value: VisualizerStyle) {
    if (value === 'flames' || value === 'lines' || value === 'bars') {
      this.styleSignal.set(value);
    }
  }
  get style(): VisualizerStyle {
    return this.styleSignal();
  }

  @Input()
  set barCount(value: number) {
    const clamped = Math.max(16, Math.min(64, Math.floor(Number(value) || 48)));
    this.barCountSignal.set(clamped);
    this.renderedLevels.set(resampleFrequencyBins(this.externalData, clamped));
  }
  get barCount(): number {
    return this.barCountSignal();
  }

  @Input()
  set frameRate(value: number) {
    const fps = Math.max(5, Math.min(60, Math.floor(Number(value) || 30)));
    this.frameRateSignal.set(fps);
    this.restartTimer();
  }
  get frameRate(): number {
    return this.frameRateSignal();
  }

  @Input()
  set active(value: boolean) {
    this.activeSignal.set(Boolean(value));
    this.restartTimer();
  }
  get active(): boolean {
    return this.activeSignal();
  }

  @Input()
  set frequencyData(data: Uint8Array | readonly number[] | null | undefined) {
    this.externalData = data ?? null;
    if (!this.dataProvider) {
      this.stepFrame();
    }
  }

  @Input()
  set getFrequencyData(provider: (() => Uint8Array | readonly number[] | null | undefined) | null | undefined) {
    this.dataProvider = provider ?? null;
    this.restartTimer();
  }

  @Input()
  set height(value: number) {
    const parsed = Number(value);
    this.heightSignal.set(Number.isFinite(parsed) && parsed > 0 ? parsed : 64);
  }

  @Input()
  set accentColor(value: string) {
    this.accentColorSignal.set(value ?? '');
  }

  @Input()
  set secondaryColor(value: string) {
    this.secondaryColorSignal.set(value ?? '');
  }

  @Input()
  set cycleOnTap(value: boolean) {
    this.cycleOnTapSignal.set(Boolean(value));
  }

  @Output() readonly styleChange = new EventEmitter<VisualizerStyle>();

  ngOnDestroy(): void {
    this.stopTimer();
  }

  onTap(): void {
    if (!this.cycleOnTapSignal()) {
      return;
    }
    const next = nextVisualizerStyle(this.styleSignal());
    this.styleSignal.set(next);
    this.styleChange.emit(next);
  }

  barPercent(level: number): number {
    return Math.max(2, Math.round(Math.max(0, Math.min(1, level)) * 100));
  }

  stepFrame(): void {
    const raw = this.dataProvider ? this.dataProvider() : this.externalData;
    const target = this.activeSignal()
      ? resampleFrequencyBins(raw, this.barCountSignal())
      : new Array<number>(this.barCountSignal()).fill(0);
    const smoothed = smoothVisualizerBins(this.renderedLevels(), target);
    this.renderedLevels.set(smoothed);
  }

  private restartTimer(): void {
    this.stopTimer();
    if (!this.activeSignal() || !this.dataProvider) {
      if (!this.activeSignal()) {
        this.renderedLevels.set(new Array<number>(this.barCountSignal()).fill(0));
      }
      return;
    }
    const intervalMs = Math.max(16, Math.round(1000 / this.frameRateSignal()));
    this.timerId = setInterval(() => this.stepFrame(), intervalMs);
  }

  private stopTimer(): void {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }
}
