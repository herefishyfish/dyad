import {
  Directive,
  HostListener,
  Inject,
  Input,
  OnDestroy,
  Optional,
  inject,
  signal,
} from '@angular/core';
import { DYAD_CONSTANTS, DYAD_DESKTOP_WINDOW, IDesktopWindow } from '@dyad/core';
import {
  MeasuredViewLike,
  WindowChromeRegistrationHandle,
  WindowChromeRegionsService,
} from './window-chrome-regions.service';

/**
 * Registers the host spacer element as the active custom window drag region with
 * `WindowChromeRegionsService` (for native WinUI 3 `SetDragRectangles` / Snap Layouts)
 * and handles non-Windows pointer-down `beginDragMove()` fallback.
 */
@Directive({
  selector: '[dpWindowDragRegion]',
  standalone: true,
})
export class DpWindowDragRegionDirective implements OnDestroy {
  private readonly chromeRegions = inject(WindowChromeRegionsService, { optional: true });

  private readonly headerHeightSignal = signal<number>(DYAD_CONSTANTS.titlebarHeightPx);
  private readonly hasMaximizeSignal = signal<boolean>(true);
  private readonly rightInsetSignal = signal<number>(0);
  private readonly rightReserveSignal = signal<number>(0);
  private readonly disabledSignal = signal<boolean>(false);

  private spacerView: MeasuredViewLike | null = null;
  private readonly handle?: WindowChromeRegistrationHandle;

  constructor(
    @Optional() @Inject(DYAD_DESKTOP_WINDOW) private readonly desktopWindow?: IDesktopWindow,
  ) {
    this.handle = this.chromeRegions?.register({
      headerHeight: () => this.headerHeightSignal(),
      hasMaximizeButton: () => this.hasMaximizeSignal(),
      rightInsetDip: () => this.rightInsetSignal(),
      rightReserveDip: () => this.rightReserveSignal(),
      isDisabled: () => this.disabledSignal(),
      getDragSpacerView: () => this.spacerView,
    });
  }

  @Input()
  set dpDragHeaderHeight(value: number) {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed > 0) {
      this.headerHeightSignal.set(parsed);
    }
  }

  @Input()
  set dpDragHasMaximize(value: boolean) {
    this.hasMaximizeSignal.set(Boolean(value));
  }

  @Input()
  set dpDragRightInset(value: number) {
    const parsed = Number(value);
    this.rightInsetSignal.set(Number.isFinite(parsed) && parsed >= 0 ? parsed : 0);
  }

  @Input()
  set dpDragRightReserve(value: number) {
    const parsed = Number(value);
    this.rightReserveSignal.set(Number.isFinite(parsed) && parsed >= 0 ? parsed : 0);
  }

  @Input()
  set dpDragDisabled(value: boolean) {
    this.disabledSignal.set(Boolean(value));
  }

  @HostListener('loaded', ['$event'])
  onLoaded(event: { object?: MeasuredViewLike }): void {
    if (event?.object) {
      this.spacerView = event.object;
    }
    // Re-promote cached routes (e.g. /collection via DyadRouteReuseStrategy) when reattached.
    this.handle?.promote();
    this.chromeRegions?.notifyLayoutChanged();
  }

  @HostListener('layoutChanged', ['$event'])
  onLayoutChanged(event: { object?: MeasuredViewLike }): void {
    if (event?.object) {
      this.spacerView = event.object;
    }
    this.chromeRegions?.notifyLayoutChanged();
  }

  @HostListener('unloaded')
  onUnloaded(): void {
    this.spacerView = null;
    this.chromeRegions?.notifyLayoutChanged();
  }

  @HostListener('pointerdown', ['$event'])
  onPointerDown(event: { button?: number }): void {
    if (this.desktopWindow?.usesNativeDragRegions) {
      return;
    }
    if (this.disabledSignal()) {
      return;
    }
    if (event?.button !== undefined && event.button !== 0) {
      return;
    }
    this.desktopWindow?.beginDragMove();
  }

  ngOnDestroy(): void {
    this.spacerView = null;
    this.handle?.dispose();
  }
}
