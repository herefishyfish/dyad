import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { firstValueFrom, take } from 'rxjs';
import {
  DyadNativeNamespace,
  isWindowsNativeAvailable,
  NativeAudioBridge,
  NativeDatabaseBridge,
  NativeDesktopShell,
  NativeDiscordRpc,
  NativeFileSystem,
  NativeImageBridge,
  NativeLogger,
  NativeMetadataBridge,
  WindowsAudioEngineAdapter,
  WindowsDatabaseAdapter,
  WindowsDesktopWindowAdapter,
  WindowsFileSystemAdapter,
  WindowsImageAdapter,
  WindowsLoggerAdapter,
  WindowsMetadataAdapter,
  WindowsPlatformInfoAdapter,
  WindowsSettingsStoreAdapter,
  WindowsSystemIntegrationAdapter,
} from './index';
import { provideDesktopAdapters } from '../../providers/desktop-adapters.providers';

function createMockNativeNamespace() {
  let audioStatus = {
    state: 'stopped',
    isPlaying: false,
    isPaused: true,
    positionSeconds: 0,
    durationSeconds: 0,
    volume: 1,
    muted: false,
    playbackRate: 1,
    currentFile: '',
    endedSeq: 0,
    preloadedStartedSeq: 0,
    preloadedStartedFile: '',
    errorSeq: 0,
    lastError: '',
  };

  const audioBridge: NativeAudioBridge & { setStatus: (patch: Partial<typeof audioStatus>) => void } = {
    setStatus: (patch) => {
      audioStatus = { ...audioStatus, ...patch };
    },
    Play: vi.fn(),
    PlayAsync: vi.fn(async (filePath: string) => {
      audioStatus = {
        ...audioStatus,
        state: 'playing',
        isPlaying: true,
        isPaused: false,
        currentFile: filePath,
        positionSeconds: 0.25,
        durationSeconds: 210,
      };
    }),
    StartPaused: vi.fn(),
    StartPausedAsync: vi.fn(async (filePath: string, startSeconds: number) => {
      audioStatus = {
        ...audioStatus,
        state: 'paused',
        isPlaying: false,
        isPaused: true,
        currentFile: filePath,
        positionSeconds: startSeconds,
        durationSeconds: 210,
      };
    }),
    Pause: vi.fn(() => {
      audioStatus = { ...audioStatus, state: 'paused', isPlaying: false, isPaused: true };
    }),
    Resume: vi.fn(),
    ResumeAsync: vi.fn(async () => {
      audioStatus = { ...audioStatus, state: 'playing', isPlaying: true, isPaused: false };
    }),
    Stop: vi.fn(() => {
      audioStatus = {
        ...audioStatus,
        state: 'stopped',
        isPlaying: false,
        isPaused: true,
        positionSeconds: 0,
        durationSeconds: 0,
      };
    }),
    Seek: vi.fn(),
    SeekAsync: vi.fn(async (s: number) => {
      audioStatus = { ...audioStatus, positionSeconds: s };
    }),
    SetVolume: vi.fn(),
    SetMute: vi.fn(),
    SetPlaybackRate: vi.fn(),
    SetTransitionMode: vi.fn(),
    SetTransitionModeName: vi.fn(),
    PreloadNext: vi.fn(),
    PreloadNextAsync: vi.fn(async () => {}),
    ClearPreloaded: vi.fn(),
    SetEqualizerEnabled: vi.fn(),
    SetEqualizerGains: vi.fn(),
    GetDevicesJson: vi.fn(() => '[]'),
    GetDevicesJsonAsync: vi.fn(async () =>
      JSON.stringify([{ deviceId: 'wasapi-1', label: 'Speakers (Realtek)', isDefault: true }])
    ),
    SetOutputDevice: vi.fn(),
    SetOutputDeviceAsync: vi.fn(async () => {}),
    GetStatusJson: vi.fn(() => JSON.stringify(audioStatus)),
    GetSpectrum: vi.fn((len = 128) => {
      const arr = new Uint8Array(len);
      arr[0] = 200;
      arr[1] = 128;
      return arr;
    }),
    Dispose: vi.fn(),
  };

  const dbBridge: NativeDatabaseBridge = {
    Open: vi.fn(),
    Close: vi.fn(),
    Exec: vi.fn(),
    ExecAsync: vi.fn(async () => {}),
    RunJson: vi.fn(() => JSON.stringify({ changes: 1, lastInsertRowid: 42 })),
    RunJsonAsync: vi.fn(async () => JSON.stringify({ changes: 1, lastInsertRowid: 42 })),
    QueryAllJson: vi.fn(() => JSON.stringify([{ TrackID: 42, TrackTitle: 'Time' }])),
    QueryAllJsonAsync: vi.fn(async () => JSON.stringify([{ TrackID: 42, TrackTitle: 'Time' }])),
    QueryGetJson: vi.fn((sql: string) =>
      sql.includes('MISSING') ? 'null' : JSON.stringify({ TrackID: 42, TrackTitle: 'Time' })
    ),
    QueryGetJsonAsync: vi.fn(async () => JSON.stringify({ TrackID: 42 })),
    BeginTx: vi.fn(),
    CommitTx: vi.fn(),
    RollbackTx: vi.fn(),
    Dispose: vi.fn(),
  };

  const files = new Map<string, string>();
  const fsMock: NativeFileSystem = {
    GetUserDataDir: vi.fn(() => 'C:\\Users\\Test\\AppData\\Roaming\\Dyad'),
    GetMusicDir: vi.fn(() => 'C:\\Users\\Test\\Music'),
    GetCacheDir: vi.fn(() => 'C:\\Users\\Test\\AppData\\Roaming\\Dyad\\Cache'),
    GetLogsDir: vi.fn(() => 'C:\\Users\\Test\\AppData\\Roaming\\Dyad\\logs'),
    GetAppBaseDir: vi.fn(() => 'C:\\Program Files\\Dyad'),
    CombinePath: vi.fn((parts: string[]) => parts.filter(Boolean).join('\\')),
    GetDirectoryPath: vi.fn((p: string) => p.slice(0, p.lastIndexOf('\\'))),
    GetFileName: vi.fn((p: string) => p.slice(p.lastIndexOf('\\') + 1)),
    GetFileNameWithoutExtension: vi.fn((p: string) => {
      const name = p.slice(p.lastIndexOf('\\') + 1);
      const dot = name.lastIndexOf('.');
      return dot > 0 ? name.slice(0, dot) : name;
    }),
    GetFileExtension: vi.fn((p: string) => {
      const dot = p.lastIndexOf('.');
      return dot >= 0 ? p.slice(dot) : '';
    }),
    IsAbsolutePath: vi.fn((p: string) => /^[A-Za-z]:\\/.test(p)),
    ResolvePath: vi.fn((p: string) => p),
    GetRelativePath: vi.fn((_from: string, to: string) => to),
    Exists: vi.fn((p: string) => files.has(p)),
    ExistsAsync: vi.fn(async (p: string) => files.has(p)),
    StatJson: vi.fn((p: string) =>
      files.has(p)
        ? JSON.stringify({
            exists: true,
            size: files.get(p)!.length,
            createdTicks: 638000000000000000,
            modifiedTicks: 638000000000000000,
            isFile: true,
            isDirectory: false,
          })
        : JSON.stringify({ exists: false })
    ),
    EnsureDir: vi.fn(),
    EnsureDirAsync: vi.fn(async () => {}),
    GetFilesInDirectory: vi.fn(() => ['C:\\Music\\a.flac']),
    GetFilesInDirectoryJsonAsync: vi.fn(async () =>
      JSON.stringify({ files: ['C:\\Music\\a.flac'], errors: ['Access denied'] })
    ),
    GetDirectoriesInDirectoryJsonAsync: vi.fn(async () =>
      JSON.stringify({ directories: ['C:\\Music\\Sub'], errors: [] })
    ),
    WalkDirectoryJsonAsync: vi.fn(async () => JSON.stringify(['C:\\Music\\a.flac', 'C:\\Music\\Sub\\b.opus'])),
    ReadText: vi.fn((p: string) => files.get(p) ?? ''),
    ReadTextAsync: vi.fn(async (p: string) => files.get(p) ?? ''),
    ReadLinesAsync: vi.fn(async (p: string) => (files.get(p) ?? '').split('\n')),
    ReadBytes: vi.fn(() => new Uint8Array([1, 2, 3])),
    ReadBytesAsync: vi.fn(async () => new Uint8Array([4, 5, 6])),
    WriteText: vi.fn((p: string, t: string) => {
      files.set(p, t);
    }),
    WriteTextAtomic: vi.fn((p: string, t: string) => {
      files.set(p, t);
    }),
    WriteTextAtomicAsync: vi.fn(async (p: string, t: string) => {
      files.set(p, t);
    }),
    WriteBytes: vi.fn(),
    WriteBytesAsync: vi.fn(async () => {}),
    AppendLineAsync: vi.fn(async () => {}),
    CopyFile: vi.fn(),
    MoveFile: vi.fn(),
    DeleteFileIfExists: vi.fn((p: string) => {
      files.delete(p);
    }),
    DeleteFileIfExistsAsync: vi.fn(async (p: string) => {
      files.delete(p);
    }),
    DeleteDirectoryRecursively: vi.fn(),
    MoveFileToTrashAsync: vi.fn(async () => {}),
    OpenExternalUrlAsync: vi.fn(async () => {}),
    OpenPathAsync: vi.fn(async () => {}),
    ShowFileInExplorer: vi.fn(),
    ShowSelectFolderDialogAsync: vi.fn(async () => 'C:\\Users\\Test\\Music'),
    ShowSelectFileDialogAsync: vi.fn(async () => 'C:\\Users\\Test\\Music\\cover.png'),
    ShowSaveFileDialogAsync: vi.fn(async () => 'C:\\Users\\Test\\Music\\out.m3u8'),
  };

  const metaMock: NativeMetadataBridge = {
    ReadJson: vi.fn(() => '{}'),
    ReadJsonAsync: vi.fn(async (filePath: string) =>
      JSON.stringify({
        path: filePath,
        title: 'Time',
        album: 'The Dark Side of the Moon',
        artists: ['Pink Floyd'],
        albumArtists: ['Pink Floyd'],
        genres: ['Progressive Rock'],
        year: 1973,
        trackNumber: 4,
        trackCount: 10,
        discNumber: 1,
        discCount: 1,
        rating: 10,
        durationInMilliseconds: 413000,
        bitRate: 1411,
        sampleRate: 44100,
        replayGainTrackGain: -3.5,
        replayGainTrackPeak: 0.98,
      })
    ),
    ReadPicture: vi.fn(() => new Uint8Array([0xff, 0xd8, 0xff])),
    ReadPictureAsync: vi.fn(async () => new Uint8Array([0xff, 0xd8, 0xff])),
    WriteJson: vi.fn(),
    WriteJsonAsync: vi.fn(async () => {}),
  };

  const imageMock: NativeImageBridge = {
    ResizeBytesToJpegFile: vi.fn(),
    ResizeBytesToJpegFileAsync: vi.fn(async () => {}),
    ResizeFileToJpegFile: vi.fn(),
    ResizeFileToJpegFileAsync: vi.fn(async () => {}),
    ExtractAccentColor: vi.fn(() => '#e91e63'),
    ExtractAccentColorAsync: vi.fn(async () => '#e91e63'),
    ExtractAccentColorBytes: vi.fn(() => '#e91e63'),
    ExtractAccentColorBytesAsync: vi.fn(async () => '#e91e63'),
  };

  const listeners = new Map<string, Set<(...args: unknown[]) => void>>();
  const addListener = (event: string, fn: (...args: unknown[]) => void) => {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event)!.add(fn);
  };
  const removeListener = (event: string, fn: (...args: unknown[]) => void) => {
    listeners.get(event)?.delete(fn);
  };
  const emit = (event: string, ...args: unknown[]) => {
    for (const fn of listeners.get(event) ?? []) {
      fn(shellMock, ...args);
    }
  };

  const shellMock: NativeDesktopShell & { emit: typeof emit } = {
    IsAttached: true,
    emit,
    add_BoundsChanged: vi.fn((fn) => addListener('BoundsChanged', fn as (...a: unknown[]) => void)),
    remove_BoundsChanged: vi.fn((fn) => removeListener('BoundsChanged', fn as (...a: unknown[]) => void)),
    add_BeforeClose: vi.fn((fn) => addListener('BeforeClose', fn as (...a: unknown[]) => void)),
    remove_BeforeClose: vi.fn((fn) => removeListener('BeforeClose', fn as (...a: unknown[]) => void)),
    add_MediaCommand: vi.fn((fn) => addListener('MediaCommand', fn as (...a: unknown[]) => void)),
    remove_MediaCommand: vi.fn((fn) => removeListener('MediaCommand', fn as (...a: unknown[]) => void)),
    add_TrayShowRequested: vi.fn((fn) => addListener('TrayShowRequested', fn as (...a: unknown[]) => void)),
    remove_TrayShowRequested: vi.fn((fn) => removeListener('TrayShowRequested', fn as (...a: unknown[]) => void)),
    add_TrayExitRequested: vi.fn((fn) => addListener('TrayExitRequested', fn as (...a: unknown[]) => void)),
    remove_TrayExitRequested: vi.fn((fn) => removeListener('TrayExitRequested', fn as (...a: unknown[]) => void)),
    add_SystemThemeChanged: vi.fn((fn) => addListener('SystemThemeChanged', fn as (...a: unknown[]) => void)),
    remove_SystemThemeChanged: vi.fn((fn) => removeListener('SystemThemeChanged', fn as (...a: unknown[]) => void)),
    add_KeyShortcut: vi.fn((fn) => addListener('KeyShortcut', fn as (...a: unknown[]) => void)),
    remove_KeyShortcut: vi.fn((fn) => removeListener('KeyShortcut', fn as (...a: unknown[]) => void)),
    add_FilesOpened: vi.fn((fn) => addListener('FilesOpened', fn as (...a: unknown[]) => void)),
    remove_FilesOpened: vi.fn((fn) => removeListener('FilesOpened', fn as (...a: unknown[]) => void)),
    Attach: vi.fn(() => true),
    GetRasterizationScale: vi.fn(() => 1.5),
    SetTitleBarMode: vi.fn(),
    SetDragRectanglesJson: vi.fn(),
    BeginDragMove: vi.fn(),
    Minimize: vi.fn(),
    IsMaximized: vi.fn(() => false),
    ToggleMaximize: vi.fn(),
    Restore: vi.fn(),
    Hide: vi.fn(),
    ShowAndActivate: vi.fn(),
    Close: vi.fn(),
    ConfirmClose: vi.fn(),
    SetAlwaysOnTop: vi.fn(),
    SetLockPosition: vi.fn(),
    SetCloseToTray: vi.fn(),
    SetMinimizeToTray: vi.fn(),
    SetPlayerMode: vi.fn(),
    GetWindowBoundsJson: vi.fn(() =>
      JSON.stringify({
        x: 100,
        y: 120,
        width: 1280,
        height: 800,
        clientWidth: 1264,
        clientHeight: 792,
        isMaximized: false,
      })
    ),
    SetWindowBounds: vi.fn(),
    SetMediaMetadataAsync: vi.fn(async () => {}),
    SetMediaPlaybackState: vi.fn(),
    SetTrayMenuLabels: vi.fn(),
    SetTrayVisible: vi.fn(),
    UpdateTrayIcon: vi.fn(),
    UpdateTaskbarControls: vi.fn(),
    ShouldUseDarkColors: vi.fn(() => true),
    GetSystemAccentColor: vi.fn(() => '#FB1F60'),
    InitializeSingleInstance: vi.fn(() => true),
    ConsumeInitialFilesJson: vi.fn(() => JSON.stringify(['C:\\Music\\launch.flac'])),
    Dispose: vi.fn(),
  };

  const discordMock: NativeDiscordRpc = {
    IsConnected: false,
    ConnectAsync: vi.fn(async () => true),
    SetActivityAsync: vi.fn(async () => true),
    ClearActivityAsync: vi.fn(async () => true),
    Disconnect: vi.fn(),
    Dispose: vi.fn(),
  };

  const loggerMock: NativeLogger = {
    GetLogFilePath: vi.fn(() => 'C:\\Users\\Test\\AppData\\Roaming\\Dyad\\logs\\Dyad.log'),
    Log: vi.fn(),
    Info: vi.fn(),
    Warn: vi.fn(),
    Error: vi.fn(),
    Flush: vi.fn(),
  };

  const namespace: DyadNativeNamespace = {
    DyadCoreNative: {
      GetVersion: vi.fn(() => '0.1.0'),
      GetLastError: vi.fn(() => ''),
    },
    DyadAudioBridge: { Instance: audioBridge },
    DyadDatabaseBridge: { Instance: dbBridge },
    DyadMetadataBridge: metaMock,
    DyadImageBridge: imageMock,
    DyadDesktopShell: { Instance: shellMock },
    DyadFileSystem: fsMock,
    DyadDiscordRpc: { Instance: discordMock },
    DyadLogger: loggerMock,
    DyadPlatformInfo: {
      GetRuntimeSummary: vi.fn(() => 'WinUI 3 · .NET 10.0 (X64)'),
    },
  };

  return {
    namespace,
    audioBridge,
    dbBridge,
    fsMock,
    files,
    metaMock,
    imageMock,
    shellMock,
    discordMock,
    loggerMock,
  };
}

describe('Windows native adapters', () => {
  const globalAny = globalThis as unknown as { Dyad?: { Native?: DyadNativeNamespace } };
  let mocks: ReturnType<typeof createMockNativeNamespace>;

  beforeEach(() => {
    mocks = createMockNativeNamespace();
    globalAny.Dyad = { Native: mocks.namespace };
  });

  afterEach(() => {
    delete globalAny.Dyad;
    vi.restoreAllMocks();
  });

  it('detects Windows native availability and exposes runtime info', () => {
    expect(isWindowsNativeAvailable()).toBe(true);
    const info = new WindowsPlatformInfoAdapter().getRuntimeInfo();
    expect(info.platform).toBe('windows');
    expect(info.nativeBridgeReady).toBe(true);
    expect(info.runtimeLabel).toContain('rust-core 0.1.0');

    delete globalAny.Dyad;
    expect(isWindowsNativeAvailable()).toBe(false);
    expect(provideDesktopAdapters()).toBeTruthy();
  });

  it('WindowsAudioEngineAdapter polls playback state, transitions, EQ, devices, and FFT spectrum', async () => {
    const adapter = new WindowsAudioEngineAdapter({ pollIntervalMs: 5000 });
    const states: unknown[] = [];
    const preloaded: string[] = [];
    const failed: { filePath: string; error: string }[] = [];
    let finishedCount = 0;

    adapter.stateChanged$.subscribe((s) => states.push(s));
    adapter.playingPreloadedTrack$.subscribe((f) => preloaded.push(f));
    adapter.playbackFailed$.subscribe((e) => failed.push(e));
    adapter.playbackFinished$.subscribe(() => finishedCount++);

    await adapter.playAsync('C:\\Music\\track1.flac', 0.85);
    expect(mocks.audioBridge.PlayAsync).toHaveBeenCalledWith('C:\\Music\\track1.flac', 0.85);
    expect(adapter.positionSeconds).toBeCloseTo(0.25);
    expect(adapter.durationSeconds).toBe(210);
    expect(adapter.isPaused).toBe(false);
    expect(states.length).toBeGreaterThan(0);

    // Gapless preload promotion detected on next status poll
    mocks.audioBridge.setStatus({
      preloadedStartedSeq: 1,
      preloadedStartedFile: 'C:\\Music\\track2.flac',
      currentFile: 'C:\\Music\\track2.flac',
      positionSeconds: 0.05,
    });
    adapter.pollStatusNow();
    expect(preloaded).toEqual(['C:\\Music\\track2.flac']);

    // Error sequence parsing ("filePath|error")
    mocks.audioBridge.setStatus({
      errorSeq: 1,
      lastError: 'C:\\Music\\bad.mp3|corrupt frame',
    });
    adapter.pollStatusNow();
    expect(failed).toEqual([{ filePath: 'C:\\Music\\bad.mp3', error: 'corrupt frame' }]);

    // Track ended sequence
    mocks.audioBridge.setStatus({ endedSeq: 1, isPlaying: false, isPaused: true, state: 'stopped' });
    adapter.pollStatusNow();
    expect(finishedCount).toBe(1);

    // EQ, speed, transition, devices, spectrum
    adapter.setEqualizerEnabled(true);
    adapter.setEqualizerGains([6, 4, 2, 0, 0, 0, 0, 2, 4, 6]);
    adapter.setTransitionMode('crossfade', 4);
    adapter.setPlaybackRate(1.25);
    const devices = await adapter.getOutputDevicesAsync();
    expect(devices).toEqual([{ deviceId: 'wasapi-1', label: 'Speakers (Realtek)', isDefault: true }]);

    const spectrum = adapter.getFrequencyData();
    expect(spectrum).toBeInstanceOf(Uint8Array);
    expect(spectrum.length).toBe(128);
    expect(spectrum[0]).toBe(200);

    adapter.dispose();
  });

  it('WindowsDatabaseAdapter handles prepare/run/get/all and transaction rollback', () => {
    const db = new WindowsDatabaseAdapter();
    db.open('C:\\Users\\Test\\Dyad.db');
    db.exec('PRAGMA user_version = 14;');

    const res = db.prepare('INSERT INTO Track VALUES (?, ?)').run('Time', 10);
    expect(res).toEqual({ changes: 1, lastInsertRowid: 42 });
    expect(mocks.dbBridge.RunJson).toHaveBeenCalledWith('INSERT INTO Track VALUES (?, ?)', '["Time",10]');

    const row = db.prepare('SELECT * FROM Track WHERE TrackID = ?').get<{ TrackTitle: string }>(42);
    expect(row?.TrackTitle).toBe('Time');

    const missing = db.prepare('SELECT * FROM MISSING').get();
    expect(missing).toBeUndefined();

    const rows = db.query<{ TrackID: number }>('SELECT * FROM Track');
    expect(rows).toHaveLength(1);

    const txVal = db.transaction(() => 'ok');
    expect(txVal).toBe('ok');
    expect(mocks.dbBridge.BeginTx).toHaveBeenCalledTimes(1);
    expect(mocks.dbBridge.CommitTx).toHaveBeenCalledTimes(1);

    expect(() =>
      db.transaction(() => {
        throw new Error('boom');
      })
    ).toThrow('boom');
    expect(mocks.dbBridge.RollbackTx).toHaveBeenCalledTimes(1);
  });

  it('WindowsFileSystemAdapter handles stat, recursive walk, directory errors, and IO', async () => {
    const fs = new WindowsFileSystemAdapter();
    fs.writeText('C:\\Music\\playlist.m3u', '#EXTM3U\ntrack.mp3');
    expect(fs.exists('C:\\Music\\playlist.m3u')).toBe(true);

    const stat = fs.stat('C:\\Music\\playlist.m3u');
    expect(stat.isFile).toBe(true);
    expect(stat.modifiedTicks).toBe(638000000000000000);

    const missingStat = fs.stat('C:\\Music\\nope.mp3');
    expect(missingStat.isFile).toBe(false);

    const errors: Error[] = [];
    const listed = await fs.getFilesInDirectoryAsync('C:\\Music', true, errors);
    expect(listed).toEqual(['C:\\Music\\a.flac']);
    expect(errors).toHaveLength(1);

    const walked = await fs.walkDirectoryAsync('C:\\Music', ['.flac', '.opus']);
    expect(walked.filePaths).toEqual(['C:\\Music\\a.flac', 'C:\\Music\\Sub\\b.opus']);

    const bytes = await fs.readBytesAsync('C:\\Music\\a.flac');
    expect(bytes).toEqual(new Uint8Array([4, 5, 6]));
  });

  it('WindowsMetadataAdapter and WindowsImageAdapter read/write tags, binary cover art, and resize/accent', async () => {
    const meta = new WindowsMetadataAdapter();
    const withPic = await meta.readMetadataAsync('C:\\Music\\time.flac');
    expect(withPic.title).toBe('Time');
    expect(withPic.rating).toBe(10);
    expect(withPic.picture).toEqual(new Uint8Array([0xff, 0xd8, 0xff]));

    const withoutPic = await meta.readMetadataAsync('C:\\Music\\time.flac', { skipPicture: true });
    expect(withoutPic.picture).toBeUndefined();

    const newCover = new Uint8Array([1, 2, 3, 4]);
    await meta.writeMetadataAsync('C:\\Music\\time.flac', { title: 'Time (Remastered)', picture: newCover });
    expect(mocks.metaMock.WriteJsonAsync).toHaveBeenLastCalledWith(
      'C:\\Music\\time.flac',
      JSON.stringify({ title: 'Time (Remastered)' }),
      1,
      newCover
    );

    await meta.writeMetadataAsync('C:\\Music\\time.flac', { picture: null });
    expect(mocks.metaMock.WriteJsonAsync).toHaveBeenLastCalledWith('C:\\Music\\time.flac', '{}', 2, null);

    const img = new WindowsImageAdapter();
    await img.resizeToJpegFileAsync(newCover, 'C:\\Cache\\c.jpg', 360, 80);
    expect(mocks.imageMock.ResizeBytesToJpegFileAsync).toHaveBeenCalledWith(newCover, 'C:\\Cache\\c.jpg', 360, 80);
    expect(await img.extractAccentColorAsync('C:\\Cache\\c.jpg')).toBe('#e91e63');
  });

  it('WindowsDesktopWindowAdapter wires shell events, modes, and bounds', async () => {
    const win = new WindowsDesktopWindowAdapter();
    const fakeHostWindow = { kind: 'winui-window' };
    expect(win.attach({ kind: 'root' }, fakeHostWindow)).toBe(true);
    expect(mocks.shellMock.Attach).toHaveBeenCalledWith({ kind: 'root' }, fakeHostWindow);
    expect(win.getWindowSize()).toEqual({ width: 1280, height: 800 });
    expect(win.getClientSize()).toEqual({ width: 1264, height: 792 });

    const boundsPromise = firstValueFrom(win.boundsChanged$.pipe(take(1)));
    const closePromise = firstValueFrom(win.beforeClose$.pipe(take(1)));

    mocks.shellMock.emit(
      'BoundsChanged',
      JSON.stringify({ x: 20, y: 30, width: 1100, height: 700, isMaximized: true })
    );
    mocks.shellMock.emit('BeforeClose', null);

    const bounds = await boundsPromise;
    await closePromise;
    expect(bounds).toEqual({ x: 20, y: 30, width: 1100, height: 700, isMaximized: true });

    win.setPlayerMode('cover', { x: 40, y: 40, width: 350, height: 430, isMaximized: false }, true, true);
    expect(mocks.shellMock.SetPlayerMode).toHaveBeenCalledWith(
      'cover',
      JSON.stringify({ x: 40, y: 40, width: 350, height: 430, isMaximized: false }),
      true,
      true
    );

    expect(win.usesNativeDragRegions).toBe(true);
    win.setDragRegions(
      [{ x: 240, y: 0, width: 520, height: 46 }],
      [
        { x: 0, y: 0, width: 240, height: 46 },
        { x: 760, y: 0, width: 428, height: 46 },
        { x: 1234, y: 0, width: 46, height: 46 },
      ],
      [{ x: 1188, y: 0, width: 46, height: 46 }]
    );
    expect(mocks.shellMock.SetDragRectanglesJson).toHaveBeenCalledWith(
      JSON.stringify([{ x: 240, y: 0, width: 520, height: 46 }]),
      JSON.stringify([
        { x: 0, y: 0, width: 240, height: 46 },
        { x: 760, y: 0, width: 428, height: 46 },
        { x: 1234, y: 0, width: 46, height: 46 },
      ]),
      JSON.stringify([{ x: 1188, y: 0, width: 46, height: 46 }])
    );
    win.dispose();
  });

  it('WindowsSystemIntegrationAdapter wires theme, SMTC, shortcuts, files, tray, pickers, and Discord RPC', async () => {
    const sys = new WindowsSystemIntegrationAdapter();
    expect(sys.shouldUseDarkColors()).toBe(true);
    expect(sys.getSystemAccentColor()).toBe('#fb1f60');
    expect(sys.consumeInitialFiles()).toEqual(['C:\\Music\\launch.flac']);
    expect(await sys.showSelectFolderDialogAsync('Pick folder')).toBe('C:\\Users\\Test\\Music');

    const themeP = firstValueFrom(sys.nativeThemeUpdated$.pipe(take(1)));
    const accentP = firstValueFrom(sys.accentColorChanged$.pipe(take(1)));
    const mediaP = firstValueFrom(sys.mediaCommand$.pipe(take(1)));
    const keyP = firstValueFrom(sys.keyboardShortcut$.pipe(take(1)));
    const filesP = firstValueFrom(sys.filesOpened$.pipe(take(1)));

    mocks.shellMock.emit('SystemThemeChanged', JSON.stringify({ isDark: false, accentHex: '#0078D7' }));
    mocks.shellMock.emit('MediaCommand', 'next');
    mocks.shellMock.emit('KeyShortcut', 'Ctrl+KeyF');
    mocks.shellMock.emit('FilesOpened', JSON.stringify(['C:\\Music\\dropped.mp3']));

    expect(await themeP).toBe(false);
    expect(await accentP).toBe('#0078d7');
    expect(await mediaP).toBe('next');
    expect(await keyP).toBe('Ctrl+KeyF');
    expect(await filesP).toEqual(['C:\\Music\\dropped.mp3']);

    sys.setTrayVisible(true, false);
    expect(mocks.shellMock.SetTrayVisible).toHaveBeenCalledWith(true, 'Dyad', true);

    sys.updateTaskbarControls({
      isPlaying: true,
      previousLabel: 'Prev',
      playPauseLabel: 'Pause',
      nextLabel: 'Next',
    });
    expect(mocks.shellMock.UpdateTaskbarControls).toHaveBeenCalledWith(true, 'Prev', 'Pause', 'Next');

    sys.setDiscordPresence({
      details: 'Time',
      state: 'Pink Floyd',
      largeImageKey: 'icon',
      largeImageText: 'Dyad',
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(mocks.discordMock.ConnectAsync).toHaveBeenCalled();
    expect(mocks.discordMock.SetActivityAsync).toHaveBeenCalled();

    // NativeScript .NET Task proxies only implement .then() (not .catch()): verify no synchronous TypeError.
    const thenableOnly = <T>(val: T) =>
      ({
        then(onFulfilled?: (v: T) => unknown) {
          onFulfilled?.(val);
        },
      }) as unknown as Promise<T>;
    (mocks.shellMock.SetMediaMetadataAsync as unknown as ReturnType<typeof vi.fn>).mockReturnValueOnce(
      thenableOnly(undefined)
    );
    (mocks.discordMock.ClearActivityAsync as unknown as ReturnType<typeof vi.fn>).mockReturnValueOnce(
      thenableOnly(true)
    );
    expect(() =>
      sys.setMediaMetadata({ title: 'Time', artist: 'Pink Floyd', album: 'DSOTM' })
    ).not.toThrow();
    expect(() => sys.clearDiscordPresence()).not.toThrow();

    sys.dispose();
  });

  it('WindowsSettingsStoreAdapter persists atomically and recovers from corrupt JSON', async () => {
    const configPath = 'C:\\Users\\Test\\AppData\\Roaming\\Dyad\\config.json';
    mocks.files.set(configPath, JSON.stringify({ theme: 'Dracula', volume: 0.7 }));

    const store = new WindowsSettingsStoreAdapter();
    await store.initializeAsync();
    expect(store.get('theme')).toBe('Dracula');
    expect(store.get('volume')).toBe(0.7);

    store.set('volume', 0.9);
    expect(mocks.fsMock.WriteTextAtomic).toHaveBeenCalled();
    expect(JSON.parse(mocks.files.get(configPath)!).volume).toBe(0.9);

    store.delete('theme');
    expect(store.get('theme')).toBeUndefined();

    // Corrupt JSON recovery
    mocks.files.set(configPath, '{not valid json');
    const store2 = new WindowsSettingsStoreAdapter();
    await store2.initializeAsync();
    expect(store2.getAll()).toEqual({});
  });

  it('WindowsLoggerAdapter forwards info/warn/error with caller metadata', () => {
    const logger = new WindowsLoggerAdapter();
    logger.info('Boot complete', 'AppComponent', 'ngOnInit');
    logger.warn('Slow disk', 'Indexer');
    logger.error(new Error('IO failed'), 'Read error', 'FileService', 'load');

    expect(mocks.loggerMock.Info).toHaveBeenCalledWith('Boot complete', 'AppComponent.ngOnInit');
    expect(mocks.loggerMock.Warn).toHaveBeenCalledWith('Slow disk', 'Indexer');
    expect(mocks.loggerMock.Error).toHaveBeenCalledWith(
      expect.stringContaining('Read error |'),
      'FileService.load'
    );
    expect(logger.getLogFilePath()).toContain('Dyad.log');
  });
});
