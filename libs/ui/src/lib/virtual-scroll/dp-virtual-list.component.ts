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
  VirtualListRange,
  VirtualScrollAlign,
  computeScrollOffsetForIndex,
  computeVirtualListRange,
} from './virtual-scroll.math';

export interface DpVirtualListItemContext<T> {
  $implicit: T;
  index: number;
}

export interface DpVirtualListEntry<T> {
  item: T;
  index: number;
  trackKey: unknown;
}

/**
 * Windowed virtualized list built over MasonKit `<scroll>`.
 * Keeps only visible + overscan rows mounted so 10,000+ tracks scroll smoothly on Windows.
 */
@Component({
  selector: 'dp-virtual-list',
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

        @for (entry of visibleEntries(); track $index) {
          <div class="dp-virtual-row" [style.height.px]="itemHeightSignal()">
            @if (itemTemplate) {
              <ng-container
                [ngTemplateOutlet]="itemTemplate"
                [ngTemplateOutletContext]="{ $implicit: entry.item, index: entry.index }"
              />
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
export class DpVirtualListComponent<T = unknown> implements AfterViewInit {
  @ViewChild('scrollHost') scrollHostRef?: ElementRef<any>;
  @ContentChild(TemplateRef) itemTemplate?: TemplateRef<DpVirtualListItemContext<T>>;

  private readonly itemsSignal = signal<readonly T[]>([]);
  readonly itemHeightSignal = signal<number>(42);
  private readonly overscanSignal = signal<number>(6);
  private readonly scrollTopSignal = signal<number>(0);
  private readonly viewportHeightSignal = signal<number>(480);
  private readonly trackByFnSignal = signal<((index: number, item: T) => unknown) | null>(null);
  private lastScrollTop = 0;
  private lastAtTop = true;
  private lastRangeStart = -1;
  private lastRangeEnd = -1;

  @Input()
  set items(value: readonly T[] | null | undefined) {
    this.itemsSignal.set(value ?? []);
  }
  get items(): readonly T[] {
    return this.itemsSignal();
  }

  @Input()
  set itemHeight(value: number) {
    const parsed = Number(value);
    this.itemHeightSignal.set(Number.isFinite(parsed) && parsed > 0 ? parsed : 42);
  }
  get itemHeight(): number {
    return this.itemHeightSignal();
  }

  @Input()
  set overscan(value: number) {
    const parsed = Number(value);
    this.overscanSignal.set(Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : 6);
  }
  get overscan(): number {
    return this.overscanSignal();
  }

  @Input()
  set viewportHeight(value: number) {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed > 0) {
      this.viewportHeightSignal.set(parsed);
    }
  }
  get viewportHeight(): number {
    return this.viewportHeightSignal();
  }

  @Input()
  set trackBy(fn: ((index: number, item: T) => unknown) | null | undefined) {
    this.trackByFnSignal.set(fn ?? null);
  }

  @Output() readonly visibleRangeChange = new EventEmitter<VirtualListRange>();
  @Output() readonly scrolled = new EventEmitter<number>();

  readonly range = computed<VirtualListRange>(() =>
    computeVirtualListRange({
      itemCount: this.itemsSignal().length,
      itemHeight: this.itemHeightSignal(),
      scrollTop: this.scrollTopSignal(),
      viewportHeight: this.viewportHeightSignal(),
      overscan: this.overscanSignal(),
    }),
  );

  readonly visibleEntries = computed<DpVirtualListEntry<T>[]>(() => {
    const items = this.itemsSignal();
    const { startIndex, endIndex } = this.range();
    const trackByFn = this.trackByFnSignal();
    const entries: DpVirtualListEntry<T>[] = [];
    for (let i = startIndex; i < endIndex; i++) {
      const item = items[i];
      entries.push({
        item,
        index: i,
        trackKey: trackByFn ? trackByFn(i, item) : i,
      });
    }
    return entries;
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
    const nextRange = computeVirtualListRange({
      itemCount: this.itemsSignal().length,
      itemHeight: this.itemHeightSignal(),
      scrollTop: safeTop,
      viewportHeight: this.viewportHeightSignal(),
      overscan: this.overscanSignal(),
    });
    const rangeChanged =
      nextRange.startIndex !== prevRange.startIndex ||
      nextRange.endIndex !== prevRange.endIndex;
    if (rangeChanged) {
      this.lastRangeStart = nextRange.startIndex;
      this.lastRangeEnd = nextRange.endIndex;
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
    const offset = computeScrollOffsetForIndex(
      index,
      this.itemsSignal().length,
      this.itemHeightSignal(),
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
    this.lastRangeStart = currentRange.startIndex;
    this.lastRangeEnd = currentRange.endIndex;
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
    const { height } = measureElementRect(host);
    if (height > 0 && Math.abs(height - this.viewportHeightSignal()) > 4) {
      const prevRange = this.range();
      this.viewportHeightSignal.set(height);
      const currentRange = this.range();
      const rangeChanged =
        currentRange.startIndex !== prevRange.startIndex ||
        currentRange.endIndex !== prevRange.endIndex;
      this.lastRangeStart = currentRange.startIndex;
      this.lastRangeEnd = currentRange.endIndex;
      if (rangeChanged && this.visibleRangeChange.observed) {
        this.visibleRangeChange.emit(currentRange);
      }
    }
  }
}
