import { BehaviorSubject, Observable, Subject } from 'rxjs';
import {
  DiscordPresencePayload,
  DragRect,
  IDesktopWindow,
  ILogger,
  IPlatformInfoAdapter,
  ISystemIntegration,
  MediaCommand,
  MediaMetadataPayload,
  PlatformRuntimeInfo,
  SystemPlatformInfo,
  WindowBounds,
} from '@dyad/core';
import { WebFileSystemAdapter } from './web-file-system.adapter';

export class WebPlatformInfoAdapter implements IPlatformInfoAdapter {
  getRuntimeInfo(): PlatformRuntimeInfo {
    return {
      platform: 'unknown',
      runtimeLabel: 'Web · Angular 21 + Web Audio',
      nativeBridgeReady: false,
    };
  }
}

export class WebDesktopWindowAdapter implements IDesktopWindow {
  readonly isDesktop = false;

  private readonly isMaximizedSubject = new BehaviorSubject<boolean>(false);
  private readonly isFullScreenSubject = new BehaviorSubject<boolean>(false);
  private readonly boundsChangedSubject = new Subject<WindowBounds>();
  private readonly beforeCloseSubject = new Subject<void>();

  readonly isMaximized$: Observable<boolean> = this.isMaximizedSubject.asObservable();
  readonly isFullScreen$: Observable<boolean> = this.isFullScreenSubject.asObservable();
  readonly boundsChanged$: Observable<WindowBounds> = this.boundsChangedSubject.asObservable();
  readonly beforeClose$: Observable<void> = this.beforeCloseSubject.asObservable();

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', () => {
        this.boundsChangedSubject.next({
          x: window.screenX || 0,
          y: window.screenY || 0,
          width: window.innerWidth,
          height: window.innerHeight,
          isMaximized: Boolean(document.fullscreenElement),
        });
      });
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('fullscreenchange', () => {
        const fs = Boolean(document.fullscreenElement);
        this.isFullScreenSubject.next(fs);
        this.isMaximizedSubject.next(fs);
      });
    }
  }

  minimize(): void {
    // Browser tabs cannot be minimized programmatically
  }

  toggleMaximize(): void {
    if (typeof document === 'undefined') return;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.();
    } else {
      void document.documentElement.requestFullscreen?.();
    }
  }

  close(): void {
    this.beforeCloseSubject.next();
  }

  confirmClose(): void {
    if (typeof window !== 'undefined') {
      window.close();
    }
  }

  showAndFocus(): void {
    if (typeof window !== 'undefined') {
      window.focus();
    }
  }

  hide(): void {
    // No-op in browser
  }

  setPlayerMode(_mode: 'full' | 'cover', _bounds: WindowBounds, _alwaysOnTop: boolean): void {
    // Handled via responsive route layout in browser
  }

  setAlwaysOnTop(_alwaysOnTop: boolean): void {
    // No-op in browser
  }

  setUseSystemTitleBar(_useSystem: boolean): void {
    // Browser uses standard tab chrome
  }

  setDragRegions(_rects: DragRect[]): void {
    // No-op in browser
  }

  beginDragMove(): void {
    // No-op in browser
  }

  getWindowSize(): { width: number; height: number } {
    if (typeof window === 'undefined') return { width: 1280, height: 800 };
    return { width: window.innerWidth, height: window.innerHeight };
  }
}

function normalizeKeyboardEvent(e: KeyboardEvent): string {
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  parts.push(e.code || e.key);
  return parts.join('+');
}

export class WebSystemIntegrationAdapter implements ISystemIntegration {
  private readonly nativeThemeSubject = new Subject<boolean>();
  private readonly accentColorSubject = new Subject<string>();
  private readonly mediaCommandSubject = new Subject<MediaCommand>();
  private readonly filesOpenedSubject = new Subject<string[]>();
  private readonly keyboardShortcutSubject = new Subject<string>();
  private readonly trayShowSubject = new Subject<void>();
  private readonly trayExitSubject = new Subject<void>();

  readonly nativeThemeUpdated$: Observable<boolean> = this.nativeThemeSubject.asObservable();
  readonly accentColorChanged$: Observable<string> = this.accentColorSubject.asObservable();
  readonly mediaCommand$: Observable<MediaCommand> = this.mediaCommandSubject.asObservable();
  readonly filesOpened$: Observable<string[]> = this.filesOpenedSubject.asObservable();
  readonly keyboardShortcut$: Observable<string> = this.keyboardShortcutSubject.asObservable();
  readonly trayShowRequested$: Observable<void> = this.trayShowSubject.asObservable();
  readonly trayExitRequested$: Observable<void> = this.trayExitSubject.asObservable();

  constructor(private readonly fs: WebFileSystemAdapter) {
    this.wireBrowserEvents();
  }

  private wireBrowserEvents(): void {
    if (typeof window === 'undefined') return;

    // 1. OS dark/light media query
    if (typeof window.matchMedia === 'function') {
      const mql = window.matchMedia('(prefers-color-scheme: dark)');
      mql.addEventListener?.('change', (ev) => this.nativeThemeSubject.next(ev.matches));
    }

    // 2. Global keyboard shortcuts (skip plain keys when focused inside text inputs or interactive buttons)
    window.addEventListener('keydown', (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase() ?? '';
      const isTextInput = tag === 'INPUT' || tag === 'TEXTAREA' || Boolean(target?.isContentEditable);
      if (isTextInput && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== 'Escape') {
        return;
      }
      const isButtonLike =
        tag === 'BUTTON' ||
        tag === 'A' ||
        target?.getAttribute?.('role') === 'button';
      const shortcut = normalizeKeyboardEvent(e);
      if (shortcut === 'Space' && isButtonLike) {
        return;
      }
      if (shortcut === 'Ctrl+KeyF' || shortcut === 'Space') {
        if (!isTextInput || shortcut === 'Ctrl+KeyF') {
          e.preventDefault();
        }
      }
      this.keyboardShortcutSubject.next(shortcut);
    });

    // 3. Drag-and-drop audio files directly onto the browser window
    window.addEventListener('dragover', (e: DragEvent) => {
      if (e.dataTransfer?.types?.includes('Files')) {
        e.preventDefault();
      }
    });

    window.addEventListener('drop', (e: DragEvent) => {
      const list = e.dataTransfer?.files;
      if (!list || list.length === 0) return;
      e.preventDefault();
      const paths: string[] = [];
      for (let i = 0; i < list.length; i++) {
        const file = list[i];
        paths.push(this.fs.registerBrowserFile(`/music/Dropped/${file.name}`, file));
      }
      if (paths.length > 0) {
        this.filesOpenedSubject.next(paths);
      }
    });

    // 4. Browser Media Session API (hardware media keys & OS flyout)
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator && navigator.mediaSession) {
      const ms = navigator.mediaSession;
      const safeSet = (action: MediaSessionAction, cmd: MediaCommand): void => {
        try {
          ms.setActionHandler(action, () => this.mediaCommandSubject.next(cmd));
        } catch {
          // Unsupported action
        }
      };
      safeSet('play', 'play');
      safeSet('pause', 'pause');
      safeSet('previoustrack', 'previous');
      safeSet('nexttrack', 'next');
      safeSet('stop', 'stop');
    }
  }

  getApplicationDataDirectory(): string {
    return '/dyad';
  }

  getMusicDirectory(): string {
    return '/music';
  }

  getBundledAssetsDirectory(): string {
    return '/assets';
  }

  getPlatformInfo(): SystemPlatformInfo {
    return { os: 'linux', version: 'web', arch: 'wasm' };
  }

  async showSelectFolderDialogAsync(_title: string): Promise<string> {
    return this.fs.pickDirectoryInteractiveAsync();
  }

  async showSelectFileDialogAsync(_title: string, extensions?: readonly string[]): Promise<string> {
    return this.fs.pickFileInteractiveAsync(extensions);
  }

  async showSaveFileDialogAsync(_title: string, defaultPath: string): Promise<string> {
    return defaultPath;
  }

  async openExternalUrlAsync(url: string): Promise<void> {
    if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }

  async openPathAsync(_path: string): Promise<void> {
    // No-op in browser sandbox
  }

  showFileInDirectory(_filePath: string): void {
    // No-op in browser sandbox
  }

  async moveFileToTrashAsync(filePath: string): Promise<void> {
    await this.fs.deleteFileIfExistsAsync(filePath);
  }

  shouldUseDarkColors(): boolean {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return true;
  }

  getSystemAccentColor(): string {
    return '#4883e0';
  }

  setTrayVisible(_visible: boolean, _invertIcon: boolean): void {}
  updateTrayIcon(_invertIcon: boolean): void {}
  updateTrayContextMenu(_labels: { showLabel: string; exitLabel: string }): void {}
  updateTaskbarControls(_state: {
    isPlaying: boolean;
    playPauseLabel: string;
    nextLabel: string;
    previousLabel: string;
  }): void {}

  setMediaMetadata(metadata: MediaMetadataPayload): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') {
      return;
    }
    const artwork = metadata.artworkPath
      ? [{ src: this.fs.getObjectUrl(metadata.artworkPath), sizes: '360x360', type: 'image/jpeg' }]
      : [];
    navigator.mediaSession.metadata = new MediaMetadata({
      title: metadata.title,
      artist: metadata.artist,
      album: metadata.album,
      artwork,
    });
  }

  clearMediaMetadata(): void {
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator && navigator.mediaSession) {
      navigator.mediaSession.metadata = null;
    }
  }

  setMediaPlaybackState(
    state: 'playing' | 'paused' | 'stopped',
    positionSeconds?: number,
    durationSeconds?: number,
    rate?: number
  ): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !navigator.mediaSession) {
      return;
    }
    navigator.mediaSession.playbackState = state === 'stopped' ? 'none' : state;
    if (
      typeof navigator.mediaSession.setPositionState === 'function' &&
      durationSeconds &&
      durationSeconds > 0
    ) {
      try {
        navigator.mediaSession.setPositionState({
          duration: durationSeconds,
          playbackRate: rate ?? 1,
          position: Math.max(0, Math.min(durationSeconds, positionSeconds ?? 0)),
        });
      } catch {
        // Ignore invalid position state
      }
    }
  }

  setDiscordPresence(_presence: DiscordPresencePayload): void {}
  clearDiscordPresence(): void {}
  consumeInitialFiles(): string[] {
    return [];
  }
}

export class WebLoggerAdapter implements ILogger {
  info(message: string, callerClass?: string, callerMethod?: string): void {
    console.info(this.fmt('INFO', callerClass, callerMethod), message);
  }
  warn(message: string, callerClass?: string, callerMethod?: string): void {
    console.warn(this.fmt('WARN', callerClass, callerMethod), message);
  }
  error(error: unknown, message: string, callerClass?: string, callerMethod?: string): void {
    console.error(this.fmt('ERROR', callerClass, callerMethod), message, error);
  }
  getLogFilePath(): string {
    return '/dyad/logs/Dyad.log';
  }
  private fmt(level: string, cls?: string, method?: string): string {
    const who = [cls, method].filter(Boolean).join('.');
    return who ? `[Dyad:Web][${level}][${who}]` : `[Dyad:Web][${level}]`;
  }
}
