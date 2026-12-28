import { BehaviorSubject, Subject } from 'rxjs';
import { DragRect, IDesktopWindow, WindowBounds } from '@dyad/core';
import { getDyadNative, NativeDesktopShell } from './native-bridge.types';

export class WindowsDesktopWindowAdapter implements IDesktopWindow {
  readonly isDesktop = true;
  readonly usesNativeDragRegions = true;

  private readonly isMaximizedSubject = new BehaviorSubject<boolean>(false);
  private readonly isFullScreenSubject = new BehaviorSubject<boolean>(false);
  private readonly boundsChangedSubject = new Subject<WindowBounds>();
  private readonly beforeCloseSubject = new Subject<void>();

  readonly isMaximized$ = this.isMaximizedSubject.asObservable();
  readonly isFullScreen$ = this.isFullScreenSubject.asObservable();
  readonly boundsChanged$ = this.boundsChangedSubject.asObservable();
  readonly beforeClose$ = this.beforeCloseSubject.asObservable();

  private readonly shellOverride?: NativeDesktopShell;
  private eventsWired = false;
  private lastBounds: WindowBounds = {
    x: 50,
    y: 50,
    width: 1000,
    height: 650,
    isMaximized: false,
  };
  private lastClientSize: { width: number; height: number } = {
    width: 1000,
    height: 650,
  };

  private readonly onBoundsChanged = (_sender: unknown, json: string): void => {
    try {
      const parsed = JSON.parse(json) as Partial<WindowBounds> & {
        clientWidth?: number;
        clientHeight?: number;
      };
      const bounds: WindowBounds = {
        x: Number(parsed.x ?? this.lastBounds.x),
        y: Number(parsed.y ?? this.lastBounds.y),
        width: Number(parsed.width ?? this.lastBounds.width),
        height: Number(parsed.height ?? this.lastBounds.height),
        isMaximized: Boolean(parsed.isMaximized),
      };
      this.lastBounds = bounds;
      this.lastClientSize = {
        width: Number(parsed.clientWidth ?? bounds.width),
        height: Number(parsed.clientHeight ?? bounds.height),
      };
      if (this.isMaximizedSubject.value !== bounds.isMaximized) {
        this.isMaximizedSubject.next(bounds.isMaximized);
      }
      this.boundsChangedSubject.next(bounds);
    } catch {
      // Ignore malformed bounds payload
    }
  };

  private readonly onBeforeClose = (): void => {
    this.beforeCloseSubject.next();
  };

  constructor(shell?: NativeDesktopShell) {
    this.shellOverride = shell;
    this.wireEventsIfAvailable();
  }

  private get shell(): NativeDesktopShell {
    const s = this.shellOverride ?? getDyadNative()?.DyadDesktopShell?.Instance;
    if (!s) {
      throw new Error('DyadDesktopShell is not available in the current runtime.');
    }
    this.ensureEventsWired(s);
    return s;
  }

  private wireEventsIfAvailable(): void {
    const s = this.shellOverride ?? getDyadNative()?.DyadDesktopShell?.Instance;
    if (s) {
      this.ensureEventsWired(s);
    }
  }

  private ensureEventsWired(shell: NativeDesktopShell): void {
    if (this.eventsWired) {
      return;
    }
    this.eventsWired = true;
    shell.add_BoundsChanged(this.onBoundsChanged);
    shell.add_BeforeClose(this.onBeforeClose);
    try {
      this.isMaximizedSubject.next(Boolean(shell.IsMaximized()));
    } catch {
      // Ignore before Attach()
    }
  }

  /**
   * Attaches the native WinUI 3 shell to the visible NativeScript root FrameworkElement.
   */
  attach(rootFrameworkElement: unknown, hostWindow?: unknown): boolean {
    const ok =
      hostWindow !== undefined
        ? this.shell.Attach(rootFrameworkElement, hostWindow)
        : this.shell.Attach(rootFrameworkElement);
    if (ok) {
      try {
        const parsed = JSON.parse(this.shell.GetWindowBoundsJson()) as Partial<WindowBounds> & {
          clientWidth?: number;
          clientHeight?: number;
        };
        this.lastBounds = {
          x: Number(parsed.x ?? 50),
          y: Number(parsed.y ?? 50),
          width: Number(parsed.width ?? 1000),
          height: Number(parsed.height ?? 650),
          isMaximized: Boolean(parsed.isMaximized),
        };
        this.lastClientSize = {
          width: Number(parsed.clientWidth ?? this.lastBounds.width),
          height: Number(parsed.clientHeight ?? this.lastBounds.height),
        };
        this.isMaximizedSubject.next(this.lastBounds.isMaximized);
      } catch {
        // Ignore initial bounds read errors
      }
    }
    return ok;
  }

  minimize(): void {
    this.shell.Minimize();
  }

  toggleMaximize(): void {
    this.shell.ToggleMaximize();
    try {
      this.isMaximizedSubject.next(Boolean(this.shell.IsMaximized()));
    } catch {
      // Ignore
    }
  }

  close(): void {
    this.shell.Close();
  }

  confirmClose(): void {
    this.shell.ConfirmClose();
  }

  showAndFocus(): void {
    this.shell.ShowAndActivate();
  }

  hide(): void {
    this.shell.Hide();
  }

  setPlayerMode(mode: 'full' | 'cover', bounds: WindowBounds, alwaysOnTop: boolean, lockPosition = false): void {
    this.shell.SetPlayerMode(mode, JSON.stringify(bounds), alwaysOnTop, lockPosition);
    this.lastBounds = { ...bounds };
    this.isMaximizedSubject.next(mode === 'full' && Boolean(bounds.isMaximized));
  }

  setAlwaysOnTop(alwaysOnTop: boolean): void {
    this.shell.SetAlwaysOnTop(alwaysOnTop);
  }

  setLockPosition(lockPosition: boolean): void {
    this.shell.SetLockPosition(lockPosition);
  }

  setCloseToTray(closeToTray: boolean): void {
    this.shell.SetCloseToTray(closeToTray);
  }

  setMinimizeToTray(minimizeToTray: boolean): void {
    this.shell.SetMinimizeToTray(minimizeToTray);
  }

  setUseSystemTitleBar(useSystem: boolean): void {
    this.shell.SetTitleBarMode(useSystem);
  }

  setDragRegions(rects: DragRect[], passthroughRects?: DragRect[], maximizeRects?: DragRect[]): void {
    this.shell.SetDragRectanglesJson(
      JSON.stringify(rects),
      passthroughRects ? JSON.stringify(passthroughRects) : null,
      maximizeRects ? JSON.stringify(maximizeRects) : null
    );
  }

  beginDragMove(): void {
    this.shell.BeginDragMove();
  }

  getWindowSize(): { width: number; height: number } {
    try {
      const parsed = JSON.parse(this.shell.GetWindowBoundsJson()) as Partial<WindowBounds>;
      return {
        width: Number(parsed.width ?? this.lastBounds.width),
        height: Number(parsed.height ?? this.lastBounds.height),
      };
    } catch {
      return { width: this.lastBounds.width, height: this.lastBounds.height };
    }
  }

  getClientSize(): { width: number; height: number } {
    try {
      const parsed = JSON.parse(this.shell.GetWindowBoundsJson()) as Partial<WindowBounds> & {
        clientWidth?: number;
        clientHeight?: number;
      };
      return {
        width: Number(parsed.clientWidth ?? parsed.width ?? this.lastClientSize.width),
        height: Number(parsed.clientHeight ?? parsed.height ?? this.lastClientSize.height),
      };
    } catch {
      return { width: this.lastClientSize.width, height: this.lastClientSize.height };
    }
  }

  dispose(): void {
    const s = this.shellOverride ?? getDyadNative()?.DyadDesktopShell?.Instance;
    if (s && this.eventsWired) {
      try {
        s.remove_BoundsChanged(this.onBoundsChanged);
        s.remove_BeforeClose(this.onBeforeClose);
      } catch {
        // Ignore teardown errors
      }
      this.eventsWired = false;
    }
  }
}
