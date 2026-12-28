export interface NativeAudioBridge {
  Play(filePath: string, replayGainMultiplier?: number): void;
  PlayAsync(filePath: string, replayGainMultiplier?: number): Promise<void>;
  StartPaused(filePath: string, startSeconds: number, replayGainMultiplier?: number): void;
  StartPausedAsync(filePath: string, startSeconds: number, replayGainMultiplier?: number): Promise<void>;
  Pause(): void;
  Resume(): void;
  ResumeAsync(): Promise<void>;
  Stop(): void;
  Seek(seconds: number): void;
  SeekAsync(seconds: number): Promise<void>;
  SetVolume(volume: number, replayGainMultiplier?: number): void;
  SetMute(muted: boolean): void;
  SetPlaybackRate(rate: number): void;
  SetTransitionMode(mode: number, crossfadeSeconds: number): void;
  SetTransitionModeName(mode: string, crossfadeSeconds: number): void;
  PreloadNext(filePath: string, replayGainMultiplier?: number): void;
  PreloadNextAsync(filePath: string, replayGainMultiplier?: number): Promise<void>;
  ClearPreloaded(): void;
  SetEqualizerEnabled(enabled: boolean): void;
  SetEqualizerGains(gainsDb: number[]): void;
  GetDevicesJson(): string;
  GetDevicesJsonAsync(): Promise<string>;
  SetOutputDevice(deviceId: string): void;
  SetOutputDeviceAsync(deviceId: string): Promise<void>;
  GetStatusJson(): string;
  GetSpectrum(length?: number): Uint8Array | number[];
  Dispose(): void;
}

export interface NativeDatabaseBridge {
  Open(dbPath: string): void;
  Close(): void;
  Exec(sql: string): void;
  ExecAsync(sql: string): Promise<void>;
  RunJson(sql: string, paramsJson?: string | null): string;
  RunJsonAsync(sql: string, paramsJson?: string | null): Promise<string>;
  QueryAllJson(sql: string, paramsJson?: string | null): string;
  QueryAllJsonAsync(sql: string, paramsJson?: string | null): Promise<string>;
  QueryGetJson(sql: string, paramsJson?: string | null): string;
  QueryGetJsonAsync(sql: string, paramsJson?: string | null): Promise<string>;
  BeginTx(): void;
  CommitTx(): void;
  RollbackTx(): void;
  Dispose(): void;
}

export interface NativeMetadataBridge {
  ReadJson(filePath: string, skipPicture?: boolean): string;
  ReadJsonAsync(filePath: string, skipPicture?: boolean): Promise<string>;
  ReadPicture(filePath: string): Uint8Array | null;
  ReadPictureAsync(filePath: string): Promise<Uint8Array | null>;
  WriteJson(filePath: string, patchJson: string, pictureMode?: number, pictureBytes?: Uint8Array | null): void;
  WriteJsonAsync(
    filePath: string,
    patchJson: string,
    pictureMode?: number,
    pictureBytes?: Uint8Array | null
  ): Promise<void>;
}

export interface NativeImageBridge {
  ResizeBytesToJpegFile(inputBytes: Uint8Array, destPath: string, maxDimension?: number, quality?: number): void;
  ResizeBytesToJpegFileAsync(
    inputBytes: Uint8Array,
    destPath: string,
    maxDimension?: number,
    quality?: number
  ): Promise<void>;
  ResizeFileToJpegFile(srcPath: string, destPath: string, maxDimension?: number, quality?: number): void;
  ResizeFileToJpegFileAsync(
    srcPath: string,
    destPath: string,
    maxDimension?: number,
    quality?: number
  ): Promise<void>;
  ExtractAccentColor(imagePath: string): string;
  ExtractAccentColorAsync(imagePath: string): Promise<string>;
  ExtractAccentColorBytes(inputBytes: Uint8Array): string;
  ExtractAccentColorBytesAsync(inputBytes: Uint8Array): Promise<string>;
}

export interface NativeDesktopShell {
  readonly IsAttached: boolean;
  add_BoundsChanged(handler: (sender: unknown, json: string) => void): void;
  remove_BoundsChanged(handler: (sender: unknown, json: string) => void): void;
  add_BeforeClose(handler: (sender: unknown, args: unknown) => void): void;
  remove_BeforeClose(handler: (sender: unknown, args: unknown) => void): void;
  add_MediaCommand(handler: (sender: unknown, command: string) => void): void;
  remove_MediaCommand(handler: (sender: unknown, command: string) => void): void;
  add_MediaSeekRequested?(handler: (sender: unknown, seconds: number) => void): void;
  remove_MediaSeekRequested?(handler: (sender: unknown, seconds: number) => void): void;
  add_TrayShowRequested(handler: (sender: unknown, args: unknown) => void): void;
  remove_TrayShowRequested(handler: (sender: unknown, args: unknown) => void): void;
  add_TrayExitRequested(handler: (sender: unknown, args: unknown) => void): void;
  remove_TrayExitRequested(handler: (sender: unknown, args: unknown) => void): void;
  add_SystemThemeChanged(handler: (sender: unknown, json: string) => void): void;
  remove_SystemThemeChanged(handler: (sender: unknown, json: string) => void): void;
  add_KeyShortcut(handler: (sender: unknown, shortcut: string) => void): void;
  remove_KeyShortcut(handler: (sender: unknown, shortcut: string) => void): void;
  add_FilesOpened(handler: (sender: unknown, pathsJson: string) => void): void;
  remove_FilesOpened(handler: (sender: unknown, pathsJson: string) => void): void;

  Attach(rootFrameworkElement: unknown, hostWindow?: unknown): boolean;
  GetRasterizationScale(): number;
  SetTitleBarMode(useSystemTitleBar: boolean): void;
  SetDragRectanglesJson(
    dragRectsJson: string,
    passthroughRectsJson?: string | null,
    maximizeRectsJson?: string | null
  ): void;
  BeginDragMove(): void;
  Minimize(): void;
  IsMaximized(): boolean;
  ToggleMaximize(): void;
  Restore(): void;
  Hide(): void;
  ShowAndActivate(): void;
  Close(): void;
  ConfirmClose(): void;
  SetAlwaysOnTop(alwaysOnTop: boolean): void;
  SetLockPosition(lockPosition: boolean): void;
  SetCloseToTray(closeToTray: boolean): void;
  SetMinimizeToTray(minimizeToTray: boolean): void;
  SetPlayerMode(mode: string, boundsJson?: string | null, alwaysOnTop?: boolean, lockPosition?: boolean): void;
  GetWindowBoundsJson(): string;
  SetWindowBounds(x: number, y: number, width: number, height: number, maximized: boolean): void;
  SetMediaMetadataAsync(title: string, artist: string, album: string, artworkPath?: string | null): Promise<void>;
  SetMediaPlaybackState(state: string, positionSeconds?: number, durationSeconds?: number, playbackRate?: number): void;
  SetTrayMenuLabels(showLabel: string, exitLabel: string): void;
  SetTrayVisible(visible: boolean, tooltip?: string, useDarkIcon?: boolean): void;
  UpdateTrayIcon(useDarkIcon: boolean): void;
  UpdateTaskbarControls(
    isPlaying: boolean,
    previousTooltip?: string,
    playPauseTooltip?: string,
    nextTooltip?: string
  ): void;
  ShouldUseDarkColors(): boolean;
  GetSystemAccentColor(): string;
  InitializeSingleInstance(): boolean;
  ConsumeInitialFilesJson(): string;
  Dispose(): void;
}

export interface NativeFileSystem {
  GetUserDataDir(): string;
  GetMusicDir(): string;
  GetCacheDir(): string;
  GetLogsDir(): string;
  GetAppBaseDir(): string;
  CombinePath(parts: string[]): string;
  GetDirectoryPath(filePath: string): string;
  GetFileName(filePath: string): string;
  GetFileNameWithoutExtension(filePath: string): string;
  GetFileExtension(filePath: string): string;
  IsAbsolutePath(path: string): boolean;
  ResolvePath(path: string): string;
  GetRelativePath(relativeTo: string, path: string): string;
  Exists(path: string): boolean;
  ExistsAsync(path: string): Promise<boolean>;
  StatJson(path: string): string;
  EnsureDir(dirPath: string): void;
  EnsureDirAsync(dirPath: string): Promise<void>;
  GetFilesInDirectory(dirPath: string, continueOnError?: boolean): string[];
  GetFilesInDirectoryJsonAsync(dirPath: string, continueOnError?: boolean): Promise<string>;
  GetDirectoriesInDirectoryJsonAsync(dirPath: string, continueOnError?: boolean): Promise<string>;
  WalkDirectoryJsonAsync(dirPath: string, extensions?: string[] | null): Promise<string>;
  ReadText(filePath: string): string;
  ReadTextAsync(filePath: string): Promise<string>;
  ReadLinesAsync(filePath: string): Promise<string[]>;
  ReadBytes(filePath: string): Uint8Array;
  ReadBytesAsync(filePath: string): Promise<Uint8Array>;
  WriteText(filePath: string, text: string): void;
  WriteTextAtomic(filePath: string, text: string): void;
  WriteTextAtomicAsync(filePath: string, text: string): Promise<void>;
  WriteBytes(filePath: string, bytes: Uint8Array): void;
  WriteBytesAsync(filePath: string, bytes: Uint8Array): Promise<void>;
  AppendLineAsync(filePath: string, line: string): Promise<void>;
  CopyFile(src: string, dest: string, overwrite?: boolean): void;
  MoveFile(src: string, dest: string, overwrite?: boolean): void;
  DeleteFileIfExists(filePath: string): void;
  DeleteFileIfExistsAsync(filePath: string): Promise<void>;
  DeleteDirectoryRecursively(dirPath: string): void;
  MoveFileToTrashAsync(filePath: string): Promise<void>;
  OpenExternalUrlAsync(url: string): Promise<void>;
  OpenPathAsync(path: string): Promise<void>;
  ShowFileInExplorer(filePath: string): void;
  ShowSelectFolderDialogAsync(title?: string): Promise<string>;
  ShowSelectFileDialogAsync(title?: string, extensions?: string[] | null): Promise<string>;
  ShowSaveFileDialogAsync(title?: string, defaultFileName?: string, extensions?: string[] | null): Promise<string>;
}

export interface NativeDiscordRpc {
  readonly IsConnected: boolean;
  ConnectAsync(clientId: string): Promise<boolean>;
  SetActivityAsync(
    details: string,
    state: string,
    largeImageKey?: string,
    largeImageText?: string,
    smallImageKey?: string,
    smallImageText?: string,
    startTimestampSec?: number,
    endTimestampSec?: number
  ): Promise<boolean>;
  ClearActivityAsync(): Promise<boolean>;
  Disconnect(): void;
  Dispose(): void;
}

export interface NativeLogger {
  GetLogFilePath(): string;
  Log(level: string, message: string, caller?: string): void;
  Info(message: string, caller?: string): void;
  Warn(message: string, caller?: string): void;
  Error(message: string, caller?: string): void;
  Flush(): void;
}

export interface NativeCoreDiagnostics {
  GetVersion(): string;
  GetLastError(): string;
}

export interface NativePlatformInfo {
  GetRuntimeSummary(): string;
}

export interface DyadNativeNamespace {
  DyadCoreNative?: NativeCoreDiagnostics;
  DyadAudioBridge?: { Instance: NativeAudioBridge };
  DyadDatabaseBridge?: { Instance: NativeDatabaseBridge };
  DyadMetadataBridge?: NativeMetadataBridge;
  DyadImageBridge?: NativeImageBridge;
  DyadDesktopShell?: { Instance: NativeDesktopShell };
  DyadFileSystem?: NativeFileSystem;
  DyadDiscordRpc?: { Instance: NativeDiscordRpc };
  DyadLogger?: NativeLogger;
  DyadPlatformInfo?: NativePlatformInfo;
}

export function getDyadNative(): DyadNativeNamespace | undefined {
  const g = globalThis as unknown as { Dyad?: { Native?: DyadNativeNamespace } };
  return g.Dyad?.Native;
}

export function isWindowsNativeAvailable(): boolean {
  const native = getDyadNative();
  return Boolean(
    native &&
      native.DyadFileSystem &&
      native.DyadDesktopShell &&
      native.DyadAudioBridge &&
      native.DyadDatabaseBridge
  );
}

export function toUint8Array(value: Uint8Array | ArrayLike<number> | null | undefined): Uint8Array {
  if (!value) {
    return new Uint8Array(0);
  }
  if (value instanceof Uint8Array) {
    return value;
  }
  return Uint8Array.from(value);
}
