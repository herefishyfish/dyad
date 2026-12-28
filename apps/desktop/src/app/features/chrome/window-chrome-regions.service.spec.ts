import {
  EnvironmentInjector,
  Injector,
  createEnvironmentInjector,
  runInInjectionContext,
  signal,
  ɵChangeDetectionScheduler as ChangeDetectionScheduler,
  ɵEffectScheduler as EffectScheduler,
} from '@angular/core';
import { Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DYAD_DESKTOP_WINDOW,
  DragRect,
  IDesktopWindow,
  NotificationService,
  SettingsService,
  WindowBounds,
} from '@dyad/core';
import {
  buildStandardTitleBarRegions,
  measureViewRectDip,
} from './window-chrome-regions.util';

// Mock @dyad/ui with lightweight injectable tokens so Vitest tests WindowChromeRegionsService
// directly without pulling Angular JIT compilation for UI components.
const { MockDpModalService, MockDpContextMenuService, MockDpSemanticZoomService } = vi.hoisted(
  () => {
    class ModalSvc {
      readonly hasOpenModal = signal<boolean>(false);
    }
    class ContextMenuSvc {
      readonly isOpen = signal<boolean>(false);
    }
    class SemanticZoomSvc {
      readonly isOpen = signal<boolean>(false);
    }
    return {
      MockDpModalService: ModalSvc,
      MockDpContextMenuService: ContextMenuSvc,
      MockDpSemanticZoomService: SemanticZoomSvc,
    };
  },
);

vi.mock('@dyad/ui', () => ({
  DpModalService: MockDpModalService,
  DpContextMenuService: MockDpContextMenuService,
  DpSemanticZoomService: MockDpSemanticZoomService,
}));

import { WindowChromeRegionsService } from './window-chrome-regions.service';

class FakeSettingsService {
  readonly settings = signal<{ useSystemTitleBar: boolean; volume: number }>({
    useSystemTitleBar: false,
    volume: 0.7,
  });
}

class FakeNotificationService {
  readonly activeNotification = signal<{ message: string } | undefined>(undefined);
}

describe('window-chrome-regions helpers', () => {
  it('measures valid native view bounds in DIPs and ignores zero/unmounted views', () => {
    expect(measureViewRectDip(null)).toBeNull();
    expect(
      measureViewRectDip({
        getLocationInWindow: () => ({ x: 10, y: 0 }),
        nativeViewProtected: { ActualWidth: 0, ActualHeight: 46 },
      }),
    ).toBeNull();

    expect(
      measureViewRectDip({
        getLocationInWindow: () => ({ x: 240.4, y: -2 }),
        nativeViewProtected: { ActualWidth: 512.6, ActualHeight: 46 },
      }),
    ).toEqual({ x: 240, y: 0, width: 513, height: 46 });
  });

  it('builds non-overlapping drag, passthrough, and maximize rects for standard titlebars', () => {
    const result = buildStandardTitleBarRegions(
      1000,
      46,
      { x: 260, y: 0, width: 480, height: 46 },
      true,
    );

    expect(result.drag).toEqual([{ x: 260, y: 0, width: 480, height: 46 }]);
    // Maximize button sits at [908..954], Close button at [954..1000].
    expect(result.maximize).toEqual([{ x: 908, y: 0, width: 46, height: 46 }]);
    expect(result.passthrough).toEqual([
      { x: 0, y: 0, width: 260, height: 46 },
      { x: 740, y: 0, width: 168, height: 46 },
      { x: 954, y: 0, width: 46, height: 46 },
    ]);
  });

  it('respects rightInsetDip (Highlights / Now Playing 8 DIP padding) and notification bar y offset', () => {
    const result = buildStandardTitleBarRegions(
      1000,
      46,
      { x: 200, y: 36, width: 520, height: 46 },
      true,
      { rightInsetDip: 8 },
    );

    // Controls sit inside [0..992]: Close at [946..992], Maximize at [900..946], all at y = 36.
    expect(result.drag).toEqual([{ x: 200, y: 36, width: 520, height: 46 }]);
    expect(result.maximize).toEqual([{ x: 900, y: 36, width: 46, height: 46 }]);
    expect(result.passthrough).toEqual([
      { x: 0, y: 36, width: 200, height: 46 },
      { x: 720, y: 36, width: 180, height: 46 },
      { x: 946, y: 36, width: 54, height: 46 },
    ]);
  });

  it('clamps oversized drag rects against maximize and Cover Player rightReserveDip', () => {
    const full = buildStandardTitleBarRegions(
      1000,
      46,
      { x: 200, y: 0, width: 900, height: 46 },
      true,
    );
    expect(full.drag).toEqual([{ x: 200, y: 0, width: 708, height: 46 }]);
    expect(full.maximize).toEqual([{ x: 908, y: 0, width: 46, height: 46 }]);

    const cover = buildStandardTitleBarRegions(350, 36, { x: 0, y: 0, width: 350, height: 36 }, false, {
      rightReserveDip: 126,
    });
    expect(cover.drag).toEqual([{ x: 0, y: 0, width: 224, height: 36 }]);
    expect(cover.maximize).toEqual([]);
    expect(cover.passthrough).toEqual([{ x: 224, y: 0, width: 126, height: 36 }]);

    const coverFallback = buildStandardTitleBarRegions(350, 36, null, false, {
      topY: 36,
      rightReserveDip: 126,
    });
    expect(coverFallback.drag).toEqual([{ x: 0, y: 36, width: 224, height: 36 }]);
    expect(coverFallback.passthrough).toEqual([{ x: 224, y: 36, width: 126, height: 36 }]);
  });
});

describe('WindowChromeRegionsService', () => {
  let activeInjector: EnvironmentInjector | null = null;

  afterEach(() => {
    activeInjector?.destroy();
    activeInjector = null;
  });

  function setupService(options?: { windowWidth?: number; clientWidth?: number }) {
    const windowWidth = options?.windowWidth ?? 1016;
    const clientWidth = options?.clientWidth ?? 1000;
    const boundsChanged$ = new Subject<WindowBounds>();
    const calls: Array<{ drag: DragRect[]; passthrough: DragRect[]; maximize: DragRect[] }> = [];

    const desktopWindow: Partial<IDesktopWindow> = {
      isDesktop: true,
      usesNativeDragRegions: true,
      boundsChanged$: boundsChanged$.asObservable(),
      getWindowSize: () => ({ width: windowWidth, height: 650 }),
      getClientSize: () => ({ width: clientWidth, height: 642 }),
      setDragRegions: vi.fn((drag, passthrough = [], maximize = []) => {
        calls.push({ drag, passthrough, maximize });
      }),
    };

    const settings = new FakeSettingsService();
    const notifications = new FakeNotificationService();
    const modalService = new MockDpModalService();
    const contextMenuService = new MockDpContextMenuService();
    const semanticZoomService = new MockDpSemanticZoomService();

    const scheduledEffects = new Set<{ run(): void }>();
    const effectScheduler = {
      add(e: { run(): void }) {
        scheduledEffects.add(e);
      },
      schedule(e: { run(): void }) {
        scheduledEffects.add(e);
      },
      flush() {
        for (const e of Array.from(scheduledEffects)) {
          scheduledEffects.delete(e);
          e.run();
        }
      },
      remove(e: { run(): void }) {
        scheduledEffects.delete(e);
      },
    };

    const injector = createEnvironmentInjector(
      [
        { provide: ChangeDetectionScheduler, useValue: { notify() {}, runningTick: false } },
        { provide: EffectScheduler, useValue: effectScheduler },
        { provide: SettingsService, useValue: settings },
        { provide: NotificationService, useValue: notifications },
        { provide: MockDpModalService, useValue: modalService },
        { provide: MockDpContextMenuService, useValue: contextMenuService },
        { provide: MockDpSemanticZoomService, useValue: semanticZoomService },
        { provide: DYAD_DESKTOP_WINDOW, useValue: desktopWindow },
      ],
      Injector.NULL as unknown as EnvironmentInjector,
    );
    activeInjector = injector;

    const service = runInInjectionContext(
      injector,
      () => new WindowChromeRegionsService(desktopWindow as IDesktopWindow),
    );
    const flushEffects = () => {
      effectScheduler.flush();
    };
    return {
      service,
      flushEffects,
      settings,
      notifications,
      modalService,
      contextMenuService,
      semanticZoomService,
      desktopWindow,
      boundsChanged$,
      calls,
    };
  }

  it('uses clientWidth (not outer windowWidth), handles route-reuse stack handoff, and supports promote()', () => {
    const { service, flushEffects, calls } = setupService({ windowWidth: 1016, clientWidth: 1000 });

    const collectionHandle = service.register({
      headerHeight: () => 46,
      hasMaximizeButton: () => true,
      getDragSpacerView: () => ({
        getLocationInWindow: () => ({ x: 240, y: 0 }),
        nativeViewProtected: { ActualWidth: 500, ActualHeight: 46 },
      }),
    });
    flushEffects();

    // Maximize sits at 1000 - 92 = 908 (clientWidth), NOT 1016 - 92 = 924 (outer width).
    expect(calls[calls.length - 1].maximize).toEqual([{ x: 908, y: 0, width: 46, height: 46 }]);

    // Navigate to /settings (collection stays cached, settings registers on top)
    const settingsHandle = service.register({
      headerHeight: () => 46,
      hasMaximizeButton: () => true,
      rightInsetDip: () => 8,
      getDragSpacerView: () => ({
        getLocationInWindow: () => ({ x: 180, y: 0 }),
        nativeViewProtected: { ActualWidth: 540, ActualHeight: 46 },
      }),
    });
    flushEffects();
    expect(calls[calls.length - 1].maximize).toEqual([{ x: 900, y: 0, width: 46, height: 46 }]);

    // Return to cached /collection -> settings disposes -> collection registration is restored!
    settingsHandle.dispose();
    flushEffects();
    expect(calls[calls.length - 1].maximize).toEqual([{ x: 908, y: 0, width: 46, height: 46 }]);
    expect(calls[calls.length - 1].drag).toEqual([{ x: 240, y: 0, width: 500, height: 46 }]);

    // Promote brings an underlying cached route back to top even when another stays mounted.
    const otherHandle = service.register({
      headerHeight: () => 46,
      hasMaximizeButton: () => false,
      rightReserveDip: () => 126,
    });
    flushEffects();
    expect(calls[calls.length - 1].maximize).toEqual([]);

    collectionHandle.promote();
    flushEffects();
    expect(calls[calls.length - 1].maximize).toEqual([{ x: 908, y: 0, width: 46, height: 46 }]);

    otherHandle.dispose();
    collectionHandle.dispose();
  });

  it('suppresses regions for modal, context menu, semantic zoom, generic blockers, and useSystemTitleBar; ignores unrelated settings', () => {
    const {
      service,
      flushEffects,
      settings,
      notifications,
      modalService,
      contextMenuService,
      semanticZoomService,
      calls,
    } = setupService({ windowWidth: 1016, clientWidth: 1000 });

    const spacerY = signal(0);
    const queueOpen = signal(false);
    const unregBlocker = service.registerOverlayBlocker(() => queueOpen());

    const handle = service.register({
      headerHeight: () => 46,
      hasMaximizeButton: () => true,
      getDragSpacerView: () => ({
        getLocationInWindow: () => ({ x: 240, y: spacerY() }),
        nativeViewProtected: { ActualWidth: 500, ActualHeight: 46 },
      }),
    });
    flushEffects();
    const countAfterInit = calls.length;

    // Unrelated settings change (volume) must NOT re-push regions.
    settings.settings.set({ useSystemTitleBar: false, volume: 0.25 });
    flushEffects();
    expect(calls.length).toBe(countAfterInit);

    // Semantic zoom suppresses regions.
    semanticZoomService.isOpen.set(true);
    flushEffects();
    expect(calls[calls.length - 1]).toEqual({ drag: [], passthrough: [], maximize: [] });
    semanticZoomService.isOpen.set(false);
    flushEffects();
    expect(calls[calls.length - 1].maximize).toEqual([{ x: 908, y: 0, width: 46, height: 46 }]);

    // Generic overlay blocker (queue drawer) suppresses regions.
    queueOpen.set(true);
    flushEffects();
    expect(calls[calls.length - 1]).toEqual({ drag: [], passthrough: [], maximize: [] });
    queueOpen.set(false);
    flushEffects();
    expect(calls[calls.length - 1].maximize).toEqual([{ x: 908, y: 0, width: 46, height: 46 }]);

    // Modal & context menu suppress regions.
    modalService.hasOpenModal.set(true);
    flushEffects();
    expect(calls[calls.length - 1]).toEqual({ drag: [], passthrough: [], maximize: [] });
    modalService.hasOpenModal.set(false);
    contextMenuService.isOpen.set(true);
    flushEffects();
    expect(calls[calls.length - 1]).toEqual({ drag: [], passthrough: [], maximize: [] });
    contextMenuService.isOpen.set(false);
    flushEffects();

    // Notification bar shifts spacer y to 36 -> maximize & drag both shift to y = 36.
    spacerY.set(36);
    notifications.activeNotification.set({ message: 'Indexing...' });
    flushEffects();
    expect(calls[calls.length - 1].maximize).toEqual([{ x: 908, y: 36, width: 46, height: 46 }]);
    expect(calls[calls.length - 1].drag).toEqual([{ x: 240, y: 36, width: 500, height: 46 }]);

    // Toggling useSystemTitleBar clears regions.
    settings.settings.set({ useSystemTitleBar: true, volume: 0.25 });
    flushEffects();
    expect(calls[calls.length - 1]).toEqual({ drag: [], passthrough: [], maximize: [] });

    unregBlocker();
    handle.dispose();
  });
});
