import {
  Inject,
  Injectable,
  OnDestroy,
  Optional,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { Subscription } from 'rxjs';
import {
  DYAD_DESKTOP_WINDOW,
  DragRect,
  IDesktopWindow,
  NotificationService,
  SettingsService,
} from '@dyad/core';
import {
  DpContextMenuService,
  DpModalService,
  DpSemanticZoomService,
} from '@dyad/ui';
import {
  MeasuredViewLike,
  buildStandardTitleBarRegions,
  measureViewRectDip,
} from './window-chrome-regions.util';

export type { MeasuredViewLike };
export { buildStandardTitleBarRegions, measureViewRectDip };

const NOTIFICATION_BAR_FALLBACK_HEIGHT = 36;

export interface WindowChromeRegistration {
  headerHeight: () => number;
  hasMaximizeButton: () => boolean;
  rightInsetDip?: () => number;
  rightReserveDip?: () => number;
  isDisabled?: () => boolean;
  getDragSpacerView?: () => MeasuredViewLike | null | undefined;
}

export interface WindowChromeRegistrationHandle {
  promote(): void;
  dispose(): void;
}

interface RegistrationEntry {
  readonly id: number;
  readonly registration: WindowChromeRegistration;
}

interface OverlayBlockerEntry {
  readonly id: number;
  readonly isBlocked: () => boolean;
}

@Injectable({ providedIn: 'root' })
export class WindowChromeRegionsService implements OnDestroy {
  private readonly settings = inject(SettingsService);
  private readonly modalService = inject(DpModalService);
  private readonly contextMenuService = inject(DpContextMenuService);
  private readonly semanticZoomService = inject(DpSemanticZoomService, { optional: true });
  private readonly notifications = inject(NotificationService, { optional: true });

  // Narrow computed signal so unrelated settings writes (e.g. volume, tab switch) never re-run region updates.
  private readonly useSystemTitleBar = computed<boolean>(
    () => this.settings.settings().useSystemTitleBar,
  );
  private readonly hasActiveNotification = computed<boolean>(
    () => this.notifications?.activeNotification() !== undefined,
  );

  private readonly registrationStack = signal<readonly RegistrationEntry[]>([]);
  private readonly overlayBlockers = signal<readonly OverlayBlockerEntry[]>([]);
  private readonly revision = signal<number>(0);
  private readonly subs = new Subscription();

  private nextId = 1;
  private lastSignature = '';
  private lastNotificationVisible = false;
  private deferredTimer: ReturnType<typeof setTimeout> | undefined;
  private settleTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    @Optional() @Inject(DYAD_DESKTOP_WINDOW) private readonly desktopWindow?: IDesktopWindow,
  ) {
    if (this.desktopWindow) {
      this.subs.add(
        this.desktopWindow.boundsChanged$.subscribe(() => {
          this.revision.update((v) => v + 1);
        }),
      );
    }

    effect(() => {
      const useSystem = this.useSystemTitleBar();
      const notificationVisible = this.hasActiveNotification();
      const hasOverlay =
        this.modalService.hasOpenModal() ||
        this.contextMenuService.isOpen() ||
        Boolean(this.semanticZoomService?.isOpen()) ||
        this.overlayBlockers().some((b) => b.isBlocked());
      const stack = this.registrationStack();
      const reg = stack.length > 0 ? stack[stack.length - 1].registration : null;
      this.revision();

      if (notificationVisible !== this.lastNotificationVisible) {
        this.lastNotificationVisible = notificationVisible;
        this.scheduleDeferredSync(true);
      }

      const disabled = useSystem || hasOverlay || !reg || Boolean(reg.isDisabled?.());
      const hasMax = !disabled && Boolean(reg?.hasMaximizeButton());
      this.applyRegions(disabled ? null : reg, hasMax, notificationVisible);
    });
  }

  register(registration: WindowChromeRegistration): WindowChromeRegistrationHandle {
    const id = this.nextId++;
    this.registrationStack.update((stack) => [...stack, { id, registration }]);
    this.scheduleDeferredSync();

    let disposed = false;
    return {
      promote: () => {
        if (disposed) return;
        this.promote(id);
      },
      dispose: () => {
        if (disposed) return;
        disposed = true;
        this.unregister(id);
      },
    };
  }

  registerOverlayBlocker(isBlocked: () => boolean): () => void {
    const id = this.nextId++;
    this.overlayBlockers.update((list) => [...list, { id, isBlocked }]);
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      this.overlayBlockers.update((list) => list.filter((entry) => entry.id !== id));
    };
  }

  notifyLayoutChanged(): void {
    this.revision.update((v) => v + 1);
  }

  forceSync(): void {
    this.lastSignature = '';
    this.revision.update((v) => v + 1);
    this.scheduleDeferredSync();
  }

  ngOnDestroy(): void {
    if (this.deferredTimer !== undefined) {
      clearTimeout(this.deferredTimer);
      this.deferredTimer = undefined;
    }
    if (this.settleTimer !== undefined) {
      clearTimeout(this.settleTimer);
      this.settleTimer = undefined;
    }
    this.subs.unsubscribe();
  }

  private promote(id: number): void {
    this.registrationStack.update((stack) => {
      const idx = stack.findIndex((entry) => entry.id === id);
      if (idx < 0 || idx === stack.length - 1) {
        return stack;
      }
      const next = stack.slice();
      const [entry] = next.splice(idx, 1);
      next.push(entry);
      return next;
    });
    this.revision.update((v) => v + 1);
    this.scheduleDeferredSync();
  }

  private unregister(id: number): void {
    this.registrationStack.update((stack) => stack.filter((entry) => entry.id !== id));
    this.scheduleDeferredSync();
  }

  private scheduleDeferredSync(includeSettlePass = false): void {
    if (this.deferredTimer !== undefined) {
      clearTimeout(this.deferredTimer);
    }
    this.deferredTimer = setTimeout(() => {
      this.deferredTimer = undefined;
      this.revision.update((v) => v + 1);
    }, 60);
    if (includeSettlePass) {
      if (this.settleTimer !== undefined) {
        clearTimeout(this.settleTimer);
      }
      this.settleTimer = setTimeout(() => {
        this.settleTimer = undefined;
        this.revision.update((v) => v + 1);
      }, 220);
    }
  }

  private applyRegions(
    reg: WindowChromeRegistration | null,
    hasMaximizeButton: boolean,
    notificationVisible: boolean,
  ): void {
    if (!this.desktopWindow?.usesNativeDragRegions) {
      return;
    }

    if (!reg) {
      this.pushRegions([], [], []);
      return;
    }

    const clientWidth = (
      this.desktopWindow.getClientSize?.() ?? this.desktopWindow.getWindowSize()
    ).width;
    const measured = measureViewRectDip(reg.getDragSpacerView?.());

    const { drag, passthrough, maximize } = buildStandardTitleBarRegions(
      clientWidth,
      reg.headerHeight(),
      measured,
      hasMaximizeButton,
      {
        topY: notificationVisible ? NOTIFICATION_BAR_FALLBACK_HEIGHT : 0,
        rightInsetDip: reg.rightInsetDip?.() ?? 0,
        rightReserveDip: reg.rightReserveDip?.() ?? 0,
      },
    );
    this.pushRegions(drag, passthrough, maximize);
  }

  private pushRegions(drag: DragRect[], passthrough: DragRect[], maximize: DragRect[]): void {
    if (!this.desktopWindow) {
      return;
    }
    const sig = JSON.stringify([drag, passthrough, maximize]);
    if (sig === this.lastSignature) {
      return;
    }
    this.lastSignature = sig;
    this.desktopWindow.setDragRegions(drag, passthrough, maximize);
  }
}
