import { Subject } from 'rxjs';
import {
  DiscordPresencePayload,
  ISystemIntegration,
  MediaCommand,
  MediaMetadataPayload,
  SystemPlatformInfo,
} from '@dyad/core';
import {
  getDyadNative,
  NativeDesktopShell,
  NativeDiscordRpc,
  NativeFileSystem,
} from './native-bridge.types';

const DYAD_DISCORD_CLIENT_ID = '805012077647331348';

function normalizeMediaCommand(raw: string): MediaCommand | null {
  switch (raw?.trim()) {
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

export class WindowsSystemIntegrationAdapter implements ISystemIntegration {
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

  private readonly shellOverride?: NativeDesktopShell;
  private readonly fsOverride?: NativeFileSystem;
  private readonly discordOverride?: NativeDiscordRpc;
  private eventsWired = false;
  private discordConnectAttempted = false;

  private readonly onSystemThemeChanged = (_sender: unknown, json: string): void => {
    try {
      const parsed = JSON.parse(json) as { isDark?: boolean; accentHex?: string };
      if (typeof parsed.isDark === 'boolean') {
        this.nativeThemeUpdatedSubject.next(parsed.isDark);
      }
      if (typeof parsed.accentHex === 'string' && parsed.accentHex.length > 0) {
        this.accentColorChangedSubject.next(parsed.accentHex.toLowerCase());
      }
    } catch {
      // Ignore malformed payload
    }
  };

  private readonly onMediaCommand = (_sender: unknown, raw: string): void => {
    const cmd = normalizeMediaCommand(raw);
    if (cmd) {
      this.mediaCommandSubject.next(cmd);
    }
  };

  private readonly onFilesOpened = (_sender: unknown, pathsJson: string): void => {
    try {
      const parsed = JSON.parse(pathsJson);
      if (Array.isArray(parsed) && parsed.length > 0) {
        this.filesOpenedSubject.next(parsed.map(String));
      }
    } catch {
      // Ignore malformed paths payload
    }
  };

  private readonly onKeyShortcut = (_sender: unknown, shortcut: string): void => {
    if (shortcut) {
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
    shell?: NativeDesktopShell;
    fs?: NativeFileSystem;
    discord?: NativeDiscordRpc;
  }) {
    this.shellOverride = options?.shell;
    this.fsOverride = options?.fs;
    this.discordOverride = options?.discord;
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

  private get fs(): NativeFileSystem {
    const f = this.fsOverride ?? getDyadNative()?.DyadFileSystem;
    if (!f) {
      throw new Error('DyadFileSystem is not available in the current runtime.');
    }
    return f;
  }

  private get discord(): NativeDiscordRpc | undefined {
    return this.discordOverride ?? getDyadNative()?.DyadDiscordRpc?.Instance;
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
    shell.add_SystemThemeChanged(this.onSystemThemeChanged);
    shell.add_MediaCommand(this.onMediaCommand);
    shell.add_FilesOpened(this.onFilesOpened);
    shell.add_KeyShortcut(this.onKeyShortcut);
    shell.add_TrayShowRequested(this.onTrayShow);
    shell.add_TrayExitRequested(this.onTrayExit);
    try {
      shell.InitializeSingleInstance();
    } catch {
      // Non-fatal in unit test or restricted environments
    }
  }

  getApplicationDataDirectory(): string {
    return this.fs.GetUserDataDir();
  }

  getMusicDirectory(): string {
    return this.fs.GetMusicDir();
  }

  getBundledAssetsDirectory(): string {
    return this.fs.CombinePath([this.fs.GetAppBaseDir(), 'app', 'assets']);
  }

  getPlatformInfo(): SystemPlatformInfo {
    const summary = getDyadNative()?.DyadPlatformInfo?.GetRuntimeSummary() ?? 'Windows 11';
    return {
      os: 'windows',
      version: summary,
      arch: 'x64',
    };
  }

  async showSelectFolderDialogAsync(title: string): Promise<string> {
    return (await this.fs.ShowSelectFolderDialogAsync(title)) || '';
  }

  async showSelectFileDialogAsync(title: string, extensions?: readonly string[]): Promise<string> {
    const extList = extensions ? Array.from(extensions) : null;
    return (await this.fs.ShowSelectFileDialogAsync(title, extList)) || '';
  }

  async showSaveFileDialogAsync(
    title: string,
    defaultPath: string,
    extensions?: readonly string[]
  ): Promise<string> {
    const fileName = defaultPath ? this.fs.GetFileName(defaultPath) : '';
    const extList = extensions ? Array.from(extensions) : null;
    return (await this.fs.ShowSaveFileDialogAsync(title, fileName, extList)) || '';
  }

  async openExternalUrlAsync(url: string): Promise<void> {
    await this.fs.OpenExternalUrlAsync(url);
  }

  async openPathAsync(path: string): Promise<void> {
    await this.fs.OpenPathAsync(path);
  }

  showFileInDirectory(filePath: string): void {
    this.fs.ShowFileInExplorer(filePath);
  }

  async moveFileToTrashAsync(filePath: string): Promise<void> {
    await this.fs.MoveFileToTrashAsync(filePath);
  }

  shouldUseDarkColors(): boolean {
    return Boolean(this.shell.ShouldUseDarkColors());
  }

  getSystemAccentColor(): string {
    return (this.shell.GetSystemAccentColor() || '').toLowerCase();
  }

  setTrayVisible(visible: boolean, invertIcon: boolean): void {
    // Upstream Windows convention: invertIcon=false -> dark icon (tray_black.ico), invertIcon=true -> white icon
    this.shell.SetTrayVisible(visible, 'Dyad', !invertIcon);
  }

  updateTrayIcon(invertIcon: boolean): void {
    this.shell.UpdateTrayIcon(!invertIcon);
  }

  updateTrayContextMenu(labels: { showLabel: string; exitLabel: string }): void {
    this.shell.SetTrayMenuLabels(labels.showLabel, labels.exitLabel);
  }

  updateTaskbarControls(state: {
    isPlaying: boolean;
    playPauseLabel: string;
    nextLabel: string;
    previousLabel: string;
  }): void {
    this.shell.UpdateTaskbarControls(
      state.isPlaying,
      state.previousLabel,
      state.playPauseLabel,
      state.nextLabel
    );
  }

  setMediaMetadata(metadata: MediaMetadataPayload): void {
    void Promise.resolve(
      this.shell.SetMediaMetadataAsync(
        metadata.title ?? '',
        metadata.artist ?? '',
        metadata.album ?? '',
        metadata.artworkPath ?? null
      )
    ).catch(() => {
      // Non-fatal SMTC metadata failure
    });
  }

  clearMediaMetadata(): void {
    this.shell.SetMediaPlaybackState('stopped', 0, 0, 1);
    void Promise.resolve(this.shell.SetMediaMetadataAsync('', '', '', null)).catch(() => {});
  }

  setMediaPlaybackState(
    state: 'playing' | 'paused' | 'stopped',
    positionSeconds = 0,
    durationSeconds = 0,
    rate = 1
  ): void {
    this.shell.SetMediaPlaybackState(state, positionSeconds, durationSeconds, rate);
  }

  setDiscordPresence(presence: DiscordPresencePayload): void {
    const rpc = this.discord;
    if (!rpc) {
      return;
    }
    const send = async () => {
      if (!rpc.IsConnected && !this.discordConnectAttempted) {
        this.discordConnectAttempted = true;
        await rpc.ConnectAsync(DYAD_DISCORD_CLIENT_ID);
      }
      await rpc.SetActivityAsync(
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
      // Non-fatal Discord RPC failure when Discord is not running
    });
  }

  clearDiscordPresence(): void {
    const rpc = this.discord;
    if (!rpc) {
      return;
    }
    void Promise.resolve(rpc.ClearActivityAsync()).catch(() => {});
  }

  consumeInitialFiles(): string[] {
    try {
      const raw = this.shell.ConsumeInitialFilesJson();
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }

  dispose(): void {
    const s = this.shellOverride ?? getDyadNative()?.DyadDesktopShell?.Instance;
    if (s && this.eventsWired) {
      try {
        s.remove_SystemThemeChanged(this.onSystemThemeChanged);
        s.remove_MediaCommand(this.onMediaCommand);
        s.remove_FilesOpened(this.onFilesOpened);
        s.remove_KeyShortcut(this.onKeyShortcut);
        s.remove_TrayShowRequested(this.onTrayShow);
        s.remove_TrayExitRequested(this.onTrayExit);
      } catch {
        // Ignore teardown errors
      }
      this.eventsWired = false;
    }
  }
}
