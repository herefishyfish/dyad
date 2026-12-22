import { BehaviorSubject, Subject } from 'rxjs';
import {
  AudioOutputDevice,
  AudioPlaybackStateEvent,
  AudioTransitionMode,
  DirectoryWalkResult,
  DiscordPresencePayload,
  DragRect,
  FileStat,
  IAudioEngine,
  IDatabase,
  IDatabaseRunResult,
  IDatabaseStatement,
  IDesktopWindow,
  IFileSystem,
  IImageService,
  ILogger,
  IMetadataService,
  ISettingsStore,
  ISystemIntegration,
  MediaCommand,
  MediaMetadataPayload,
  SystemPlatformInfo,
  TrackMetadata,
  TrackMetadataPatch,
  WindowBounds,
} from '@dyad/core';

export const DYAD_DISCORD_CLIENT_ID = '805012077647331348';

/* Transition mode constants matching dyad_core.h */
export const DYAD_TRANSITION_NONE = 0;
export const DYAD_TRANSITION_GAPLESS = 1;
export const DYAD_TRANSITION_CROSSFADE = 2;

/* Picture write mode constants matching dyad_core.h */
export const DYAD_PIC_UNCHANGED = 0;
export const DYAD_PIC_SET = 1;
export const DYAD_PIC_REMOVE = 2;

export interface PosixRustCoreDiagnostics {
  getVersion(): string;
  getLastError(): string;
}

export interface PosixRustAudioBridge {
  play(filePath: string, replayGainMultiplier?: number): void;
  playAsync?(filePath: string, replayGainMultiplier?: number): Promise<void>;
  startPaused(filePath: string, startSeconds: number, replayGainMultiplier?: number): void;
  startPausedAsync?(filePath: string, startSeconds: number, replayGainMultiplier?: number): Promise<void>;
  pause(): void;
  resume(): void;
  resumeAsync?(): Promise<void>;
  stop(): void;
  seek(seconds: number): void;
  seekAsync?(seconds: number): Promise<void>;
  setVolume(volume: number, replayGainMultiplier?: number): void;
  setMute(muted: boolean): void;
  setPlaybackRate(rate: number): void;
  setTransitionMode(mode: number, crossfadeSeconds: number): void;
  preloadNext(filePath: string, replayGainMultiplier?: number): void;
  preloadNextAsync?(filePath: string, replayGainMultiplier?: number): Promise<void>;
  clearPreloaded(): void;
  setEqualizerEnabled(enabled: boolean): void;
  setEqualizerGains(gainsDb: number[]): void;
  getDevicesJson(): string;
  getDevicesJsonAsync?(): Promise<string>;
  setOutputDevice(deviceId: string): void;
  setOutputDeviceAsync?(deviceId: string): Promise<void>;
  getStatusJson(): string;
  getSpectrum(length?: number): Uint8Array | ArrayLike<number>;
  dispose?(): void;
}

export interface PosixRustDatabaseBridge {
  open(dbPath: string): void;
  close(): void;
  exec(sql: string): void;
  runJson(sql: string, paramsJson?: string | null): string;
  queryAllJson(sql: string, paramsJson?: string | null): string;
  queryGetJson(sql: string, paramsJson?: string | null): string;
  beginTx(): void;
  commitTx(): void;
  rollbackTx(): void;
  dispose?(): void;
}

export interface PosixRustMetadataBridge {
  readJson(filePath: string, skipPicture?: boolean): string;
  readJsonAsync?(filePath: string, skipPicture?: boolean): Promise<string>;
  readPicture(filePath: string): Uint8Array | ArrayLike<number> | null;
  readPictureAsync?(filePath: string): Promise<Uint8Array | ArrayLike<number> | null>;
  writeJson(
    filePath: string,
    patchJson: string,
    pictureMode?: number,
    pictureBytes?: Uint8Array | null
  ): void;
  writeJsonAsync?(
    filePath: string,
    patchJson: string,
    pictureMode?: number,
    pictureBytes?: Uint8Array | null
  ): Promise<void>;
}

export interface PosixRustImageBridge {
  resizeBytesToJpegFile(
    inputBytes: Uint8Array,
    destPath: string,
    maxDimension?: number,
    quality?: number
  ): void;
  resizeBytesToJpegFileAsync?(
    inputBytes: Uint8Array,
    destPath: string,
    maxDimension?: number,
    quality?: number
  ): Promise<void>;
  resizeFileToJpegFile(
    srcPath: string,
    destPath: string,
    maxDimension?: number,
    quality?: number
  ): void;
  resizeFileToJpegFileAsync?(
    srcPath: string,
    destPath: string,
    maxDimension?: number,
    quality?: number
  ): Promise<void>;
  extractAccentColor(imagePath: string): string;
  extractAccentColorAsync?(imagePath: string): Promise<string>;
  extractAccentColorBytes?(inputBytes: Uint8Array): string;
  extractAccentColorBytesAsync?(inputBytes: Uint8Array): Promise<string>;
}

export type PosixShellEventName =
  | 'boundsChanged'
  | 'beforeClose'
  | 'fullScreenChanged'
  | 'systemThemeChanged'
  | 'mediaCommand'
  | 'mediaSeekRequested'
  | 'filesOpened'
  | 'keyShortcut'
  | 'trayShowRequested'
  | 'trayExitRequested';

export type PosixShellEventHandler = (payload: unknown) => void;

export interface PosixNativeDesktopShell {
  readonly isAttached?: boolean;
  addListener(event: PosixShellEventName, handler: PosixShellEventHandler): void;
  removeListener(event: PosixShellEventName, handler: PosixShellEventHandler): void;

  attach?(rootView: unknown): boolean;
  getScaleFactor?(): number;
  setTitleBarMode(useSystemTitleBar: boolean): void;
  setDragRectanglesJson(dragRectsJson: string, passthroughRectsJson?: string | null): void;
  beginDragMove(): void;
  minimize(): void;
  isMaximized(): boolean;
  isFullScreen?(): boolean;
  toggleMaximize(): void;
  restore?(): void;
  hide(): void;
  showAndActivate(): void;
  close(): void;
  confirmClose(): void;
  setAlwaysOnTop(alwaysOnTop: boolean): void;
  setLockPosition?(lockPosition: boolean): void;
  setCloseToTray?(closeToTray: boolean): void;
  setMinimizeToTray?(minimizeToTray: boolean): void;
  setPlayerMode(
    mode: 'full' | 'cover',
    boundsJson?: string | null,
    alwaysOnTop?: boolean,
    lockPosition?: boolean
  ): void;
  getWindowBoundsJson(): string;
  setWindowBounds(x: number, y: number, width: number, height: number, maximized: boolean): void;

  setMediaMetadata(
    title: string,
    artist: string,
    album: string,
    artworkPath?: string | null
  ): void | Promise<void>;
  clearMediaMetadata?(): void;
  setMediaPlaybackState(
    state: 'playing' | 'paused' | 'stopped',
    positionSeconds?: number,
    durationSeconds?: number,
    playbackRate?: number
  ): void;
  setTrayMenuLabels(showLabel: string, exitLabel: string): void;
  setTrayVisible(visible: boolean, tooltip?: string, invertIcon?: boolean): void;
  updateTrayIcon(invertIcon: boolean): void;
  updateTaskbarControls?(
    isPlaying: boolean,
    previousLabel?: string,
    playPauseLabel?: string,
    nextLabel?: string
  ): void;
  shouldUseDarkColors(): boolean;
  getSystemAccentColor(): string;
  initializeSingleInstance?(): boolean;
  consumeInitialFilesJson(): string;
  dispose?(): void;
}

export interface PosixNativeFileSystem {
  getUserDataDir(): string;
  getCacheDir(): string;
  getLogsDir(): string;
  getMusicDir(): string;
  getAppBaseDir(): string;

  exists(path: string): boolean;
  existsAsync?(path: string): Promise<boolean>;
  statJson(path: string): string;
  ensureDir(dirPath: string): void;
  ensureDirAsync?(dirPath: string): Promise<void>;
  getFilesInDirectory(dirPath: string, continueOnError?: boolean): string[];
  getFilesInDirectoryJsonAsync?(dirPath: string, continueOnError?: boolean): Promise<string>;
  getDirectoriesInDirectoryJsonAsync?(dirPath: string, continueOnError?: boolean): Promise<string>;
  walkDirectoryJsonAsync?(dirPath: string, extensions?: string[] | null): Promise<string>;

  readText(filePath: string): string;
  readTextAsync?(filePath: string): Promise<string>;
  readLinesAsync?(filePath: string): Promise<string[]>;
  readBytes(filePath: string): Uint8Array | ArrayLike<number>;
  readBytesAsync?(filePath: string): Promise<Uint8Array | ArrayLike<number>>;
  writeText(filePath: string, text: string): void;
  writeTextAtomic(filePath: string, text: string): void;
  writeTextAtomicAsync?(filePath: string, text: string): Promise<void>;
  writeBytes(filePath: string, bytes: Uint8Array): void;
  writeBytesAsync?(filePath: string, bytes: Uint8Array): Promise<void>;
  appendLineAsync?(filePath: string, line: string): Promise<void>;
  copyFile(src: string, dest: string, overwrite?: boolean): void;
  moveFile(src: string, dest: string, overwrite?: boolean): void;
  deleteFileIfExists(filePath: string): void;
  deleteFileIfExistsAsync?(filePath: string): Promise<void>;
  deleteDirectoryRecursively(dirPath: string): void;

  moveFileToTrashAsync(filePath: string): Promise<void>;
  openExternalUrlAsync(url: string): Promise<void>;
  openPathAsync(path: string): Promise<void>;
  showFileInDirectory(filePath: string): void;
  showSelectFolderDialogAsync(title?: string): Promise<string>;
  showSelectFileDialogAsync(title?: string, extensions?: string[] | null): Promise<string>;
  showSaveFileDialogAsync(
    title?: string,
    defaultFileName?: string,
    extensions?: string[] | null
  ): Promise<string>;
}

export interface PosixNativeDiscordRpc {
  readonly isConnected: boolean;
  connectAsync(clientId: string): Promise<boolean>;
  setActivityAsync(
    details: string,
    state: string,
    largeImageKey?: string,
    largeImageText?: string,
    smallImageKey?: string,
    smallImageText?: string,
    startTimestampSec?: number,
    endTimestampSec?: number
  ): Promise<boolean>;
  clearActivityAsync(): Promise<boolean>;
  disconnect(): void;
  dispose?(): void;
}

export interface PosixNativeLogger {
  getLogFilePath(): string;
  log?(level: string, message: string, caller?: string): void;
  info(message: string, caller?: string): void;
  warn(message: string, caller?: string): void;
  error(message: string, caller?: string): void;
  flush?(): void;
}

export interface PosixNativePlatformInfo {
  getRuntimeSummary(): string;
  getOsVersion?(): string;
  getArch?(): string;
}

export interface PosixNativeHostBridge {
  core?: PosixRustCoreDiagnostics;
  audio?: PosixRustAudioBridge;
  database?: PosixRustDatabaseBridge;
  metadata?: PosixRustMetadataBridge;
  image?: PosixRustImageBridge;
  shell?: PosixNativeDesktopShell;
  fileSystem?: PosixNativeFileSystem;
  discordRpc?: PosixNativeDiscordRpc;
  logger?: PosixNativeLogger;
  platformInfo?: PosixNativePlatformInfo;
}

export function posixToUint8Array(value: Uint8Array | ArrayLike<number> | null | undefined): Uint8Array {
  if (!value) {
    return new Uint8Array(0);
  }
  if (value instanceof Uint8Array) {
    return value;
  }
  return Uint8Array.from(value);
}

export function transitionModeToCode(mode: AudioTransitionMode): number {
  switch (mode) {
    case 'gapless':
      return DYAD_TRANSITION_GAPLESS;
    case 'crossfade':
      return DYAD_TRANSITION_CROSSFADE;
    default:
      return DYAD_TRANSITION_NONE;
  }
}

export function normalizePosixPath(p: string): string {
  if (!p) {
    return '';
  }
  const normalized = p.replace(/\\/g, '/');
  const isAbs = normalized.startsWith('/');
  const parts = normalized.split('/');
  const stack: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') {
      continue;
    }
    if (part === '..') {
      if (stack.length > 0 && stack[stack.length - 1] !== '..') {
        stack.pop();
      } else if (!isAbs) {
        stack.push('..');
      }
    } else {
      stack.push(part);
    }
  }
  const joined = stack.join('/');
  if (isAbs) {
    return `/${joined}`;
  }
  return joined || '.';
}

export function combinePosixPaths(parts: string[]): string {
  const filtered = parts.filter((p) => typeof p === 'string' && p.length > 0);
  if (filtered.length === 0) {
    return '';
  }
  let acc = filtered[0];
  for (let i = 1; i < filtered.length; i++) {
    const next = filtered[i].replace(/\\/g, '/');
    if (next.startsWith('/')) {
      acc = next;
    } else {
      acc = `${acc.replace(/\/+$/, '')}/${next.replace(/^\/+/, '')}`;
    }
  }
  return normalizePosixPath(acc);
}

export function getPosixDirectoryPath(p: string): string {
  if (!p) {
    return '';
  }
  const clean = p.replace(/\\/g, '/').replace(/\/+$/, '');
  const idx = clean.lastIndexOf('/');
  if (idx < 0) {
    return '';
  }
  return idx === 0 ? '/' : clean.slice(0, idx);
}

export function getPosixFileName(p: string): string {
  if (!p) {
    return '';
  }
  const clean = p.replace(/\\/g, '/').replace(/\/+$/, '');
  const idx = clean.lastIndexOf('/');
  return idx >= 0 ? clean.slice(idx + 1) : clean;
}

export function getPosixFileExtension(p: string): string {
  const name = getPosixFileName(p);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot) : '';
}

export function getPosixFileNameWithoutExtension(p: string): string {
  const name = getPosixFileName(p);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

export function getPosixRelativePath(fromPath: string, toPath: string): string {
  const fromNorm = normalizePosixPath(fromPath).replace(/^\/+/, '');
  const toNorm = normalizePosixPath(toPath).replace(/^\/+/, '');
  const fromParts = fromNorm && fromNorm !== '.' ? fromNorm.split('/') : [];
  const toParts = toNorm && toNorm !== '.' ? toNorm.split('/') : [];

  let common = 0;
  while (common < fromParts.length && common < toParts.length && fromParts[common] === toParts[common]) {
    common++;
  }
  const up = new Array<string>(fromParts.length - common).fill('..');
  const down = toParts.slice(common);
  return [...up, ...down].join('/') || '.';
}

function serializeDbParams(params: unknown[]): string | null {
  if (!params || params.length === 0) {
    return null;
  }
  if (
    params.length === 1 &&
    params[0] !== null &&
    typeof params[0] === 'object' &&
    !Array.isArray(params[0]) &&
    !(params[0] instanceof Uint8Array)
  ) {
    return JSON.stringify(params[0]);
  }
  return JSON.stringify(params);
}

function normalizeMediaCommand(raw: unknown): MediaCommand | null {
  if (typeof raw !== 'string') {
    return null;
  }
  switch (raw.trim()) {
    case 'play':
      return 'play';
    case 'pause':
      return 'pause';
    case 'togglePlayPause':
      return 'togglePlayPause';
    case 'next':
      return 'next';
    case 'previous':
      return 'previous';
    case 'stop':
      return 'stop';
    default:
      return null;
  }
}

interface RustAudioStatusSnapshot {
  state: 'stopped' | 'playing' | 'paused';
  isPlaying: boolean;
  isPaused: boolean;
  positionSeconds: number;
  durationSeconds: number;
  volume: number;
  muted: boolean;
  playbackRate: number;
  currentFile: string;
  endedSeq: number;
  preloadedStartedSeq: number;
  preloadedStartedFile: string;
  errorSeq: number;
  lastError: string;
}

export abstract class PosixRustAudioEngineAdapterBase implements IAudioEngine {
  private readonly playbackFinishedSubject = new Subject<void>();
  private readonly playbackFailedSubject = new Subject<{ filePath: string; error: string }>();
  private readonly playingPreloadedTrackSubject = new Subject<string>();
  private readonly stateChangedSubject = new Subject<AudioPlaybackStateEvent>();

  readonly playbackFinished$ = this.playbackFinishedSubject.asObservable();
  readonly playbackFailed$ = this.playbackFailedSubject.asObservable();
  readonly playingPreloadedTrack$ = this.playingPreloadedTrackSubject.asObservable();
  readonly stateChanged$ = this.stateChangedSubject.asObservable();

  private _positionSeconds = 0;
  private _durationSeconds = 0;
  private _isPaused = true;
  private _isPlaying = false;

  private lastEndedSeq = 0;
  private lastPreloadedSeq = 0;
  private lastErrorSeq = 0;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private readonly pollIntervalMs: number;
  private readonly bridgeOverride?: PosixRustAudioBridge;

  constructor(options?: { bridge?: PosixRustAudioBridge; pollIntervalMs?: number }) {
    this.bridgeOverride = options?.bridge;
    this.pollIntervalMs = options?.pollIntervalMs ?? 100;
    this.syncInitialSequences();
  }

  protected abstract resolveHostBridge(): PosixNativeHostBridge | undefined;
  protected abstract get platformDisplayName(): string;

  get positionSeconds(): number {
    return this._positionSeconds;
  }

  get durationSeconds(): number {
    return this._durationSeconds;
  }

  get isPaused(): boolean {
    return this._isPaused;
  }

  private get bridge(): PosixRustAudioBridge {
    const b = this.bridgeOverride ?? this.resolveHostBridge()?.audio;
    if (!b) {
      throw new Error(`${this.platformDisplayName} audio bridge is not available in the current runtime.`);
    }
    return b;
  }

  private syncInitialSequences(): void {
    try {
      const snap = this.readSnapshot();
      if (snap) {
        this.lastEndedSeq = snap.endedSeq ?? 0;
        this.lastPreloadedSeq = snap.preloadedStartedSeq ?? 0;
        this.lastErrorSeq = snap.errorSeq ?? 0;
      }
    } catch {
      // Ignore during lazy initialization before native host loads
    }
  }

  async playAsync(filePath: string, replayGainMultiplier = 1): Promise<void> {
    if (this.bridge.playAsync) {
      await this.bridge.playAsync(filePath, replayGainMultiplier);
    } else {
      this.bridge.play(filePath, replayGainMultiplier);
    }
    this.startPolling();
    this.pollStatusNow();
  }

  async startPausedAsync(filePath: string, startSeconds: number, replayGainMultiplier = 1): Promise<void> {
    if (this.bridge.startPausedAsync) {
      await this.bridge.startPausedAsync(filePath, startSeconds, replayGainMultiplier);
    } else {
      this.bridge.startPaused(filePath, startSeconds, replayGainMultiplier);
    }
    this.pollStatusNow();
  }

  pause(): void {
    this.bridge.pause();
    this.stopPolling();
    this.pollStatusNow();
  }

  async resumeAsync(): Promise<void> {
    if (this.bridge.resumeAsync) {
      await this.bridge.resumeAsync();
    } else {
      this.bridge.resume();
    }
    this.startPolling();
    this.pollStatusNow();
  }

  stop(): void {
    this.bridge.stop();
    this.stopPolling();
    this._positionSeconds = 0;
    this._durationSeconds = 0;
    this._isPlaying = false;
    this._isPaused = true;
    this.stateChangedSubject.next({
      positionSeconds: 0,
      durationSeconds: 0,
      isPlaying: false,
      isPaused: true,
    });
  }

  async seekAsync(seconds: number): Promise<void> {
    const clamped = Math.max(0, seconds);
    if (this.bridge.seekAsync) {
      await this.bridge.seekAsync(clamped);
    } else {
      this.bridge.seek(clamped);
    }
    this.pollStatusNow();
  }

  setVolume(volume: number, replayGainMultiplier = -1): void {
    this.bridge.setVolume(volume, replayGainMultiplier);
  }

  setMute(muted: boolean): void {
    this.bridge.setMute(muted);
  }

  setPlaybackRate(rate: number): void {
    this.bridge.setPlaybackRate(rate);
  }

  setTransitionMode(mode: AudioTransitionMode, crossfadeDurationSeconds: number): void {
    this.bridge.setTransitionMode(transitionModeToCode(mode), crossfadeDurationSeconds);
  }

  async preloadNextAsync(filePath: string, replayGainMultiplier = 1): Promise<void> {
    if (this.bridge.preloadNextAsync) {
      await this.bridge.preloadNextAsync(filePath, replayGainMultiplier);
    } else {
      this.bridge.preloadNext(filePath, replayGainMultiplier);
    }
  }

  clearPreloaded(): void {
    this.bridge.clearPreloaded();
  }

  setEqualizerEnabled(enabled: boolean): void {
    this.bridge.setEqualizerEnabled(enabled);
  }

  setEqualizerGains(gainsDb: number[]): void {
    this.bridge.setEqualizerGains(gainsDb);
  }

  async getOutputDevicesAsync(): Promise<AudioOutputDevice[]> {
    const raw = this.bridge.getDevicesJsonAsync
      ? await this.bridge.getDevicesJsonAsync()
      : this.bridge.getDevicesJson();
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as AudioOutputDevice[]) : [];
    } catch {
      return [];
    }
  }

  async setOutputDeviceAsync(deviceId: string): Promise<void> {
    if (this.bridge.setOutputDeviceAsync) {
      await this.bridge.setOutputDeviceAsync(deviceId);
    } else {
      this.bridge.setOutputDevice(deviceId);
    }
  }

  getFrequencyData(): Uint8Array {
    try {
      return posixToUint8Array(this.bridge.getSpectrum(128));
    } catch {
      return new Uint8Array(128);
    }
  }

  pollStatusNow(): void {
    const snap = this.readSnapshot();
    if (!snap) {
      return;
    }

    const posChanged = Math.abs(snap.positionSeconds - this._positionSeconds) > 0.01;
    const durChanged = Math.abs(snap.durationSeconds - this._durationSeconds) > 0.01;
    const stateChanged = snap.isPlaying !== this._isPlaying || snap.isPaused !== this._isPaused;

    this._positionSeconds = Number.isFinite(snap.positionSeconds) ? snap.positionSeconds : 0;
    this._durationSeconds = Number.isFinite(snap.durationSeconds) ? snap.durationSeconds : 0;
    this._isPlaying = Boolean(snap.isPlaying);
    this._isPaused = Boolean(snap.isPaused);

    if (posChanged || durChanged || stateChanged) {
      this.stateChangedSubject.next({
        positionSeconds: this._positionSeconds,
        durationSeconds: this._durationSeconds,
        isPlaying: this._isPlaying,
        isPaused: this._isPaused,
      });
    }

    if (snap.preloadedStartedSeq > this.lastPreloadedSeq) {
      this.lastPreloadedSeq = snap.preloadedStartedSeq;
      if (snap.preloadedStartedFile) {
        this.playingPreloadedTrackSubject.next(snap.preloadedStartedFile);
      }
    }

    if (snap.errorSeq > this.lastErrorSeq) {
      this.lastErrorSeq = snap.errorSeq;
      const rawErr = snap.lastError || 'Unknown audio playback error';
      const sep = rawErr.indexOf('|');
      const filePath = sep > 0 ? rawErr.slice(0, sep) : snap.currentFile || '';
      const error = sep > 0 ? rawErr.slice(sep + 1) : rawErr;
      this.stopPolling();
      this.playbackFailedSubject.next({ filePath, error });
    }

    if (snap.endedSeq > this.lastEndedSeq) {
      this.lastEndedSeq = snap.endedSeq;
      this.stopPolling();
      this.playbackFinishedSubject.next();
    }
  }

  dispose(): void {
    this.stopPolling();
    this.playbackFinishedSubject.complete();
    this.playbackFailedSubject.complete();
    this.playingPreloadedTrackSubject.complete();
    this.stateChangedSubject.complete();
  }

  private readSnapshot(): RustAudioStatusSnapshot | null {
    try {
      const json = this.bridge.getStatusJson();
      return json ? (JSON.parse(json) as RustAudioStatusSnapshot) : null;
    } catch {
      return null;
    }
  }

  private startPolling(): void {
    if (this.pollTimer !== null) {
      return;
    }
    this.pollTimer = setInterval(() => {
      this.pollStatusNow();
    }, this.pollIntervalMs);
  }

  private stopPolling(): void {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }
}

export abstract class PosixRustDatabaseAdapterBase implements IDatabase {
  private readonly bridgeOverride?: PosixRustDatabaseBridge;

  constructor(bridge?: PosixRustDatabaseBridge) {
    this.bridgeOverride = bridge;
  }

  protected abstract resolveHostBridge(): PosixNativeHostBridge | undefined;
  protected abstract get platformDisplayName(): string;

  private get bridge(): PosixRustDatabaseBridge {
    const b = this.bridgeOverride ?? this.resolveHostBridge()?.database;
    if (!b) {
      throw new Error(`${this.platformDisplayName} database bridge is not available in the current runtime.`);
    }
    return b;
  }

  open(dbPath: string): void {
    this.bridge.open(dbPath);
  }

  close(): void {
    this.bridge.close();
  }

  exec(sql: string): void {
    this.bridge.exec(sql);
  }

  prepare(sql: string): IDatabaseStatement {
    return {
      run: (...params: unknown[]): IDatabaseRunResult => this.run(sql, params),
      get: <T = Record<string, unknown>>(...params: unknown[]): T | undefined => {
        const raw = this.bridge.queryGetJson(sql, serializeDbParams(params));
        if (!raw || raw === 'null') {
          return undefined;
        }
        const parsed = JSON.parse(raw);
        return parsed === null ? undefined : (parsed as T);
      },
      all: <T = Record<string, unknown>>(...params: unknown[]): T[] => this.query<T>(sql, params),
    };
  }

  query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): T[] {
    const raw = this.bridge.queryAllJson(sql, serializeDbParams(params));
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  }

  run(sql: string, params: unknown[] = []): IDatabaseRunResult {
    const raw = this.bridge.runJson(sql, serializeDbParams(params));
    const parsed = JSON.parse(raw) as Partial<IDatabaseRunResult>;
    return {
      changes: Number(parsed.changes ?? 0),
      lastInsertRowid: Number(parsed.lastInsertRowid ?? 0),
    };
  }

  transaction<T>(fn: () => T): T {
    this.bridge.beginTx();
    try {
      const result = fn();
      this.bridge.commitTx();
      return result;
    } catch (err) {
      try {
        this.bridge.rollbackTx();
      } catch {
        // Preserve original error
      }
      throw err;
    }
  }
}

export abstract class PosixRustMetadataAdapterBase implements IMetadataService {
  private readonly bridgeOverride?: PosixRustMetadataBridge;

  constructor(bridge?: PosixRustMetadataBridge) {
    this.bridgeOverride = bridge;
  }

  protected abstract resolveHostBridge(): PosixNativeHostBridge | undefined;
  protected abstract get platformDisplayName(): string;

  private get bridge(): PosixRustMetadataBridge {
    const b = this.bridgeOverride ?? this.resolveHostBridge()?.metadata;
    if (!b) {
      throw new Error(`${this.platformDisplayName} metadata bridge is not available in the current runtime.`);
    }
    return b;
  }

  async readMetadataAsync(filePath: string, options?: { skipPicture?: boolean }): Promise<TrackMetadata> {
    const rawJson = this.bridge.readJsonAsync
      ? await this.bridge.readJsonAsync(filePath, true)
      : this.bridge.readJson(filePath, true);
    const parsed = JSON.parse(rawJson) as TrackMetadata & { pictureBase64?: string };
    delete parsed.pictureBase64;

    if (!options?.skipPicture) {
      const picBytes = this.bridge.readPictureAsync
        ? await this.bridge.readPictureAsync(filePath)
        : this.bridge.readPicture(filePath);
      if (picBytes && picBytes.length > 0) {
        parsed.picture = posixToUint8Array(picBytes);
      }
    }

    return {
      path: parsed.path || filePath,
      bitRate: Number(parsed.bitRate ?? 0),
      sampleRate: Number(parsed.sampleRate ?? 0),
      durationInMilliseconds: Number(parsed.durationInMilliseconds ?? 0),
      mimeType: parsed.mimeType ?? 'application/octet-stream',
      title: parsed.title ?? '',
      album: parsed.album ?? '',
      albumArtists: Array.isArray(parsed.albumArtists) ? parsed.albumArtists : [],
      artists: Array.isArray(parsed.artists) ? parsed.artists : [],
      genres: Array.isArray(parsed.genres) ? parsed.genres : [],
      comment: parsed.comment ?? '',
      grouping: parsed.grouping ?? '',
      year: Number(parsed.year ?? 0),
      trackNumber: Number(parsed.trackNumber ?? 0),
      trackCount: Number(parsed.trackCount ?? 0),
      discNumber: Number(parsed.discNumber ?? 0),
      discCount: Number(parsed.discCount ?? 0),
      lyrics: parsed.lyrics ?? '',
      rating: Number(parsed.rating ?? 0),
      composers: Array.isArray(parsed.composers) ? parsed.composers : [],
      conductor: parsed.conductor ?? '',
      beatsPerMinute: Number(parsed.beatsPerMinute ?? 0),
      replayGainTrackGain: Number(parsed.replayGainTrackGain ?? 0),
      replayGainTrackPeak: Number(parsed.replayGainTrackPeak ?? 0),
      replayGainAlbumGain: Number(parsed.replayGainAlbumGain ?? 0),
      replayGainAlbumPeak: Number(parsed.replayGainAlbumPeak ?? 0),
      picture: parsed.picture,
    };
  }

  async writeMetadataAsync(filePath: string, patch: TrackMetadataPatch): Promise<void> {
    const { picture, ...jsonPatch } = patch;
    let pictureMode = DYAD_PIC_UNCHANGED;
    let pictureBytes: Uint8Array | null = null;

    if (picture === null) {
      pictureMode = DYAD_PIC_REMOVE;
    } else if (picture instanceof Uint8Array) {
      pictureMode = DYAD_PIC_SET;
      pictureBytes = picture;
    }

    const serialized = JSON.stringify(jsonPatch);
    if (this.bridge.writeJsonAsync) {
      await this.bridge.writeJsonAsync(filePath, serialized, pictureMode, pictureBytes);
    } else {
      this.bridge.writeJson(filePath, serialized, pictureMode, pictureBytes);
    }
  }
}

export abstract class PosixRustImageAdapterBase implements IImageService {
  private readonly bridgeOverride?: PosixRustImageBridge;

  constructor(bridge?: PosixRustImageBridge) {
    this.bridgeOverride = bridge;
  }

  protected abstract resolveHostBridge(): PosixNativeHostBridge | undefined;
  protected abstract get platformDisplayName(): string;

  private get bridge(): PosixRustImageBridge {
    const b = this.bridgeOverride ?? this.resolveHostBridge()?.image;
    if (!b) {
      throw new Error(`${this.platformDisplayName} image bridge is not available in the current runtime.`);
    }
    return b;
  }

  async resizeToJpegFileAsync(
    inputBytes: Uint8Array,
    destPath: string,
    maxDimension: number,
    quality: number
  ): Promise<void> {
    if (this.bridge.resizeBytesToJpegFileAsync) {
      await this.bridge.resizeBytesToJpegFileAsync(inputBytes, destPath, maxDimension, quality);
    } else {
      this.bridge.resizeBytesToJpegFile(inputBytes, destPath, maxDimension, quality);
    }
  }

  async resizeFileToJpegFileAsync(
    srcPath: string,
    destPath: string,
    maxDimension: number,
    quality: number
  ): Promise<void> {
    if (this.bridge.resizeFileToJpegFileAsync) {
      await this.bridge.resizeFileToJpegFileAsync(srcPath, destPath, maxDimension, quality);
    } else {
      this.bridge.resizeFileToJpegFile(srcPath, destPath, maxDimension, quality);
    }
  }

  async extractAccentColorAsync(imagePath: string): Promise<string> {
    const color = this.bridge.extractAccentColorAsync
      ? await this.bridge.extractAccentColorAsync(imagePath)
      : this.bridge.extractAccentColor(imagePath);
    return (color || '').toLowerCase();
  }
}

interface StatPayload {
  exists: boolean;
  size?: number;
  createdTicks?: number;
  modifiedTicks?: number;
  isFile?: boolean;
  isDirectory?: boolean;
}

export abstract class PosixFileSystemAdapterBase implements IFileSystem {
  readonly pathSeparator = '/';
  private readonly fsOverride?: PosixNativeFileSystem;

  constructor(fs?: PosixNativeFileSystem) {
    this.fsOverride = fs;
  }

  protected abstract resolveHostBridge(): PosixNativeHostBridge | undefined;
  protected abstract get platformDisplayName(): string;

  private get fs(): PosixNativeFileSystem {
    const native = this.fsOverride ?? this.resolveHostBridge()?.fileSystem;
    if (!native) {
      throw new Error(`${this.platformDisplayName} filesystem bridge is not available in the current runtime.`);
    }
    return native;
  }

  combinePath(parts: string[]): string {
    return combinePosixPaths(parts);
  }

  getDirectoryPath(p: string): string {
    return getPosixDirectoryPath(p);
  }

  getFileName(p: string): string {
    return getPosixFileName(p);
  }

  getFileNameWithoutExtension(p: string): string {
    return getPosixFileNameWithoutExtension(p);
  }

  getFileExtension(p: string): string {
    return getPosixFileExtension(p);
  }

  isAbsolutePath(p: string): boolean {
    return typeof p === 'string' && p.startsWith('/');
  }

  resolvePath(baseDir: string, relativePath: string): string {
    if (!relativePath) {
      return normalizePosixPath(baseDir);
    }
    if (this.isAbsolutePath(relativePath)) {
      return normalizePosixPath(relativePath);
    }
    return combinePosixPaths([baseDir, relativePath]);
  }

  getRelativePath(fromPath: string, toPath: string): string {
    return getPosixRelativePath(fromPath, toPath);
  }

  exists(p: string): boolean {
    return this.fs.exists(p);
  }

  async existsAsync(p: string): Promise<boolean> {
    return this.fs.existsAsync ? this.fs.existsAsync(p) : this.fs.exists(p);
  }

  stat(p: string): FileStat {
    const raw = this.fs.statJson(p);
    const parsed = JSON.parse(raw) as StatPayload;
    if (!parsed.exists) {
      return {
        size: 0,
        createdTicks: 0,
        modifiedTicks: 0,
        isFile: false,
        isDirectory: false,
      };
    }
    return {
      size: Number(parsed.size ?? 0),
      createdTicks: Number(parsed.createdTicks ?? 0),
      modifiedTicks: Number(parsed.modifiedTicks ?? 0),
      isFile: Boolean(parsed.isFile),
      isDirectory: Boolean(parsed.isDirectory),
    };
  }

  ensureDir(dirPath: string): void {
    this.fs.ensureDir(dirPath);
  }

  async ensureDirAsync(dirPath: string): Promise<void> {
    if (this.fs.ensureDirAsync) {
      await this.fs.ensureDirAsync(dirPath);
    } else {
      this.fs.ensureDir(dirPath);
    }
  }

  getFilesInDirectory(dirPath: string, continueOnError = true, errors?: Error[]): string[] {
    try {
      const files = this.fs.getFilesInDirectory(dirPath, continueOnError);
      return Array.isArray(files) ? Array.from(files) : [];
    } catch (e) {
      if (continueOnError) {
        errors?.push(e instanceof Error ? e : new Error(String(e)));
        return [];
      }
      throw e;
    }
  }

  async getFilesInDirectoryAsync(
    dirPath: string,
    continueOnError = true,
    errors?: Error[]
  ): Promise<string[]> {
    if (this.fs.getFilesInDirectoryJsonAsync) {
      const raw = await this.fs.getFilesInDirectoryJsonAsync(dirPath, continueOnError);
      const parsed = JSON.parse(raw) as { files?: string[]; errors?: string[] };
      if (errors && Array.isArray(parsed.errors)) {
        for (const msg of parsed.errors) {
          errors.push(new Error(msg));
        }
      }
      return Array.isArray(parsed.files) ? parsed.files : [];
    }
    return this.getFilesInDirectory(dirPath, continueOnError, errors);
  }

  async getDirectoriesInDirectoryAsync(
    dirPath: string,
    continueOnError = true,
    errors?: Error[]
  ): Promise<string[]> {
    if (!this.fs.getDirectoriesInDirectoryJsonAsync) {
      return [];
    }
    const raw = await this.fs.getDirectoriesInDirectoryJsonAsync(dirPath, continueOnError);
    const parsed = JSON.parse(raw) as { directories?: string[]; errors?: string[] };
    if (errors && Array.isArray(parsed.errors)) {
      for (const msg of parsed.errors) {
        errors.push(new Error(msg));
      }
    }
    return Array.isArray(parsed.directories) ? parsed.directories : [];
  }

  async walkDirectoryAsync(dirPath: string, extensions?: readonly string[]): Promise<DirectoryWalkResult> {
    try {
      if (!this.fs.walkDirectoryJsonAsync) {
        return { filePaths: [], errors: [] };
      }
      const extArray = extensions ? Array.from(extensions) : null;
      const raw = await this.fs.walkDirectoryJsonAsync(dirPath, extArray);
      const parsed = JSON.parse(raw);
      return {
        filePaths: Array.isArray(parsed) ? (parsed as string[]) : [],
        errors: [],
      };
    } catch (e) {
      return {
        filePaths: [],
        errors: [e instanceof Error ? e : new Error(String(e))],
      };
    }
  }

  readText(filePath: string): string {
    return this.fs.readText(filePath);
  }

  async readLinesAsync(filePath: string): Promise<string[]> {
    if (this.fs.readLinesAsync) {
      const lines = await this.fs.readLinesAsync(filePath);
      return Array.isArray(lines) ? Array.from(lines) : [];
    }
    const text = this.fs.readTextAsync ? await this.fs.readTextAsync(filePath) : this.fs.readText(filePath);
    return text.split(/\r?\n/);
  }

  async readBytesAsync(filePath: string): Promise<Uint8Array> {
    const raw = this.fs.readBytesAsync ? await this.fs.readBytesAsync(filePath) : this.fs.readBytes(filePath);
    return posixToUint8Array(raw);
  }

  writeText(filePath: string, text: string): void {
    this.fs.writeText(filePath, text);
  }

  async writeBytesAsync(filePath: string, bytes: Uint8Array): Promise<void> {
    if (this.fs.writeBytesAsync) {
      await this.fs.writeBytesAsync(filePath, bytes);
    } else {
      this.fs.writeBytes(filePath, bytes);
    }
  }

  async appendLineAsync(filePath: string, line: string): Promise<void> {
    if (this.fs.appendLineAsync) {
      await this.fs.appendLineAsync(filePath, line);
    } else {
      const existing = this.fs.exists(filePath) ? this.fs.readText(filePath) : '';
      this.fs.writeText(filePath, `${existing}${line}\n`);
    }
  }

  copyFile(src: string, dest: string): void {
    this.fs.copyFile(src, dest, true);
  }

  rename(oldPath: string, newPath: string): void {
    this.fs.moveFile(oldPath, newPath, true);
  }

  async deleteFileIfExistsAsync(filePath: string): Promise<void> {
    if (this.fs.deleteFileIfExistsAsync) {
      await this.fs.deleteFileIfExistsAsync(filePath);
    } else {
      this.fs.deleteFileIfExists(filePath);
    }
  }

  deleteDirectoryRecursively(dirPath: string): void {
    this.fs.deleteDirectoryRecursively(dirPath);
  }
}

export abstract class PosixDesktopWindowAdapterBase implements IDesktopWindow {
  readonly isDesktop = true;

  protected readonly isMaximizedSubject = new BehaviorSubject<boolean>(false);
  protected readonly isFullScreenSubject = new BehaviorSubject<boolean>(false);
  protected readonly boundsChangedSubject = new Subject<WindowBounds>();
  protected readonly beforeCloseSubject = new Subject<void>();

  readonly isMaximized$ = this.isMaximizedSubject.asObservable();
  readonly isFullScreen$ = this.isFullScreenSubject.asObservable();
  readonly boundsChanged$ = this.boundsChangedSubject.asObservable();
  readonly beforeClose$ = this.beforeCloseSubject.asObservable();

  private readonly shellOverride?: PosixNativeDesktopShell;
  private eventsWired = false;
  protected lastBounds: WindowBounds = {
    x: 50,
    y: 50,
    width: 1000,
    height: 650,
    isMaximized: false,
  };

  private readonly onBoundsChanged = (payload: unknown): void => {
    try {
      const parsed =
        typeof payload === 'string'
          ? (JSON.parse(payload) as Partial<WindowBounds>)
          : (payload as Partial<WindowBounds>);
      const bounds: WindowBounds = {
        x: Number(parsed?.x ?? this.lastBounds.x),
        y: Number(parsed?.y ?? this.lastBounds.y),
        width: Number(parsed?.width ?? this.lastBounds.width),
        height: Number(parsed?.height ?? this.lastBounds.height),
        isMaximized: Boolean(parsed?.isMaximized),
      };
      this.lastBounds = bounds;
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

  private readonly onFullScreenChanged = (payload: unknown): void => {
    const isFs = typeof payload === 'string' ? payload === 'true' : Boolean(payload);
    if (this.isFullScreenSubject.value !== isFs) {
      this.isFullScreenSubject.next(isFs);
    }
  };

  constructor(shell?: PosixNativeDesktopShell) {
    this.shellOverride = shell;
    this.wireEventsIfAvailable();
  }

  protected abstract resolveHostBridge(): PosixNativeHostBridge | undefined;
  protected abstract get platformDisplayName(): string;

  protected get shell(): PosixNativeDesktopShell {
    const s = this.shellOverride ?? this.resolveHostBridge()?.shell;
    if (!s) {
      throw new Error(`${this.platformDisplayName} desktop shell is not available in the current runtime.`);
    }
    this.ensureEventsWired(s);
    return s;
  }

  private wireEventsIfAvailable(): void {
    const s = this.shellOverride ?? this.resolveHostBridge()?.shell;
    if (s) {
      this.ensureEventsWired(s);
    }
  }

  private ensureEventsWired(shell: PosixNativeDesktopShell): void {
    if (this.eventsWired) {
      return;
    }
    this.eventsWired = true;
    shell.addListener('boundsChanged', this.onBoundsChanged);
    shell.addListener('beforeClose', this.onBeforeClose);
    shell.addListener('fullScreenChanged', this.onFullScreenChanged);
    try {
      this.isMaximizedSubject.next(Boolean(shell.isMaximized()));
      if (shell.isFullScreen) {
        this.isFullScreenSubject.next(Boolean(shell.isFullScreen()));
      }
    } catch {
      // Ignore before window attachment
    }
  }

  attach(rootView: unknown): boolean {
    if (!this.shell.attach) {
      return true;
    }
    const ok = this.shell.attach(rootView);
    if (ok) {
      try {
        const parsed = JSON.parse(this.shell.getWindowBoundsJson()) as Partial<WindowBounds>;
        this.lastBounds = {
          x: Number(parsed.x ?? 50),
          y: Number(parsed.y ?? 50),
          width: Number(parsed.width ?? 1000),
          height: Number(parsed.height ?? 650),
          isMaximized: Boolean(parsed.isMaximized),
        };
        this.isMaximizedSubject.next(this.lastBounds.isMaximized);
      } catch {
        // Ignore initial bounds read failure
      }
    }
    return ok;
  }

  minimize(): void {
    this.shell.minimize();
  }

  toggleMaximize(): void {
    this.shell.toggleMaximize();
    try {
      this.isMaximizedSubject.next(Boolean(this.shell.isMaximized()));
    } catch {
      // Ignore
    }
  }

  close(): void {
    this.shell.close();
  }

  confirmClose(): void {
    this.shell.confirmClose();
  }

  showAndFocus(): void {
    this.shell.showAndActivate();
  }

  hide(): void {
    this.shell.hide();
  }

  setPlayerMode(mode: 'full' | 'cover', bounds: WindowBounds, alwaysOnTop: boolean, lockPosition = false): void {
    const normalized: WindowBounds =
      mode === 'cover'
        ? {
            x: bounds.x,
            y: bounds.y,
            width: bounds.width > 0 ? bounds.width : 350,
            height: bounds.height > 0 ? bounds.height : 430,
            isMaximized: false,
          }
        : {
            x: bounds.x,
            y: bounds.y,
            width: bounds.width > 0 ? bounds.width : 1000,
            height: bounds.height > 0 ? bounds.height : 650,
            isMaximized: Boolean(bounds.isMaximized),
          };
    this.shell.setPlayerMode(mode, JSON.stringify(normalized), alwaysOnTop, lockPosition);
    this.lastBounds = { ...normalized };
    this.isMaximizedSubject.next(mode === 'full' && Boolean(normalized.isMaximized));
  }

  setAlwaysOnTop(alwaysOnTop: boolean): void {
    this.shell.setAlwaysOnTop(alwaysOnTop);
  }

  setLockPosition(lockPosition: boolean): void {
    this.shell.setLockPosition?.(lockPosition);
  }

  setCloseToTray(closeToTray: boolean): void {
    this.shell.setCloseToTray?.(closeToTray);
  }

  setMinimizeToTray(minimizeToTray: boolean): void {
    this.shell.setMinimizeToTray?.(minimizeToTray);
  }

  setUseSystemTitleBar(useSystem: boolean): void {
    this.shell.setTitleBarMode(useSystem);
  }

  setDragRegions(rects: DragRect[], passthroughRects?: DragRect[]): void {
    this.shell.setDragRectanglesJson(
      JSON.stringify(rects),
      passthroughRects ? JSON.stringify(passthroughRects) : null
    );
  }

  beginDragMove(): void {
    this.shell.beginDragMove();
  }

  getWindowSize(): { width: number; height: number } {
    try {
      const parsed = JSON.parse(this.shell.getWindowBoundsJson()) as Partial<WindowBounds>;
      return {
        width: Number(parsed.width ?? this.lastBounds.width),
        height: Number(parsed.height ?? this.lastBounds.height),
      };
    } catch {
      return { width: this.lastBounds.width, height: this.lastBounds.height };
    }
  }

  dispose(): void {
    const s = this.shellOverride ?? this.resolveHostBridge()?.shell;
    if (s && this.eventsWired) {
      try {
        s.removeListener('boundsChanged', this.onBoundsChanged);
        s.removeListener('beforeClose', this.onBeforeClose);
        s.removeListener('fullScreenChanged', this.onFullScreenChanged);
      } catch {
        // Ignore teardown errors
      }
      this.eventsWired = false;
    }
  }
}

export abstract class PosixSystemIntegrationAdapterBase implements ISystemIntegration {
  private readonly nativeThemeUpdatedSubject = new Subject<boolean>();
  private readonly accentColorChangedSubject = new Subject<string>();
  private readonly mediaCommandSubject = new Subject<MediaCommand>();
  private readonly filesOpenedSubject = new Subject<string[]>();
  private readonly keyboardShortcutSubject = new Subject<string>();
  private readonly trayShowRequestedSubject = new Subject<void>();
  private readonly trayExitRequestedSubject = new Subject<void>();

  readonly nativeThemeUpdated$ = this.nativeThemeUpdatedSubject.asObservable();
  readonly accentColorChanged$ = this.accentColorChangedSubject.asObservable();
  readonly mediaCommand$ = this.mediaCommandSubject.asObservable();
  readonly filesOpened$ = this.filesOpenedSubject.asObservable();
  readonly keyboardShortcut$ = this.keyboardShortcutSubject.asObservable();
  readonly trayShowRequested$ = this.trayShowRequestedSubject.asObservable();
  readonly trayExitRequested$ = this.trayExitRequestedSubject.asObservable();

  private readonly shellOverride?: PosixNativeDesktopShell;
  private readonly fsOverride?: PosixNativeFileSystem;
  private readonly discordOverride?: PosixNativeDiscordRpc;
  private eventsWired = false;
  private discordConnectAttempted = false;

  private readonly onSystemThemeChanged = (payload: unknown): void => {
    try {
      const parsed =
        typeof payload === 'string'
          ? (JSON.parse(payload) as { isDark?: boolean; accentHex?: string })
          : (payload as { isDark?: boolean; accentHex?: string });
      if (typeof parsed?.isDark === 'boolean') {
        this.nativeThemeUpdatedSubject.next(parsed.isDark);
      }
      if (typeof parsed?.accentHex === 'string' && parsed.accentHex.length > 0) {
        this.accentColorChangedSubject.next(parsed.accentHex.toLowerCase());
      }
    } catch {
      // Ignore malformed payload
    }
  };

  private readonly onMediaCommand = (raw: unknown): void => {
    const cmd = normalizeMediaCommand(raw);
    if (cmd) {
      this.mediaCommandSubject.next(cmd);
    }
  };

  private readonly onFilesOpened = (payload: unknown): void => {
    try {
      const parsed = typeof payload === 'string' ? JSON.parse(payload) : payload;
      if (Array.isArray(parsed) && parsed.length > 0) {
        this.filesOpenedSubject.next(parsed.map(String));
      }
    } catch {
      // Ignore malformed paths payload
    }
  };

  private readonly onKeyShortcut = (shortcut: unknown): void => {
    if (typeof shortcut === 'string' && shortcut.length > 0) {
      this.keyboardShortcutSubject.next(shortcut);
    }
  };

  private readonly onTrayShow = (): void => {
    this.trayShowRequestedSubject.next();
  };

  private readonly onTrayExit = (): void => {
    this.trayExitRequestedSubject.next();
  };

  constructor(options?: {
    shell?: PosixNativeDesktopShell;
    fs?: PosixNativeFileSystem;
    discord?: PosixNativeDiscordRpc;
  }) {
    this.shellOverride = options?.shell;
    this.fsOverride = options?.fs;
    this.discordOverride = options?.discord;
    this.wireEventsIfAvailable();
  }

  protected abstract resolveHostBridge(): PosixNativeHostBridge | undefined;
  protected abstract get platformDisplayName(): string;
  protected abstract get platformOs(): 'linux' | 'macos';
  protected abstract get defaultOsVersion(): string;

  protected get shell(): PosixNativeDesktopShell {
    const s = this.shellOverride ?? this.resolveHostBridge()?.shell;
    if (!s) {
      throw new Error(`${this.platformDisplayName} desktop shell is not available in the current runtime.`);
    }
    this.ensureEventsWired(s);
    return s;
  }

  protected get fs(): PosixNativeFileSystem {
    const f = this.fsOverride ?? this.resolveHostBridge()?.fileSystem;
    if (!f) {
      throw new Error(`${this.platformDisplayName} filesystem bridge is not available in the current runtime.`);
    }
    return f;
  }

  protected get discord(): PosixNativeDiscordRpc | undefined {
    return this.discordOverride ?? this.resolveHostBridge()?.discordRpc;
  }

  private wireEventsIfAvailable(): void {
    const s = this.shellOverride ?? this.resolveHostBridge()?.shell;
    if (s) {
      this.ensureEventsWired(s);
    }
  }

  private ensureEventsWired(shell: PosixNativeDesktopShell): void {
    if (this.eventsWired) {
      return;
    }
    this.eventsWired = true;
    shell.addListener('systemThemeChanged', this.onSystemThemeChanged);
    shell.addListener('mediaCommand', this.onMediaCommand);
    shell.addListener('filesOpened', this.onFilesOpened);
    shell.addListener('keyShortcut', this.onKeyShortcut);
    shell.addListener('trayShowRequested', this.onTrayShow);
    shell.addListener('trayExitRequested', this.onTrayExit);
    try {
      shell.initializeSingleInstance?.();
    } catch {
      // Non-fatal in test or restricted environments
    }
  }

  getApplicationDataDirectory(): string {
    return this.fs.getUserDataDir();
  }

  getMusicDirectory(): string {
    return this.fs.getMusicDir();
  }

  getBundledAssetsDirectory(): string {
    return combinePosixPaths([this.fs.getAppBaseDir(), 'app', 'assets']);
  }

  getPlatformInfo(): SystemPlatformInfo {
    const info = this.resolveHostBridge()?.platformInfo;
    return {
      os: this.platformOs,
      version: info?.getOsVersion?.() ?? info?.getRuntimeSummary?.() ?? this.defaultOsVersion,
      arch: info?.getArch?.() ?? (typeof process !== 'undefined' ? process.arch : 'x64'),
    };
  }

  async showSelectFolderDialogAsync(title: string): Promise<string> {
    return (await this.fs.showSelectFolderDialogAsync(title)) || '';
  }

  async showSelectFileDialogAsync(title: string, extensions?: readonly string[]): Promise<string> {
    const extList = extensions ? Array.from(extensions) : null;
    return (await this.fs.showSelectFileDialogAsync(title, extList)) || '';
  }

  async showSaveFileDialogAsync(
    title: string,
    defaultPath: string,
    extensions?: readonly string[]
  ): Promise<string> {
    const fileName = defaultPath ? getPosixFileName(defaultPath) : '';
    const extList = extensions ? Array.from(extensions) : null;
    return (await this.fs.showSaveFileDialogAsync(title, fileName, extList)) || '';
  }

  async openExternalUrlAsync(url: string): Promise<void> {
    await this.fs.openExternalUrlAsync(url);
  }

  async openPathAsync(path: string): Promise<void> {
    await this.fs.openPathAsync(path);
  }

  showFileInDirectory(filePath: string): void {
    this.fs.showFileInDirectory(filePath);
  }

  async moveFileToTrashAsync(filePath: string): Promise<void> {
    await this.fs.moveFileToTrashAsync(filePath);
  }

  shouldUseDarkColors(): boolean {
    return Boolean(this.shell.shouldUseDarkColors());
  }

  getSystemAccentColor(): string {
    return (this.shell.getSystemAccentColor() || '').toLowerCase();
  }

  setTrayVisible(visible: boolean, invertIcon: boolean): void {
    this.shell.setTrayVisible(visible, 'Dyad', invertIcon);
  }

  updateTrayIcon(invertIcon: boolean): void {
    this.shell.updateTrayIcon(invertIcon);
  }

  updateTrayContextMenu(labels: { showLabel: string; exitLabel: string }): void {
    this.shell.setTrayMenuLabels(labels.showLabel, labels.exitLabel);
  }

  updateTaskbarControls(state: {
    isPlaying: boolean;
    playPauseLabel: string;
    nextLabel: string;
    previousLabel: string;
  }): void {
    this.shell.updateTaskbarControls?.(
      state.isPlaying,
      state.previousLabel,
      state.playPauseLabel,
      state.nextLabel
    );
  }

  setMediaMetadata(metadata: MediaMetadataPayload): void {
    const result = this.shell.setMediaMetadata(
      metadata.title ?? '',
      metadata.artist ?? '',
      metadata.album ?? '',
      metadata.artworkPath ?? null
    );
    if (result && typeof (result as Promise<void>).catch === 'function') {
      void (result as Promise<void>).catch(() => {
        // Non-fatal MPRIS2 / NowPlaying update failure
      });
    }
  }

  clearMediaMetadata(): void {
    this.shell.setMediaPlaybackState('stopped', 0, 0, 1);
    if (this.shell.clearMediaMetadata) {
      this.shell.clearMediaMetadata();
    } else {
      const res = this.shell.setMediaMetadata('', '', '', null);
      if (res && typeof (res as Promise<void>).catch === 'function') {
        void (res as Promise<void>).catch(() => {});
      }
    }
  }

  setMediaPlaybackState(
    state: 'playing' | 'paused' | 'stopped',
    positionSeconds = 0,
    durationSeconds = 0,
    rate = 1
  ): void {
    this.shell.setMediaPlaybackState(state, positionSeconds, durationSeconds, rate);
  }

  setDiscordPresence(presence: DiscordPresencePayload): void {
    const rpc = this.discord;
    if (!rpc) {
      return;
    }
    const send = async () => {
      if (!rpc.isConnected && !this.discordConnectAttempted) {
        this.discordConnectAttempted = true;
        await rpc.connectAsync(DYAD_DISCORD_CLIENT_ID);
      }
      await rpc.setActivityAsync(
        presence.details ?? '',
        presence.state ?? '',
        presence.largeImageKey ?? '',
        presence.largeImageText ?? '',
        presence.smallImageKey ?? '',
        presence.smallImageText ?? '',
        presence.startTimestamp ?? 0,
        presence.endTimestamp ?? 0
      );
    };
    void send().catch(() => {
      // Non-fatal Discord IPC failure when Discord is not running
    });
  }

  clearDiscordPresence(): void {
    const rpc = this.discord;
    if (!rpc) {
      return;
    }
    void rpc.clearActivityAsync().catch(() => {});
  }

  consumeInitialFiles(): string[] {
    try {
      const raw = this.shell.consumeInitialFilesJson();
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }

  dispose(): void {
    const s = this.shellOverride ?? this.resolveHostBridge()?.shell;
    if (s && this.eventsWired) {
      try {
        s.removeListener('systemThemeChanged', this.onSystemThemeChanged);
        s.removeListener('mediaCommand', this.onMediaCommand);
        s.removeListener('filesOpened', this.onFilesOpened);
        s.removeListener('keyShortcut', this.onKeyShortcut);
        s.removeListener('trayShowRequested', this.onTrayShow);
        s.removeListener('trayExitRequested', this.onTrayExit);
      } catch {
        // Ignore teardown errors
      }
      this.eventsWired = false;
    }
  }
}

export abstract class PosixSettingsStoreAdapterBase implements ISettingsStore {
  private cache: Record<string, unknown> = {};
  private configFilePath = '';
  private initialized = false;
  private readonly fsOverride?: PosixNativeFileSystem;

  constructor(fs?: PosixNativeFileSystem) {
    this.fsOverride = fs;
  }

  protected abstract resolveHostBridge(): PosixNativeHostBridge | undefined;
  protected abstract get platformDisplayName(): string;

  private get fs(): PosixNativeFileSystem {
    const native = this.fsOverride ?? this.resolveHostBridge()?.fileSystem;
    if (!native) {
      throw new Error(`${this.platformDisplayName} filesystem bridge is not available in the current runtime.`);
    }
    return native;
  }

  private resolveConfigPath(): string {
    if (!this.configFilePath) {
      const userData = this.fs.getUserDataDir();
      this.fs.ensureDir(userData);
      this.configFilePath = combinePosixPaths([userData, 'config.json']);
    }
    return this.configFilePath;
  }

  async initializeAsync(): Promise<void> {
    const path = this.resolveConfigPath();
    try {
      const exists = this.fs.existsAsync ? await this.fs.existsAsync(path) : this.fs.exists(path);
      if (exists) {
        const raw = this.fs.readTextAsync ? await this.fs.readTextAsync(path) : this.fs.readText(path);
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          this.cache = parsed as Record<string, unknown>;
        }
      }
    } catch {
      this.cache = {};
    }
    this.initialized = true;
  }

  get<T = unknown>(key: string): T | undefined {
    if (!this.initialized) {
      this.loadSyncIfNeeded();
    }
    return this.cache[key] as T | undefined;
  }

  set<T = unknown>(key: string, value: T): void {
    if (!this.initialized) {
      this.loadSyncIfNeeded();
    }
    this.cache[key] = value;
    this.persist();
  }

  delete(key: string): void {
    if (!this.initialized) {
      this.loadSyncIfNeeded();
    }
    if (key in this.cache) {
      delete this.cache[key];
      this.persist();
    }
  }

  getAll(): Record<string, unknown> {
    if (!this.initialized) {
      this.loadSyncIfNeeded();
    }
    return { ...this.cache };
  }

  private loadSyncIfNeeded(): void {
    this.initialized = true;
    try {
      const path = this.resolveConfigPath();
      if (this.fs.exists(path)) {
        const parsed = JSON.parse(this.fs.readText(path));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          this.cache = parsed as Record<string, unknown>;
        }
      }
    } catch {
      // Keep clean empty cache
    }
  }

  private persist(): void {
    try {
      const path = this.resolveConfigPath();
      this.fs.writeTextAtomic(path, JSON.stringify(this.cache, null, 2));
    } catch {
      // Non-fatal write error; in-memory state remains valid
    }
  }
}

function formatCaller(callerClass?: string, callerMethod?: string): string {
  if (callerClass && callerMethod) {
    return `${callerClass}.${callerMethod}`;
  }
  return callerClass || callerMethod || '';
}

function formatErrorDetail(error: unknown): string {
  if (error instanceof Error) {
    return error.stack || error.message;
  }
  if (error === undefined || error === null) {
    return '';
  }
  return String(error);
}

export abstract class PosixLoggerAdapterBase implements ILogger {
  private readonly loggerOverride?: PosixNativeLogger;

  constructor(logger?: PosixNativeLogger) {
    this.loggerOverride = logger;
  }

  protected abstract resolveHostBridge(): PosixNativeHostBridge | undefined;

  private get native(): PosixNativeLogger | undefined {
    return this.loggerOverride ?? this.resolveHostBridge()?.logger;
  }

  info(message: string, callerClass?: string, callerMethod?: string): void {
    const caller = formatCaller(callerClass, callerMethod);
    const native = this.native;
    if (native) {
      native.info(message, caller);
    } else {
      console.log(caller ? `[INFO] [${caller}] ${message}` : `[INFO] ${message}`);
    }
  }

  warn(message: string, callerClass?: string, callerMethod?: string): void {
    const caller = formatCaller(callerClass, callerMethod);
    const native = this.native;
    if (native) {
      native.warn(message, caller);
    } else {
      console.warn(caller ? `[WARN] [${caller}] ${message}` : `[WARN] ${message}`);
    }
  }

  error(error: unknown, message: string, callerClass?: string, callerMethod?: string): void {
    const caller = formatCaller(callerClass, callerMethod);
    const detail = formatErrorDetail(error);
    const combined = detail ? `${message} | ${detail}` : message;
    const native = this.native;
    if (native) {
      native.error(combined, caller);
    } else {
      console.error(caller ? `[ERROR] [${caller}] ${combined}` : `[ERROR] ${combined}`);
    }
  }

  getLogFilePath(): string {
    return this.native?.getLogFilePath() ?? '';
  }
}
