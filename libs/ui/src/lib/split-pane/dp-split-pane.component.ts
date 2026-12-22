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
import { normalizePaneSizes, pixelsToPercentDelta, resizeSplitPanes } from './split-pane.math';

/**
 * Interactive 2-pane or 3-pane horizontal split layout replacing `angular-split`.
 * Uses W3C Pointer Events + `setPointerCapture` for smooth, zero-drop dragging on MasonKit Windows.
 */
@Component({
  selector: 'dp-split-pane',
  standalone: true,
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div #container class="dp-split-pane">
      <div class="dp-split-pane-panel" [style.width.%]="resolvedSizes()[0]">
        <ng-content select="[dpPaneFirst]" />
      </div>

      <div
        class="dp-split-gutter"
        [class.dp-split-gutter-active]="activeHandle() === 0"
        [class.dp-split-gutter-disabled]="disabledSignal()"
        [style.width.px]="gutterSizeSignal()"
        (pointerdown)="onGutterPointerDown($event, 0)"
        (pointermove)="onGutterPointerMove($event)"
        (pointerup)="onGutterPointerUp($event)"
        (pointercancel)="onGutterPointerUp($event)"
      >
        <div class="dp-split-gutter-line"></div>
      </div>

      <div class="dp-split-pane-panel" [style.width.%]="resolvedSizes()[1]">
        <ng-content select="[dpPaneSecond]" />
      </div>

      @if (paneCountSignal() === 3) {
        <div
          class="dp-split-gutter"
          [class.dp-split-gutter-active]="activeHandle() === 1"
          [class.dp-split-gutter-disabled]="disabledSignal()"
          [style.width.px]="gutterSizeSignal()"
          (pointerdown)="onGutterPointerDown($event, 1)"
          (pointermove)="onGutterPointerMove($event)"
          (pointerup)="onGutterPointerUp($event)"
          (pointercancel)="onGutterPointerUp($event)"
        >
          <div class="dp-split-gutter-line"></div>
        </div>

        <div class="dp-split-pane-panel" [style.width.%]="resolvedSizes()[2]">
          <ng-content select="[dpPaneThird]" />
        </div>
      }
    </div>
  `,
})
export class DpSplitPaneComponent {
  @ViewChild('container') containerRef?: ElementRef<any>;

  readonly paneCountSignal = signal<2 | 3>(2);
  private readonly sizesSignal = signal<number[]>([30, 70]);
  private readonly minSizesSignal = signal<number[]>([15, 25, 20]);
  private readonly maxSizesSignal = signal<number[] | undefined>(undefined);
  readonly gutterSizeSignal = signal<number>(6);
  readonly disabledSignal = signal<boolean>(false);

  readonly activeHandle = signal<number | null>(null);
  private dragStartX = 0;
  private dragStartSizes: number[] = [];
  private dragContainerWidth = 0;
  private activePointerId: number | undefined;

  @Input()
  set panes(value: 2 | 3) {
    const count: 2 | 3 = value === 3 ? 3 : 2;
    this.paneCountSignal.set(count);
    const current = this.sizesSignal();
    if (current.length !== count) {
      const defaults = count === 3 ? [25, 50, 25] : [30, 70];
      this.sizesSignal.set(normalizePaneSizes(defaults, this.minSizesSignal(), this.maxSizesSignal()));
    }
  }
  get panes(): 2 | 3 {
    return this.paneCountSignal();
  }

  @Input()
  set sizes(value: readonly number[]) {
    if (!value || value.length < 2) {
      return;
    }
    const count = this.paneCountSignal();
    const sliced = value.slice(0, count);
    this.sizesSignal.set(normalizePaneSizes(sliced, this.minSizesSignal(), this.maxSizesSignal()));
  }
  get sizes(): number[] {
    return this.resolvedSizes();
  }

  @Input()
  set minSizes(value: readonly number[]) {
    if (value && value.length > 0) {
      this.minSizesSignal.set([...value]);
      this.sizesSignal.set(
        normalizePaneSizes(this.sizesSignal(), value, this.maxSizesSignal()),
      );
    }
  }

  @Input()
  set maxSizes(value: readonly number[] | undefined) {
    this.maxSizesSignal.set(value ? [...value] : undefined);
    this.sizesSignal.set(
      normalizePaneSizes(this.sizesSignal(), this.minSizesSignal(), value),
    );
  }

  @Input()
  set gutterSize(value: number) {
    const parsed = Number(value);
    this.gutterSizeSignal.set(Number.isFinite(parsed) && parsed >= 2 ? parsed : 6);
  }

  @Input()
  set disabled(value: boolean) {
    this.disabledSignal.set(Boolean(value));
  }

  @Output() readonly sizesChange = new EventEmitter<number[]>();
  @Output() readonly dragEnd = new EventEmitter<number[]>();

  readonly resolvedSizes = computed<number[]>(() => {
    const count = this.paneCountSignal();
    const raw = this.sizesSignal();
    const aligned = raw.length === count ? raw : count === 3 ? [25, 50, 25] : [30, 70];
    return normalizePaneSizes(aligned, this.minSizesSignal(), this.maxSizesSignal());
  });

  onGutterPointerDown(event: MasonPointerEventLike, handleIndex: number): void {
    if (this.disabledSignal() || (event.button !== undefined && event.button !== 0)) {
      return;
    }
    event.preventDefault?.();
    this.activeHandle.set(handleIndex);
    this.activePointerId = event.pointerId;
    this.dragStartX = getPointerClientPoint(event).x;
    this.dragStartSizes = [...this.resolvedSizes()];

    const containerRect = measureElementRect(this.containerRef?.nativeElement);
    const gutterCount = this.paneCountSignal() - 1;
    this.dragContainerWidth = Math.max(1, containerRect.width - gutterCount * this.gutterSizeSignal());

    trySetPointerCapture(event.currentTarget ?? event.object ?? event.target, event.pointerId);
  }

  onGutterPointerMove(event: MasonPointerEventLike): void {
    const handle = this.activeHandle();
    if (handle === null) {
      return;
    }
    const currentX = getPointerClientPoint(event).x;
    const deltaPx = currentX - this.dragStartX;
    const deltaPercent = pixelsToPercentDelta(deltaPx, this.dragContainerWidth);
    const updated = resizeSplitPanes(
      this.dragStartSizes,
      handle,
      deltaPercent,
      this.minSizesSignal(),
      this.maxSizesSignal(),
    );
    this.sizesSignal.set(updated);
    this.sizesChange.emit(updated);
  }

  onGutterPointerUp(event: MasonPointerEventLike): void {
    if (this.activeHandle() === null) {
      return;
    }
    tryReleasePointerCapture(event.currentTarget ?? event.object ?? event.target, this.activePointerId ?? event.pointerId);
    this.activeHandle.set(null);
    this.activePointerId = undefined;
    this.dragEnd.emit([...this.resolvedSizes()]);
  }
}
