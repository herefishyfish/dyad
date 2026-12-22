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

  constructor() {
    try {
      Application.on(Application.systemAppearanceChangedEvent, (args: any) => {
        this.nativeThemeSubject.next(args?.newValue === 'dark');
      });
    } catch {
      // Ignore in non-native environment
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
  setMediaMetadata(_metadata: MediaMetadataPayload): void {
    // Future: Android MediaSessionCompat / iOS MPNowPlayingInfoCenter
  }
  clearMediaMetadata(): void {
    // No-op
  }
  setMediaPlaybackState(
    _state: 'playing' | 'paused' | 'stopped',
    _positionSeconds?: number,
    _durationSeconds?: number,
    _rate?: number
  ): void {
    // No-op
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
