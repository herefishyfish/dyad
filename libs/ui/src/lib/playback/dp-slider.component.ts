import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  NO_ERRORS_SCHEMA,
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
import {
  SliderOrientation,
  clampNumber,
  pointerToSliderValue,
  valueToFraction,
  wheelDeltaToSliderValue,
} from './slider.math';

/**
 * Horizontal and vertical pointer-captured scrub slider for progress, volume,
 * 10-band equalizer faders, and album cover size. Supports thin and thick (`useThickSliders`) modes.
 */
@Component({
  selector: 'dp-slider',
  standalone: true,
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      #trackHost
      class="dp-slider"
      [class.dp-slider-horizontal]="orientationSignal() === 'horizontal'"
      [class.dp-slider-vertical]="orientationSignal() === 'vertical'"
      [class.dp-slider-thick]="thickSignal()"
      [class.dp-slider-disabled]="disabledSignal()"
      (pointerdown)="onPointerDown($event)"
      (pointermove)="onPointerMove($event)"
      (pointerup)="onPointerUp($event)"
      (pointercancel)="onPointerUp($event)"
      (pointerenter)="isHovered.set(true)"
      (pointerleave)="isHovered.set(false)"
      (wheel)="onWheel($event)"
    >
      @if (orientationSignal() === 'horizontal') {
        <div
          class="dp-slider-track dp-slider-track-h"
          [style.height.px]="trackThickness()"
          [style.borderRadius.px]="trackThickness() / 2"
        >
          <div
            class="dp-slider-fill dp-slider-fill-h"
            [style.width.%]="percent()"
            [style.height.px]="trackThickness()"
            [style.borderRadius.px]="trackThickness() / 2"
            [style.backgroundColor]="accentColorSignal() || null"
          ></div>
        </div>
        @if (showThumb()) {
          <div
            class="dp-slider-thumb dp-slider-thumb-h"
            [style.left.%]="percent()"
            [style.width.px]="thumbSize()"
            [style.height.px]="thumbSize()"
            [style.marginLeft.px]="-thumbSize() / 2"
            [style.borderRadius.px]="thumbSize() / 2"
          ></div>
        }
      } @else {
        <div
          class="dp-slider-track dp-slider-track-v"
          [style.width.px]="trackThickness()"
          [style.height.px]="verticalHeightSignal()"
          [style.borderRadius.px]="trackThickness() / 2"
        >
          <div
            class="dp-slider-fill dp-slider-fill-v"
            [style.height.px]="verticalFillPx()"
            [style.width.px]="trackThickness()"
            [style.borderRadius.px]="trackThickness() / 2"
            [style.backgroundColor]="accentColorSignal() || null"
          ></div>
        </div>
        @if (showThumb()) {
          <div
            class="dp-slider-thumb dp-slider-thumb-v"
            [style.top.px]="verticalThumbTopPx()"
            [style.width.px]="thumbSize()"
            [style.height.px]="thumbSize()"
            [style.left.px]="verticalThumbLeftPx()"
            [style.borderRadius.px]="thumbSize() / 2"
          ></div>
        }
      }
    </div>
  `,
})
export class DpSliderComponent {
  @ViewChild('trackHost') trackHostRef?: ElementRef<any>;

  private readonly valueSignal = signal<number>(0);
  private readonly minSignal = signal<number>(0);
  private readonly maxSignal = signal<number>(1);
  private readonly stepSignal = signal<number>(0.01);
  private readonly mouseStepSizeSignal = signal<number>(0.05);
  readonly orientationSignal = signal<SliderOrientation>('horizontal');
  readonly thickSignal = signal<boolean>(false);
  readonly disabledSignal = signal<boolean>(false);
  readonly alwaysShowThumbSignal = signal<boolean>(false);
  readonly accentColorSignal = signal<string>('');
  readonly verticalHeightSignal = signal<number>(140);

  readonly isDragging = signal<boolean>(false);
  readonly isHovered = signal<boolean>(false);
  private activePointerId: number | undefined;

  @Input()
  set value(v: number) {
    this.valueSignal.set(clampNumber(Number(v), this.minSignal(), this.maxSignal()));
  }
  get value(): number {
    return this.valueSignal();
  }

  @Input()
  set min(v: number) {
    const parsed = Number(v);
    if (Number.isFinite(parsed)) {
      this.minSignal.set(parsed);
      this.valueSignal.set(clampNumber(this.valueSignal(), parsed, this.maxSignal()));
    }
  }
  get min(): number {
    return this.minSignal();
  }

  @Input()
  set max(v: number) {
    const parsed = Number(v);
    if (Number.isFinite(parsed)) {
      this.maxSignal.set(parsed);
      this.valueSignal.set(clampNumber(this.valueSignal(), this.minSignal(), parsed));
    }
  }
  get max(): number {
    return this.maxSignal();
  }

  @Input()
  set step(v: number) {
    const parsed = Number(v);
    this.stepSignal.set(Number.isFinite(parsed) && parsed >= 0 ? parsed : 0);
  }
  get step(): number {
    return this.stepSignal();
  }

  @Input()
  set mouseStepSize(v: number) {
    const parsed = Number(v);
    this.mouseStepSizeSignal.set(Number.isFinite(parsed) && parsed >= 0 ? parsed : 0.05);
  }

  @Input()
  set orientation(v: SliderOrientation) {
    this.orientationSignal.set(v === 'vertical' ? 'vertical' : 'horizontal');
  }

  @Input()
  set thick(v: boolean) {
    this.thickSignal.set(Boolean(v));
  }

  @Input()
  set disabled(v: boolean) {
    this.disabledSignal.set(Boolean(v));
  }

  @Input()
  set alwaysShowThumb(v: boolean) {
    this.alwaysShowThumbSignal.set(Boolean(v));
  }

  @Input()
  set accentColor(v: string) {
    this.accentColorSignal.set(v ?? '');
  }

  @Input()
  set verticalHeight(v: number) {
    const parsed = Number(v);
    if (Number.isFinite(parsed) && parsed > 0) {
      this.verticalHeightSignal.set(parsed);
    }
  }

  @Output() readonly valueChange = new EventEmitter<number>();
  @Output() readonly scrubEnd = new EventEmitter<number>();

  readonly fraction = computed<number>(() =>
    valueToFraction(this.valueSignal(), this.minSignal(), this.maxSignal()),
  );
  readonly verticalFillPx = computed<number>(() =>
    Math.round(this.fraction() * this.verticalHeightSignal()),
  );
  readonly verticalThumbTopPx = computed<number>(() => {
    const h = this.verticalHeightSignal();
    const t = this.thumbSize();
    return Math.round((1 - this.fraction()) * h - t / 2);
  });
  readonly verticalThumbLeftPx = computed<number>(() => Math.round((28 - this.thumbSize()) / 2));

  readonly percent = computed<number>(() => Number((this.fraction() * 100).toFixed(2)));

  readonly trackThickness = computed<number>(() => (this.thickSignal() ? 6 : 3));
  readonly thumbSize = computed<number>(() => (this.thickSignal() ? 14 : 12));
  readonly showThumb = computed<boolean>(
    () =>
      !this.disabledSignal() &&
      (this.alwaysShowThumbSignal() || this.isHovered() || this.isDragging()),
  );

  onPointerDown(event: MasonPointerEventLike): void {
    if (this.disabledSignal() || (event.button !== undefined && event.button !== 0)) {
      return;
    }
    event.preventDefault?.();
    this.isDragging.set(true);
    this.activePointerId = event.pointerId;
    trySetPointerCapture(event.currentTarget ?? event.object ?? event.target, event.pointerId);
    this.updateFromPointer(event);
  }

  onPointerMove(event: MasonPointerEventLike): void {
    if (!this.isDragging() || this.disabledSignal()) {
      return;
    }
    this.updateFromPointer(event);
  }

  onPointerUp(event: MasonPointerEventLike): void {
    if (!this.isDragging()) {
      return;
    }
    tryReleasePointerCapture(
      event.currentTarget ?? event.object ?? event.target,
      this.activePointerId ?? event.pointerId,
    );
    this.isDragging.set(false);
    this.activePointerId = undefined;
    this.scrubEnd.emit(this.valueSignal());
  }

  onWheel(event: MasonPointerEventLike): void {
    if (this.disabledSignal() || typeof event?.deltaY !== 'number') {
      return;
    }
    const next = wheelDeltaToSliderValue(
      this.valueSignal(),
      event.deltaY,
      this.minSignal(),
      this.maxSignal(),
      this.mouseStepSizeSignal(),
    );
    if (next !== this.valueSignal()) {
      this.valueSignal.set(next);
      this.valueChange.emit(next);
    }
  }

  private updateFromPointer(event: MasonPointerEventLike): void {
    const rect = measureElementRect(this.trackHostRef?.nativeElement);
    const point = getPointerClientPoint(event);
    const next = pointerToSliderValue({
      clientX: point.x,
      clientY: point.y,
      rect,
      orientation: this.orientationSignal(),
      min: this.minSignal(),
      max: this.maxSignal(),
      step: this.stepSignal(),
    });
    if (next !== this.valueSignal()) {
      this.valueSignal.set(next);
      this.valueChange.emit(next);
    }
  }
}
