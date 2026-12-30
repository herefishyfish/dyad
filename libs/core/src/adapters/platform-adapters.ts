import { InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';
import { AudioOutputDevice, WindowBounds } from '../models/domain.models';

/**
 * Pure TypeScript platform adapter contracts — ZERO Electron, Node, WinRT, or NativeScript imports.
 * Implemented by thin DI providers in apps/desktop (Rust dyad-core + C# Windows shell)
 * and apps/mobile (Android/iOS).
 */

export interface PlatformRuntimeInfo {
  platform: 'windows' | 'linux' | 'macos' | 'android' | 'ios' | 'web' | 'unknown';
  runtimeLabel: string;
  nativeBridgeReady: boolean;
}

export interface IPlatformInfoAdapter {
  getRuntimeInfo(): PlatformRuntimeInfo;
}

// 1. IAudioEngine
export interface AudioPlaybackStateEvent {
  positionSeconds: number;
  durationSeconds: number;
  isPlaying: boolean;
  isPaused: boolean;
}

export type AudioTransitionMode = 'none' | 'gapless' | 'crossfade';

export interface IAudioEngine {
  readonly playbackFinished$: Observable<void>;
  readonly playbackFailed$: Observable<{ filePath: string; error: string }>;
  readonly playingPreloadedTrack$: Observable<string>;
  readonly stateChanged$: Observable<AudioPlaybackStateEvent>;

  readonly positionSeconds: number;
  readonly durationSeconds: number;
  readonly isPaused: boolean;

  playAsync(filePath: string, replayGainMultiplier?: number): Promise<void>;
  startPausedAsync(filePath: string, startSeconds: number, replayGainMultiplier?: number): Promise<void>;
  pause(): void;
  resumeAsync(): Promise<void>;
  stop(): void;
  seekAsync(seconds: number): Promise<void>;

  setVolume(volume: number, replayGainMultiplier?: number): void;
  setPlaybackRate(rate: number): void;

  setTransitionMode(mode: AudioTransitionMode, crossfadeDurationSeconds: number): void;
  preloadNextAsync(filePath: string, replayGainMultiplier?: number): Promise<void>;
  clearPreloaded(): void;

  setEqualizerEnabled(enabled: boolean): void;
  setEqualizerGains(gainsDb: number[]): void;

  getOutputDevicesAsync(): Promise<AudioOutputDevice[]>;
  setOutputDeviceAsync(deviceId: string): Promise<void>;

  getFrequencyData(): Uint8Array;
}

// 2. IDatabase
export interface IDatabaseRunResult {
  changes: number;
  lastInsertRowid: number;
}

export interface IDatabaseStatement {
  run(...params: unknown[]): IDatabaseRunResult;
  get<T = Record<string, unknown>>(...params: unknown[]): T | undefined;
  all<T = Record<string, unknown>>(...params: unknown[]): T[];
}

export interface IDatabase {
  open(dbPath: string): void;
  close(): void;
  exec(sql: string): void;
  prepare(sql: string): IDatabaseStatement;
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): T[];
  run(sql: string, params?: unknown[]): IDatabaseRunResult;
  transaction<T>(fn: () => T): T;
}

// 3. IFileSystem
export interface FileStat {
  size: number;
  createdTicks: number; // .NET ticks as JS double (never BigInt)
  modifiedTicks: number; // .NET ticks as JS double (never BigInt)
  isFile: boolean;
  isDirectory: boolean;
}

export interface DirectoryWalkResult {
  filePaths: string[];
  errors: Error[];
}

export interface IFileSystem {
  readonly pathSeparator: string;
  combinePath(parts: string[]): string;
  getDirectoryPath(p: string): string;
  getFileName(p: string): string;
  getFileNameWithoutExtension(p: string): string;
  getFileExtension(p: string): string;
  isAbsolutePath(p: string): boolean;
  resolvePath(baseDir: string, relativePath: string): string;
  getRelativePath(fromPath: string, toPath: string): string;

  exists(p: string): boolean;
  existsAsync(p: string): Promise<boolean>;
  stat(p: string): FileStat;
  ensureDir(dirPath: string): void;
  ensureDirAsync(dirPath: string): Promise<void>;
  getFilesInDirectory(dirPath: string, continueOnError?: boolean, errors?: Error[]): string[];
  getFilesInDirectoryAsync(dirPath: string, continueOnError?: boolean, errors?: Error[]): Promise<string[]>;
  getDirectoriesInDirectoryAsync(dirPath: string, continueOnError?: boolean, errors?: Error[]): Promise<string[]>;
  walkDirectoryAsync(dirPath: string, extensions?: readonly string[]): Promise<DirectoryWalkResult>;

  readText(filePath: string): string;
  readLinesAsync(filePath: string): Promise<string[]>;
  readBytesAsync(filePath: string): Promise<Uint8Array>;
  writeText(filePath: string, text: string): void;
  writeBytesAsync(filePath: string, bytes: Uint8Array): Promise<void>;
  appendLineAsync(filePath: string, line: string): Promise<void>;
  copyFile(src: string, dest: string): void;
  rename(oldPath: string, newPath: string): void;
  deleteFileIfExistsAsync(filePath: string): Promise<void>;
  deleteDirectoryRecursively(dirPath: string): void;
}

// 4. IMetadataService
export interface TrackMetadata {
  path: string;
  bitRate: number;
  sampleRate: number;
  durationInMilliseconds: number;
  mimeType: string;
  title: string;
  album: string;
  albumArtists: string[];
  artists: string[];
  genres: string[];
  comment: string;
  grouping: string;
  year: number;
  trackNumber: number;
  trackCount: number;
  discNumber: number;
  discCount: number;
  lyrics: string;
  rating: number; // 0..10 half-star scale
  composers: string[];
  conductor: string;
  beatsPerMinute: number;
  replayGainTrackGain: number;
  replayGainTrackPeak: number;
  replayGainAlbumGain: number;
  replayGainAlbumPeak: number;
  picture?: Uint8Array;
}

export interface TrackMetadataPatch {
  title?: string | null;
  artists?: string[];
  album?: string | null;
  albumArtists?: string[];
  genres?: string[];
  year?: number | null;
  trackNumber?: number | null;
  trackCount?: number | null;
  discNumber?: number | null;
  discCount?: number | null;
  grouping?: string | null;
  comment?: string | null;
  composers?: string[];
  conductor?: string | null;
  beatsPerMinute?: number | null;
  rating?: number;
  lyrics?: string | null;
  picture?: Uint8Array | null;
}

export interface IMetadataService {
  readMetadataAsync(filePath: string, options?: { skipPicture?: boolean }): Promise<TrackMetadata>;
  writeMetadataAsync(filePath: string, patch: TrackMetadataPatch): Promise<void>;
}

// 5. IDesktopWindow
export interface DragRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface IDesktopWindow {
  readonly isDesktop: boolean;
  readonly usesNativeDragRegions?: boolean;
  readonly isMaximized$: Observable<boolean>;
  readonly isFullScreen$: Observable<boolean>;
  readonly boundsChanged$: Observable<WindowBounds>;
  readonly beforeClose$: Observable<void>;

  minimize(): void;
  toggleMaximize(): void;
  close(): void;
  confirmClose(): void;
  showAndFocus(): void;
  hide(): void;

  setPlayerMode(mode: 'full' | 'cover', bounds: WindowBounds, alwaysOnTop: boolean): void;
  setAlwaysOnTop(alwaysOnTop: boolean): void;
  setUseSystemTitleBar(useSystem: boolean): void;
  setDragRegions(rects: DragRect[], passthroughRects?: DragRect[], maximizeRects?: DragRect[]): void;
  beginDragMove(): void;
  getWindowSize(): { width: number; height: number };
  getClientSize?(): { width: number; height: number };
}

// 6. ISystemIntegration
export type MediaCommand = 'play' | 'pause' | 'togglePlayPause' | 'next' | 'previous' | 'stop';

export interface MediaMetadataPayload {
  title: string;
  artist: string;
  album: string;
  artworkPath?: string;
  durationSeconds?: number;
}

export interface DiscordPresencePayload {
  details: string;
  state: string;
  largeImageKey: string;
  largeImageText: string;
  smallImageKey?: string;
  smallImageText?: string;
  startTimestamp?: number;
  endTimestamp?: number;
}

export interface SystemPlatformInfo {
  os: 'windows' | 'macos' | 'linux' | 'android' | 'ios';
  version: string;
  arch: string;
}

export interface ISystemIntegration {
  readonly nativeThemeUpdated$: Observable<boolean>; // true = dark
  readonly accentColorChanged$: Observable<string>; // '#rrggbb'
  readonly mediaCommand$: Observable<MediaCommand>;
  readonly mediaSeek$?: Observable<number>;
  readonly filesOpened$: Observable<string[]>; // CLI args, second-instance, external Explorer drops
  readonly keyboardShortcut$: Observable<string>; // normalized e.g. 'Ctrl+KeyF', 'F5', 'Space', 'ArrowLeft', 'ArrowRight', 'Escape'
  readonly trayShowRequested$: Observable<void>;
  readonly trayExitRequested$: Observable<void>;

  getApplicationDataDirectory(): string;
  getMusicDirectory(): string;
  getBundledAssetsDirectory(): string;
  getPlatformInfo(): SystemPlatformInfo;

  showSelectFolderDialogAsync(title: string): Promise<string>;
  showSelectFileDialogAsync(title: string, extensions?: readonly string[]): Promise<string>;
  showSaveFileDialogAsync(title: string, defaultPath: string, extensions?: readonly string[]): Promise<string>;
  openExternalUrlAsync(url: string): Promise<void>;
  openPathAsync(path: string): Promise<void>;
  showFileInDirectory(filePath: string): void;
  moveFileToTrashAsync(filePath: string): Promise<void>;

  shouldUseDarkColors(): boolean;
  getSystemAccentColor(): string;

  setTrayVisible(visible: boolean, invertIcon: boolean): void;
  updateTrayIcon(invertIcon: boolean): void;
  updateTrayContextMenu(labels: { showLabel: string; exitLabel: string }): void;
  updateTaskbarControls(state: {
    isPlaying: boolean;
    playPauseLabel: string;
    nextLabel: string;
    previousLabel: string;
  }): void;

  setMediaMetadata(metadata: MediaMetadataPayload): void;
  clearMediaMetadata(): void;
  setMediaPlaybackState(
    state: 'playing' | 'paused' | 'stopped',
    positionSeconds?: number,
    durationSeconds?: number,
    rate?: number
  ): void;

  setDiscordPresence(presence: DiscordPresencePayload): void;
  clearDiscordPresence(): void;

  consumeInitialFiles(): string[];
}

// 7. IImageService
export interface IImageService {
  resizeToJpegFileAsync(inputBytes: Uint8Array, destPath: string, maxDimension: number, quality: number): Promise<void>;
  resizeFileToJpegFileAsync(srcPath: string, destPath: string, maxDimension: number, quality: number): Promise<void>;
  extractAccentColorAsync(imagePath: string): Promise<string>;
}

// 8. ISettingsStore
export interface ISettingsStore {
  initializeAsync(): Promise<void>;
  get<T = unknown>(key: string): T | undefined;
  set<T = unknown>(key: string, value: T): void;
  delete?(key: string): void;
  getAll(): Record<string, unknown>;
}

// 9. ILogger
export interface ILogger {
  info(message: string, callerClass?: string, callerMethod?: string): void;
  warn(message: string, callerClass?: string, callerMethod?: string): void;
  error(error: unknown, message: string, callerClass?: string, callerMethod?: string): void;
  getLogFilePath(): string;
}

// Angular DI InjectionTokens
export const DYAD_PLATFORM_INFO = new InjectionToken<IPlatformInfoAdapter>('DYAD_PLATFORM_INFO');
export const DYAD_AUDIO_ENGINE = new InjectionToken<IAudioEngine>('DYAD_AUDIO_ENGINE');
export const DYAD_DATABASE = new InjectionToken<IDatabase>('DYAD_DATABASE');
export const DYAD_FILE_SYSTEM = new InjectionToken<IFileSystem>('DYAD_FILE_SYSTEM');
export const DYAD_METADATA_SERVICE = new InjectionToken<IMetadataService>('DYAD_METADATA_SERVICE');
export const DYAD_DESKTOP_WINDOW = new InjectionToken<IDesktopWindow>('DYAD_DESKTOP_WINDOW');
export const DYAD_SYSTEM_INTEGRATION = new InjectionToken<ISystemIntegration>('DYAD_SYSTEM_INTEGRATION');
export const DYAD_IMAGE_SERVICE = new InjectionToken<IImageService>('DYAD_IMAGE_SERVICE');
export const DYAD_SETTINGS_STORE = new InjectionToken<ISettingsStore>('DYAD_SETTINGS_STORE');
export const DYAD_LOGGER = new InjectionToken<ILogger>('DYAD_LOGGER');
