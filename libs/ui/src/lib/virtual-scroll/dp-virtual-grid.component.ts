import { NgTemplateOutlet } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ContentChild,
  ElementRef,
  EventEmitter,
  Input,
  NO_ERRORS_SCHEMA,
  Output,
  TemplateRef,
  ViewChild,
  computed,
  signal,
} from '@angular/core';
import { measureElementRect } from '../utils/mason-helpers';
import {
  VirtualGridRange,
  VirtualScrollAlign,
  computeGridScrollOffsetForIndex,
  computeVirtualGridRange,
} from './virtual-scroll.math';

export interface DpVirtualGridItemContext<T> {
  $implicit: T;
  index: number;
}

export interface DpVirtualGridRow<T> {
  rowIndex: number;
  cells: Array<{ item: T; index: number; trackKey: unknown }>;
}

/**
 * Windowed virtualized grid built over MasonKit `<scroll>`.
 * Renders only visible + overscan rows of fixed-size tiles (Albums, Artists, Playlists).
 */
@Component({
  selector: 'dp-virtual-grid',
  standalone: true,
  imports: [NgTemplateOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <scroll
      #scrollHost
      class="dp-virtual-scroll"
      (scroll)="onScroll($event)"
      (layoutChanged)="onLayoutChanged()"
    >
      <div class="dp-virtual-content">
        @if (range().topSpacer > 0) {
          <div class="dp-virtual-spacer" [style.height.px]="range().topSpacer"></div>
        }

        @for (row of visibleRows(); track $index) {
          <div
            class="dp-virtual-grid-row"
            [style.height.px]="itemHeightSignal()"
            [style.marginBottom.px]="gapSignal()"
            [style.gap.px]="gapSignal()"
          >
            @for (cell of row.cells; track $index) {
              <div
                class="dp-virtual-grid-cell"
                [style.width.px]="itemWidthSignal()"
                [style.height.px]="itemHeightSignal()"
              >
                @if (itemTemplate) {
                  <ng-container
                    [ngTemplateOutlet]="itemTemplate"
                    [ngTemplateOutletContext]="{ $implicit: cell.item, index: cell.index }"
                  />
                }
              </div>
            }
          </div>
        }

        @if (range().bottomSpacer > 0) {
          <div class="dp-virtual-spacer" [style.height.px]="range().bottomSpacer"></div>
        }
      </div>
    </scroll>
  `,
})
export class DpVirtualGridComponent<T = unknown> implements AfterViewInit {
  @ViewChild('scrollHost') scrollHostRef?: ElementRef<any>;
  @ContentChild(TemplateRef) itemTemplate?: TemplateRef<DpVirtualGridItemContext<T>>;

  private readonly itemsSignal = signal<readonly T[]>([]);
  readonly itemWidthSignal = signal<number>(140);
  readonly itemHeightSignal = signal<number>(186);
  readonly gapSignal = signal<number>(12);
  private readonly overscanRowsSignal = signal<number>(2);
  private readonly scrollTopSignal = signal<number>(0);
  private readonly viewportHeightSignal = signal<number>(540);
  private readonly viewportWidthSignal = signal<number>(760);
  private readonly trackByFnSignal = signal<((index: number, item: T) => unknown) | null>(null);
  private lastScrollTop = 0;
  private lastAtTop = true;
  private lastStartRow = -1;
  private lastEndRow = -1;
  private lastColumns = -1;

  @Input()
  set items(value: readonly T[] | null | undefined) {
    this.itemsSignal.set(value ?? []);
  }
  get items(): readonly T[] {
    return this.itemsSignal();
  }

  @Input()
  set itemWidth(value: number) {
    const parsed = Number(value);
    this.itemWidthSignal.set(Number.isFinite(parsed) && parsed > 0 ? parsed : 140);
  }
  get itemWidth(): number {
    return this.itemWidthSignal();
  }

  @Input()
  set itemHeight(value: number) {
    const parsed = Number(value);
    this.itemHeightSignal.set(Number.isFinite(parsed) && parsed > 0 ? parsed : 186);
  }
  get itemHeight(): number {
    return this.itemHeightSignal();
  }

  @Input()
  set gap(value: number) {
    const parsed = Number(value);
    this.gapSignal.set(Number.isFinite(parsed) && parsed >= 0 ? parsed : 12);
  }
  get gap(): number {
    return this.gapSignal();
  }

  @Input()
  set overscanRows(value: number) {
    const parsed = Number(value);
    this.overscanRowsSignal.set(Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : 2);
  }
  get overscanRows(): number {
    return this.overscanRowsSignal();
  }

  @Input()
  set viewportWidth(value: number) {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed > 0) {
      this.viewportWidthSignal.set(parsed);
    }
  }

  @Input()
  set viewportHeight(value: number) {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed > 0) {
      this.viewportHeightSignal.set(parsed);
    }
  }

  @Input()
  set trackBy(fn: ((index: number, item: T) => unknown) | null | undefined) {
    this.trackByFnSignal.set(fn ?? null);
  }

  @Output() readonly visibleRangeChange = new EventEmitter<VirtualGridRange>();
  @Output() readonly scrolled = new EventEmitter<number>();

  readonly range = computed<VirtualGridRange>(() =>
    computeVirtualGridRange({
      itemCount: this.itemsSignal().length,
      itemWidth: this.itemWidthSignal(),
      itemHeight: this.itemHeightSignal(),
      gap: this.gapSignal(),
      scrollTop: this.scrollTopSignal(),
      viewportHeight: this.viewportHeightSignal(),
      viewportWidth: this.viewportWidthSignal(),
      overscanRows: this.overscanRowsSignal(),
    }),
  );

  readonly visibleRows = computed<DpVirtualGridRow<T>[]>(() => {
    const items = this.itemsSignal();
    const { columns, startRow, endRow } = this.range();
    const trackByFn = this.trackByFnSignal();
    const rows: DpVirtualGridRow<T>[] = [];

    for (let r = startRow; r < endRow; r++) {
      const cells: DpVirtualGridRow<T>['cells'] = [];
      const rowStart = r * columns;
      const rowEnd = Math.min(items.length, rowStart + columns);
      for (let i = rowStart; i < rowEnd; i++) {
        const item = items[i];
        cells.push({
          item,
          index: i,
          trackKey: trackByFn ? trackByFn(i, item) : i,
        });
      }
      if (cells.length > 0) {
        rows.push({ rowIndex: r, cells });
      }
    }

    return rows;
  });

  ngAfterViewInit(): void {
    this.measureViewport();
  }

  onLayoutChanged(): void {
    this.measureViewport();
  }

  onScroll(event?: any): void {
    let rawScrollTop: number;
    if (typeof event?.scrollY === 'number') {
      rawScrollTop = event.scrollY;
    } else if (typeof event?.target?.scrollTop === 'number') {
      rawScrollTop = event.target.scrollTop;
    } else if (typeof event?.object?.verticalOffset === 'number') {
      rawScrollTop = event.object.verticalOffset;
    } else {
      const host = this.scrollHostRef?.nativeElement ?? event?.object ?? event?.target;
      rawScrollTop = typeof host?.scrollTop === 'number' ? host.scrollTop : this.lastScrollTop;
    }
    const safeTop = Math.max(0, Number.isFinite(rawScrollTop) ? rawScrollTop : 0);
    if (safeTop === this.lastScrollTop) {
      return;
    }
    this.lastScrollTop = safeTop;

    const prevRange = this.range();
    const nextRange = computeVirtualGridRange({
      itemCount: this.itemsSignal().length,
      itemWidth: this.itemWidthSignal(),
      itemHeight: this.itemHeightSignal(),
      gap: this.gapSignal(),
      scrollTop: safeTop,
      viewportHeight: this.viewportHeightSignal(),
      viewportWidth: this.viewportWidthSignal(),
      overscanRows: this.overscanRowsSignal(),
    });
    const rangeChanged =
      nextRange.startIndex !== prevRange.startIndex ||
      nextRange.endIndex !== prevRange.endIndex ||
      nextRange.startRow !== prevRange.startRow ||
      nextRange.endRow !== prevRange.endRow ||
      nextRange.columns !== prevRange.columns;
    if (rangeChanged) {
      this.lastStartRow = nextRange.startRow;
      this.lastEndRow = nextRange.endRow;
      this.lastColumns = nextRange.columns;
      this.scrollTopSignal.set(safeTop);
      if (this.visibleRangeChange.observed) {
        this.visibleRangeChange.emit(nextRange);
      }
    }

    const atTop = safeTop <= 2;
    if (atTop !== this.lastAtTop) {
      this.lastAtTop = atTop;
      if (this.scrolled.observed) {
        this.scrolled.emit(safeTop);
      }
    }
  }

  scrollToIndex(index: number, align: VirtualScrollAlign = 'start'): void {
    const currentRange = this.range();
    const offset = computeGridScrollOffsetForIndex(
      index,
      this.itemsSignal().length,
      currentRange.columns,
      this.itemHeightSignal(),
      this.gapSignal(),
      this.viewportHeightSignal(),
      align,
      this.lastScrollTop,
    );
    this.scrollToOffset(offset);
  }

  scrollToTop(): void {
    this.scrollToOffset(0);
  }

  scrollToOffset(offset: number): void {
    const safeOffset = Math.max(0, offset);
    this.lastScrollTop = safeOffset;
    this.lastAtTop = safeOffset <= 2;
    this.scrollTopSignal.set(safeOffset);
    const currentRange = this.range();
    this.lastStartRow = currentRange.startRow;
    this.lastEndRow = currentRange.endRow;
    this.lastColumns = currentRange.columns;
    const host = this.scrollHostRef?.nativeElement;
    if (host) {
      if (typeof host.scrollTo === 'function') {
        host.scrollTo({ top: safeOffset, left: 0, behavior: 'instant' });
      } else if ('scrollTop' in host) {
        host.scrollTop = safeOffset;
      }
    }
    this.scrolled.emit(safeOffset);
    this.visibleRangeChange.emit(currentRange);
  }

  private measureViewport(): void {
    const host = this.scrollHostRef?.nativeElement;
    if (!host) {
      return;
    }
    const { width, height } = measureElementRect(host);
    const prevRange = this.range();
    let changed = false;

    if (width > 0 && Math.abs(width - this.viewportWidthSignal()) > 4) {
      this.viewportWidthSignal.set(width);
      changed = true;
    }
    if (height > 0 && Math.abs(height - this.viewportHeightSignal()) > 4) {
      this.viewportHeightSignal.set(height);
      changed = true;
    }
    if (changed) {
      const currentRange = this.range();
      const rangeChanged =
        currentRange.startIndex !== prevRange.startIndex ||
        currentRange.endIndex !== prevRange.endIndex ||
        currentRange.startRow !== prevRange.startRow ||
        currentRange.endRow !== prevRange.endRow ||
        currentRange.columns !== prevRange.columns;
      this.lastStartRow = currentRange.startRow;
      this.lastEndRow = currentRange.endRow;
      this.lastColumns = currentRange.columns;
      if (rangeChanged && this.visibleRangeChange.observed) {
        this.visibleRangeChange.emit(currentRange);
      }
    }
  }
}
