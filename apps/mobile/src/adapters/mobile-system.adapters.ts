import { Application, Folder, Screen, Utils, isAndroid, isIOS, knownFolders } from '@nativescript/core';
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
import { MobileFileSystemAdapter } from './mobile-file-system.adapter';
import {
  AndroidDyadCoreJni,
  getAndroidRustCoreVersion,
  isAndroidRustJniAvailable,
} from './mobile-rust-jni';

export class MobilePlatformInfoAdapter implements IPlatformInfoAdapter {
  private readonly jniOverride?: AndroidDyadCoreJni;

  constructor(jni?: AndroidDyadCoreJni) {
    this.jniOverride = jni;
  }

  getRuntimeSummary(): string {
    if (isAndroidRustJniAvailable(this.jniOverride)) {
      const version = getAndroidRustCoreVersion(this.jniOverride) || '0.1.0';
      return `Android · Rust dyad-core v${version}`;
    }
    return isAndroid
      ? 'Android · NativeScript'
      : isIOS
        ? 'iOS · NativeScript'
        : 'Mobile · NativeScript';
  }

  getRuntimeInfo(): PlatformRuntimeInfo {
    const rustReady = isAndroidRustJniAvailable(this.jniOverride);
    return {
      platform: rustReady || isAndroid ? 'android' : isIOS ? 'ios' : 'unknown',
      runtimeLabel: this.getRuntimeSummary(),
      nativeBridgeReady: Boolean(rustReady || isAndroid || isIOS),
    };
  }
}

export class MobileDesktopWindowAdapter implements IDesktopWindow {
  readonly isDesktop = false;
  readonly isMaximized$: Observable<boolean> = new BehaviorSubject<boolean>(false).asObservable();
  readonly isFullScreen$: Observable<boolean> = new BehaviorSubject<boolean>(false).asObservable();
  readonly boundsChanged$: Observable<WindowBounds> = new Subject<WindowBounds>().asObservable();
  readonly beforeClose$: Observable<void> = new Subject<void>().asObservable();

  minimize(): void {
    // No-op on mobile
  }
  toggleMaximize(): void {
    // No-op on mobile
  }
  close(): void {
    // No-op on mobile
  }
  confirmClose(): void {
    // No-op on mobile
  }
  showAndFocus(): void {
    // No-op on mobile
  }
  hide(): void {
    // No-op on mobile
  }
  setPlayerMode(_mode: 'full' | 'cover', _bounds: WindowBounds, _alwaysOnTop: boolean): void {
    // No-op on mobile
  }
  setAlwaysOnTop(_alwaysOnTop: boolean): void {
    // No-op on mobile
  }
  setUseSystemTitleBar(_useSystem: boolean): void {
    // No-op on mobile
  }
  setDragRegions(_rects: DragRect[]): void {
    // No-op on mobile
  }
  beginDragMove(): void {
    // No-op on mobile
  }
  getWindowSize(): { width: number; height: number } {
    try {
      return {
        width: Screen.mainScreen.widthDIPs || 390,
        height: Screen.mainScreen.heightDIPs || 844,
      };
    } catch {
      return { width: 390, height: 844 };
    }
  }
}

export class MobileSystemIntegrationAdapter implements ISystemIntegration {
  private readonly nativeThemeSubject = new Subject<boolean>();
  private readonly accentColorSubject = new Subject<string>();
  private readonly mediaCommandSubject = new Subject<MediaCommand>();
  private readonly mediaSeekSubject = new Subject<number>();
  private readonly filesOpenedSubject = new Subject<string[]>();
  private readonly keyboardShortcutSubject = new Subject<string>();
  private readonly trayShowSubject = new Subject<void>();
  private readonly trayExitSubject = new Subject<void>();
  private androidMediaListenerBound = false;
  private androidCommandListenerRef: unknown = null;

  readonly nativeThemeUpdated$: Observable<boolean> = this.nativeThemeSubject.asObservable();
  readonly accentColorChanged$: Observable<string> = this.accentColorSubject.asObservable();
  readonly mediaCommand$: Observable<MediaCommand> = this.mediaCommandSubject.asObservable();
  readonly mediaSeek$: Observable<number> = this.mediaSeekSubject.asObservable();
  readonly filesOpened$: Observable<string[]> = this.filesOpenedSubject.asObservable();
  readonly keyboardShortcut$: Observable<string> = this.keyboardShortcutSubject.asObservable();
  readonly trayShowRequested$: Observable<void> = this.trayShowSubject.asObservable();
  readonly trayExitRequested$: Observable<void> = this.trayExitSubject.asObservable();

  constructor() {
    try {
      Application.on(Application.systemAppearanceChangedEvent, (args: any) => {
        this.nativeThemeSubject.next(args?.newValue === 'dark');
      });
    } catch {
      // Ignore in non-native environment
    }
    this.ensureAndroidMediaListener();
  }

  private getAndroidMediaController(): any {
    if (!isAndroid) return null;
    try {
      const g = globalThis as unknown as {
        com?: { dyad?: { audio?: { DyadMediaController?: any } } };
      };
      return g?.com?.dyad?.audio?.DyadMediaController ?? null;
    } catch {
      return null;
    }
  }

  private getAndroidContext(): unknown {
    if (!isAndroid) return null;
    try {
      return Utils?.android?.getApplicationContext?.() ?? null;
    } catch {
      return null;
    }
  }

  private ensureAndroidMediaListener(): void {
    if (this.androidMediaListenerBound || !isAndroid) return;
    const ctrl = this.getAndroidMediaController();
    if (!ctrl || typeof ctrl.setCommandListener !== 'function') return;
    try {
      const ListenerCtor = ctrl.CommandListener;
      if (typeof ListenerCtor !== 'function') return;
      const listener = new ListenerCtor({
        onCommand: (cmd: string) => {
          const normalized = String(cmd || '') as MediaCommand;
          if (
            normalized === 'play' ||
            normalized === 'pause' ||
            normalized === 'togglePlayPause' ||
            normalized === 'next' ||
            normalized === 'previous' ||
            normalized === 'stop'
          ) {
            this.mediaCommandSubject.next(normalized);
          }
        },
        onSeekTo: (posMs: number) => {
          const seconds = Number(posMs) / 1000;
          if (Number.isFinite(seconds) && seconds >= 0) {
            this.mediaSeekSubject.next(seconds);
          }
        },
      });
      this.androidCommandListenerRef = listener;
      ctrl.setCommandListener(listener);
      this.androidMediaListenerBound = true;
    } catch {
      // Ignore if native class is unavailable in tests
    }
  }

  getApplicationDataDirectory(): string {
    try {
      return knownFolders.documents().path;
    } catch {
      return '/data/dyad';
    }
  }

  getMusicDirectory(): string {
    if (isAndroid) {
      const publicMusic = '/storage/emulated/0/Music';
      if (Folder.exists(publicMusic)) {
        return publicMusic;
      }
    }
    const docsMusic = `${this.getApplicationDataDirectory()}/Music`;
    try {
      Folder.fromPath(docsMusic);
    } catch {
      // Ignore
    }
    return docsMusic;
  }

  getBundledAssetsDirectory(): string {
    try {
      return `${knownFolders.currentApp().path}/assets`;
    } catch {
      return 'assets';
    }
  }

  getPlatformInfo(): SystemPlatformInfo {
    return {
      os: isIOS ? 'ios' : 'android',
      version: '',
      arch: 'arm64',
    };
  }

  async showSelectFolderDialogAsync(_title: string): Promise<string> {
    return this.getMusicDirectory();
  }

  async showSelectFileDialogAsync(_title: string, _extensions?: readonly string[]): Promise<string> {
    return '';
  }

  async showSaveFileDialogAsync(_title: string, defaultPath: string, _extensions?: readonly string[]): Promise<string> {
    return defaultPath;
  }

  async openExternalUrlAsync(url: string): Promise<void> {
    try {
      Utils.openUrl(url);
    } catch {
      // Ignore
    }
  }

  async openPathAsync(path: string): Promise<void> {
    try {
      Utils.openUrl(path);
    } catch {
      // Ignore
    }
  }

  showFileInDirectory(_filePath: string): void {
    // No-op on mobile
  }

  async moveFileToTrashAsync(filePath: string): Promise<void> {
    const fs = new MobileFileSystemAdapter();
    await fs.deleteFileIfExistsAsync(filePath);
  }

  shouldUseDarkColors(): boolean {
    try {
      return Application.systemAppearance() !== 'light';
    } catch {
      return true;
    }
  }

  getSystemAccentColor(): string {
    if (isAndroid) {
      try {
        const g = globalThis as unknown as {
          android?: {
            os?: { Build?: { VERSION?: { SDK_INT?: number } } };
            R?: { color?: { system_accent1_500?: number } };
          };
        };
        const sdkInt = Number(g.android?.os?.Build?.VERSION?.SDK_INT ?? 0);
        const resId = g.android?.R?.color?.system_accent1_500;
        const ctx = this.getAndroidContext() as { getColor?: (id: number) => number } | null;
        if (sdkInt >= 31 && typeof resId === 'number' && ctx && typeof ctx.getColor === 'function') {
          const argb = ctx.getColor(resId);
          const rgbHex = ((argb & 0x00ffffff) >>> 0).toString(16).padStart(6, '0');
          return `#${rgbHex}`;
        }
      } catch {
        // Fallback to Dyad accent below
      }
    }
    return '#6366f1';
  }

  setTrayVisible(_visible: boolean, _invertIcon: boolean): void {
    // No-op on mobile
  }
  updateTrayIcon(_invertIcon: boolean): void {
    // No-op on mobile
  }
  updateTrayContextMenu(_labels: { showLabel: string; exitLabel: string }): void {
    // No-op on mobile
  }
  updateTaskbarControls(_state: {
    isPlaying: boolean;
    playPauseLabel: string;
    nextLabel: string;
    previousLabel: string;
  }): void {
    // No-op on mobile
  }
  setMediaMetadata(metadata: MediaMetadataPayload): void {
    this.ensureAndroidMediaListener();
    const ctrl = this.getAndroidMediaController();
    const ctx = this.getAndroidContext();
    if (!ctrl || !ctx) return;
    try {
      const durationMs = Math.max(0, Math.round((metadata.durationSeconds ?? 0) * 1000));
      ctrl.updateMetadata(
        ctx,
        metadata.title ?? '',
        metadata.artist ?? '',
        metadata.album ?? '',
        metadata.artworkPath ?? '',
        durationMs
      );
    } catch {
      // Ignore notification errors on restricted environments
    }
  }
  clearMediaMetadata(): void {
    const ctrl = this.getAndroidMediaController();
    const ctx = this.getAndroidContext();
    if (!ctrl || !ctx) return;
    try {
      ctrl.clear(ctx);
    } catch {
      // Ignore
    }
  }
  setMediaPlaybackState(
    state: 'playing' | 'paused' | 'stopped',
    positionSeconds = 0,
    durationSeconds = 0,
    rate = 1
  ): void {
    this.ensureAndroidMediaListener();
    const ctrl = this.getAndroidMediaController();
    const ctx = this.getAndroidContext();
    if (!ctrl || !ctx) return;
    try {
      const posMs = Math.max(0, Math.round((Number.isFinite(positionSeconds) ? positionSeconds : 0) * 1000));
      const durMs = Math.max(0, Math.round((Number.isFinite(durationSeconds) ? durationSeconds : 0) * 1000));
      const safeRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
      ctrl.updatePlaybackState(ctx, state, posMs, durMs, safeRate);
    } catch {
      // Ignore
    }
  }
  setDiscordPresence(_presence: DiscordPresencePayload): void {
    // Desktop-only
  }
  clearDiscordPresence(): void {
    // Desktop-only
  }
  consumeInitialFiles(): string[] {
    return [];
  }
}

export class MobileLoggerAdapter implements ILogger {
  private readonly logPath: string;

  constructor(private readonly fs: MobileFileSystemAdapter) {
    this.logPath = this.fs.combinePath([this.fs.getDefaultAppDataPath(), 'logs', 'Dyad.log']);
  }

  info(message: string, callerClass?: string, callerMethod?: string): void {
    const tag = this.formatTag('INFO', callerClass, callerMethod);
    console.log(`${tag} ${message}`);
  }

  warn(message: string, callerClass?: string, callerMethod?: string): void {
    const tag = this.formatTag('WARN', callerClass, callerMethod);
    console.warn(`${tag} ${message}`);
  }

  error(error: unknown, message: string, callerClass?: string, callerMethod?: string): void {
    const tag = this.formatTag('ERROR', callerClass, callerMethod);
    const detail = error instanceof Error ? error.message : String(error ?? '');
    console.error(`${tag} ${message} ${detail}`);
  }

  getLogFilePath(): string {
    return this.logPath;
  }

  private formatTag(level: string, callerClass?: string, callerMethod?: string): string {
    const who = [callerClass, callerMethod].filter(Boolean).join('.');
    return who ? `[Dyad][${level}][${who}]` : `[Dyad][${level}]`;
  }
}
