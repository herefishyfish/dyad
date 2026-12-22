import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { firstValueFrom, take } from 'rxjs';
import {
  DYAD_DISCORD_CLIENT_ID,
  DYAD_PIC_REMOVE,
  DYAD_PIC_SET,
  DYAD_TRANSITION_CROSSFADE,
  DYAD_TRANSITION_GAPLESS,
  PosixNativeDesktopShell,
  PosixNativeDiscordRpc,
  PosixNativeFileSystem,
  PosixNativeLogger,
  PosixRustAudioBridge,
  PosixRustDatabaseBridge,
  PosixRustImageBridge,
  PosixRustMetadataBridge,
  PosixShellEventHandler,
  PosixShellEventName,
} from '../linux';
import {
  DyadMacNativeHost,
  isMacOsNativeAvailable,
  MacOsAudioEngineAdapter,
  MacOsDatabaseAdapter,
  MacOsDesktopWindowAdapter,
  MacOsFileSystemAdapter,
  MacOsImageAdapter,
  MacOsLoggerAdapter,
  MacOsMetadataAdapter,
  MacOsPlatformInfoAdapter,
  MacOsSettingsStoreAdapter,
  MacOsSystemIntegrationAdapter,
  provideMacOsAdapters,
} from './index';
import {
  detectDesktopNativeBackend,
  provideDesktopAdapters,
} from '../../providers/desktop-adapters.providers';

function createMockMacNativeHost() {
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

  const audio: PosixRustAudioBridge & { setStatus: (patch: Partial<typeof audioStatus>) => void } = {
    setStatus: (patch) => {
      audioStatus = { ...audioStatus, ...patch };
    },
    play: vi.fn((filePath: string) => {
      audioStatus = {
        ...audioStatus,
        state: 'playing',
        isPlaying: true,
        isPaused: false,
        currentFile: filePath,
        positionSeconds: 1.0,
        durationSeconds: 312,
      };
    }),
    startPaused: vi.fn((filePath: string, startSeconds: number) => {
      audioStatus = {
        ...audioStatus,
        state: 'paused',
        isPlaying: false,
        isPaused: true,
        currentFile: filePath,
        positionSeconds: startSeconds,
        durationSeconds: 312,
      };
    }),
    pause: vi.fn(() => {
      audioStatus = { ...audioStatus, state: 'paused', isPlaying: false, isPaused: true };
    }),
    resume: vi.fn(() => {
      audioStatus = { ...audioStatus, state: 'playing', isPlaying: true, isPaused: false };
    }),
    stop: vi.fn(() => {
      audioStatus = {
        ...audioStatus,
        state: 'stopped',
        isPlaying: false,
        isPaused: true,
        positionSeconds: 0,
        durationSeconds: 0,
      };
    }),
    seek: vi.fn((s: number) => {
      audioStatus = { ...audioStatus, positionSeconds: s };
    }),
    setVolume: vi.fn(),
    setMute: vi.fn(),
    setPlaybackRate: vi.fn(),
    setTransitionMode: vi.fn(),
    preloadNext: vi.fn(),
    clearPreloaded: vi.fn(),
    setEqualizerEnabled: vi.fn(),
    setEqualizerGains: vi.fn(),
    getDevicesJson: vi.fn(() =>
      JSON.stringify([{ deviceId: 'coreaudio-builtin', label: 'MacBook Pro Speakers', isDefault: true }])
    ),
    setOutputDevice: vi.fn(),
    getStatusJson: vi.fn(() => JSON.stringify(audioStatus)),
    getSpectrum: vi.fn((len = 128) => {
      const arr = new Uint8Array(len);
      arr[0] = 240;
      arr[1] = 175;
      return arr;
    }),
  };

  const database: PosixRustDatabaseBridge = {
    open: vi.fn(),
    close: vi.fn(),
    exec: vi.fn(),
    runJson: vi.fn(() => JSON.stringify({ changes: 1, lastInsertRowid: 19 })),
    queryAllJson: vi.fn(() => JSON.stringify([{ TrackID: 19, TrackTitle: 'Us and Them' }])),
    queryGetJson: vi.fn((sql: string) =>
      sql.includes('MISSING') ? 'null' : JSON.stringify({ TrackID: 19, TrackTitle: 'Us and Them' })
    ),
    beginTx: vi.fn(),
    commitTx: vi.fn(),
    rollbackTx: vi.fn(),
  };

  const files = new Map<string, string>();
  const fileSystem: PosixNativeFileSystem = {
    getUserDataDir: vi.fn(() => '/Users/alex/Library/Application Support/Dyad'),
    getCacheDir: vi.fn(() => '/Users/alex/Library/Caches/Dyad'),
    getLogsDir: vi.fn(() => '/Users/alex/Library/Logs/Dyad'),
    getMusicDir: vi.fn(() => '/Users/alex/Music'),
    getAppBaseDir: vi.fn(() => '/Applications/Dyad.app/Contents/Resources'),
    exists: vi.fn((p: string) => files.has(p)),
    existsAsync: vi.fn(async (p: string) => files.has(p)),
    statJson: vi.fn((p: string) =>
      files.has(p)
        ? JSON.stringify({
            exists: true,
            size: files.get(p)!.length,
            createdTicks: 638600000000000000,
            modifiedTicks: 638600000000000000,
            isFile: true,
            isDirectory: false,
          })
        : JSON.stringify({ exists: false })
    ),
    ensureDir: vi.fn(),
    ensureDirAsync: vi.fn(async () => {}),
    getFilesInDirectory: vi.fn(() => ['/Users/alex/Music/track.m4a']),
    getFilesInDirectoryJsonAsync: vi.fn(async () =>
      JSON.stringify({ files: ['/Users/alex/Music/track.m4a'], errors: [] })
    ),
    getDirectoriesInDirectoryJsonAsync: vi.fn(async () =>
      JSON.stringify({ directories: ['/Users/alex/Music/Jazz'], errors: [] })
    ),
    walkDirectoryJsonAsync: vi.fn(async () =>
      JSON.stringify(['/Users/alex/Music/track.m4a', '/Users/alex/Music/Jazz/blue.flac'])
    ),
    readText: vi.fn((p: string) => files.get(p) ?? ''),
    readTextAsync: vi.fn(async (p: string) => files.get(p) ?? ''),
    readLinesAsync: vi.fn(async (p: string) => (files.get(p) ?? '').split('\n')),
    readBytes: vi.fn(() => new Uint8Array([10, 20, 30])),
    readBytesAsync: vi.fn(async () => new Uint8Array([10, 20, 30])),
    writeText: vi.fn((p: string, t: string) => {
      files.set(p, t);
    }),
    writeTextAtomic: vi.fn((p: string, t: string) => {
      files.set(p, t);
    }),
    writeBytes: vi.fn(),
    copyFile: vi.fn(),
    moveFile: vi.fn(),
    deleteFileIfExists: vi.fn((p: string) => {
      files.delete(p);
    }),
    deleteDirectoryRecursively: vi.fn(),
    moveFileToTrashAsync: vi.fn(async () => {}),
    openExternalUrlAsync: vi.fn(async () => {}),
    openPathAsync: vi.fn(async () => {}),
    showFileInDirectory: vi.fn(),
    showSelectFolderDialogAsync: vi.fn(async () => '/Users/alex/Music'),
    showSelectFileDialogAsync: vi.fn(async () => '/Users/alex/Music/artwork.png'),
    showSaveFileDialogAsync: vi.fn(async () => '/Users/alex/Music/export.m3u8'),
  };

  const metadata: PosixRustMetadataBridge = {
    readJson: vi.fn((filePath: string) =>
      JSON.stringify({
        path: filePath,
        title: 'Us and Them',
        album: 'The Dark Side of the Moon',
        artists: ['Pink Floyd'],
        albumArtists: ['Pink Floyd'],
        genres: ['Progressive Rock'],
        year: 1973,
        trackNumber: 7,
        trackCount: 10,
        discNumber: 1,
        discCount: 1,
        rating: 10,
        durationInMilliseconds: 469000,
        bitRate: 1411,
        sampleRate: 44100,
      })
    ),
    readPicture: vi.fn(() => new Uint8Array([0x89, 0x50, 0x4e, 0x47])),
    writeJson: vi.fn(),
  };

  const image: PosixRustImageBridge = {
    resizeBytesToJpegFile: vi.fn(),
    resizeFileToJpegFile: vi.fn(),
    extractAccentColor: vi.fn(() => '#007AFF'),
  };

  const listeners = new Map<PosixShellEventName, Set<PosixShellEventHandler>>();
  const emit = (event: PosixShellEventName, payload: unknown) => {
    for (const fn of listeners.get(event) ?? []) {
      fn(payload);
    }
  };

  const shell: PosixNativeDesktopShell & { emit: typeof emit } = {
    isAttached: true,
    emit,
    addListener: vi.fn((event, handler) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(handler);
    }),
    removeListener: vi.fn((event, handler) => {
      listeners.get(event)?.delete(handler);
    }),
    attach: vi.fn(() => true),
    getScaleFactor: vi.fn(() => 2),
    setTitleBarMode: vi.fn(),
    setDragRectanglesJson: vi.fn(),
    beginDragMove: vi.fn(),
    minimize: vi.fn(),
    isMaximized: vi.fn(() => false),
    isFullScreen: vi.fn(() => false),
    toggleMaximize: vi.fn(),
    hide: vi.fn(),
    showAndActivate: vi.fn(),
    close: vi.fn(),
    confirmClose: vi.fn(),
    setAlwaysOnTop: vi.fn(),
    setPlayerMode: vi.fn(),
    getWindowBoundsJson: vi.fn(() =>
      JSON.stringify({ x: 80, y: 90, width: 1000, height: 650, isMaximized: false })
    ),
    setWindowBounds: vi.fn(),
    setMediaMetadata: vi.fn(),
    clearMediaMetadata: vi.fn(),
    setMediaPlaybackState: vi.fn(),
    setTrayMenuLabels: vi.fn(),
    setTrayVisible: vi.fn(),
    updateTrayIcon: vi.fn(),
    updateTaskbarControls: vi.fn(),
    shouldUseDarkColors: vi.fn(() => true),
    getSystemAccentColor: vi.fn(() => '#007AFF'),
    initializeSingleInstance: vi.fn(() => true),
    consumeInitialFilesJson: vi.fn(() => JSON.stringify(['/Users/alex/Music/open.m4a'])),
  };

  const discordRpc: PosixNativeDiscordRpc = {
    isConnected: false,
    connectAsync: vi.fn(async () => true),
    setActivityAsync: vi.fn(async () => true),
    clearActivityAsync: vi.fn(async () => true),
    disconnect: vi.fn(),
  };

  const logger: PosixNativeLogger = {
    getLogFilePath: vi.fn(() => '/Users/alex/Library/Logs/Dyad/Dyad.log'),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };

  const host: DyadMacNativeHost = {
    toolkit: 'appkit',
    core: {
      getVersion: vi.fn(() => '0.1.0'),
      getLastError: vi.fn(() => ''),
    },
    audio,
    database,
    metadata,
    image,
    shell,
    fileSystem,
    discordRpc,
    logger,
    platformInfo: {
      getRuntimeSummary: vi.fn(() => 'AppKit · @nativescript/macos · macOS 15.2 (arm64)'),
      getOsVersion: vi.fn(() => 'macOS 15.2.0'),
      getArch: vi.fn(() => 'arm64'),
    },
  };

  return { host, audio, database, fileSystem, files, metadata, image, shell, discordRpc, logger };
}

describe('macOS native adapters (@nativescript/macos + AppKit + libdyad_core.dylib)', () => {
  const globalAny = globalThis as unknown as {
    DyadMacNative?: DyadMacNativeHost;
    DyadLinuxNative?: unknown;
    Dyad?: unknown;
  };
  let mocks: ReturnType<typeof createMockMacNativeHost>;

  beforeEach(() => {
    delete globalAny.Dyad;
    delete globalAny.DyadLinuxNative;
    mocks = createMockMacNativeHost();
    globalAny.DyadMacNative = mocks.host;
  });

  afterEach(() => {
    delete globalAny.DyadMacNative;
    delete globalAny.DyadLinuxNative;
    delete globalAny.Dyad;
    vi.restoreAllMocks();
  });

  it('detects macOS native availability, runtime info, and routes provideDesktopAdapters()', () => {
    expect(isMacOsNativeAvailable()).toBe(true);
    expect(detectDesktopNativeBackend()).toBe('macos');

    const info = new MacOsPlatformInfoAdapter().getRuntimeInfo();
    expect(info.platform).toBe('macos');
    expect(info.nativeBridgeReady).toBe(true);
    expect(info.runtimeLabel).toContain('AppKit');
    expect(info.runtimeLabel).toContain('rust-core 0.1.0');

    expect(provideMacOsAdapters()).toBeTruthy();
    expect(provideDesktopAdapters()).toBeTruthy();

    delete globalAny.DyadMacNative;
    expect(isMacOsNativeAvailable()).toBe(false);
    expect(detectDesktopNativeBackend()).toBe('fallback');
  });

  it('MacOsAudioEngineAdapter drives CoreAudio Rust engine, transitions, EQ, devices, and spectrum', async () => {
    const adapter = new MacOsAudioEngineAdapter({ pollIntervalMs: 5000 });
    const preloaded: string[] = [];
    let finishedCount = 0;

    adapter.playingPreloadedTrack$.subscribe((f) => preloaded.push(f));
    adapter.playbackFinished$.subscribe(() => finishedCount++);

    await adapter.playAsync('/Users/alex/Music/us-and-them.flac', 0.95);
    expect(mocks.audio.play).toHaveBeenCalledWith('/Users/alex/Music/us-and-them.flac', 0.95);
    expect(adapter.positionSeconds).toBe(1);
    expect(adapter.durationSeconds).toBe(312);
    expect(adapter.isPaused).toBe(false);

    adapter.setTransitionMode('gapless', 0);
    adapter.setTransitionMode('crossfade', 5);
    expect(mocks.audio.setTransitionMode).toHaveBeenNthCalledWith(1, DYAD_TRANSITION_GAPLESS, 0);
    expect(mocks.audio.setTransitionMode).toHaveBeenNthCalledWith(2, DYAD_TRANSITION_CROSSFADE, 5);

    mocks.audio.setStatus({
      preloadedStartedSeq: 1,
      preloadedStartedFile: '/Users/alex/Music/any-colour.flac',
    });
    adapter.pollStatusNow();
    expect(preloaded).toEqual(['/Users/alex/Music/any-colour.flac']);

    mocks.audio.setStatus({ endedSeq: 1, isPlaying: false, isPaused: true, state: 'stopped' });
    adapter.pollStatusNow();
    expect(finishedCount).toBe(1);

    expect(await adapter.getOutputDevicesAsync()).toEqual([
      { deviceId: 'coreaudio-builtin', label: 'MacBook Pro Speakers', isDefault: true },
    ]);
    const spectrum = adapter.getFrequencyData();
    expect(spectrum.length).toBe(128);
    expect(spectrum[0]).toBe(240);

    adapter.dispose();
  });

  it('MacOsDatabaseAdapter handles SQLite queries and transaction rollback', () => {
    const db = new MacOsDatabaseAdapter();
    db.open('/Users/alex/Library/Application Support/Dyad/Dyad.db');
    const res = db.prepare('INSERT INTO Track VALUES (?)').run('Us and Them');
    expect(res).toEqual({ changes: 1, lastInsertRowid: 19 });
    expect(db.prepare('SELECT * FROM Track WHERE TrackID = ?').get<{ TrackTitle: string }>(19)?.TrackTitle).toBe('Us and Them');
    expect(db.prepare('SELECT * FROM MISSING').get()).toBeUndefined();

    expect(() =>
      db.transaction(() => {
        throw new Error('rollback test');
      })
    ).toThrow('rollback test');
    expect(mocks.database.beginTx).toHaveBeenCalledTimes(1);
    expect(mocks.database.rollbackTx).toHaveBeenCalledTimes(1);
  });

  it('MacOsFileSystemAdapter, MacOsMetadataAdapter, and MacOsImageAdapter work over macOS POSIX paths', async () => {
    const fs = new MacOsFileSystemAdapter();
    expect(fs.pathSeparator).toBe('/');
    expect(fs.combinePath(['/Users/alex/Music', 'Pink Floyd', 'us.flac'])).toBe('/Users/alex/Music/Pink Floyd/us.flac');
    fs.writeText('/Users/alex/Music/test.m3u', '#EXTM3U');
    expect(fs.stat('/Users/alex/Music/test.m3u').isFile).toBe(true);
    expect((await fs.walkDirectoryAsync('/Users/alex/Music', ['.m4a', '.flac'])).filePaths).toHaveLength(2);

    const meta = new MacOsMetadataAdapter();
    const tags = await meta.readMetadataAsync('/Users/alex/Music/us.flac');
    expect(tags.title).toBe('Us and Them');
    expect(tags.picture).toEqual(new Uint8Array([0x89, 0x50, 0x4e, 0x47]));

    const art = new Uint8Array([5, 6, 7]);
    await meta.writeMetadataAsync('/Users/alex/Music/us.flac', { rating: 10, picture: art });
    expect(mocks.metadata.writeJson).toHaveBeenLastCalledWith(
      '/Users/alex/Music/us.flac',
      JSON.stringify({ rating: 10 }),
      DYAD_PIC_SET,
      art
    );
    await meta.writeMetadataAsync('/Users/alex/Music/us.flac', { picture: null });
    expect(mocks.metadata.writeJson).toHaveBeenLastCalledWith('/Users/alex/Music/us.flac', '{}', DYAD_PIC_REMOVE, null);

    const img = new MacOsImageAdapter();
    await img.resizeFileToJpegFileAsync('/Users/alex/cover.png', '/Users/alex/Library/Caches/Dyad/c.jpg', 360, 80);
    expect(mocks.image.resizeFileToJpegFile).toHaveBeenCalledWith(
      '/Users/alex/cover.png',
      '/Users/alex/Library/Caches/Dyad/c.jpg',
      360,
      80
    );
    expect(await img.extractAccentColorAsync('/Users/alex/Library/Caches/Dyad/c.jpg')).toBe('#007aff');
  });

  it('MacOsDesktopWindowAdapter manages AppKit NSWindow modes, full-size content view, and always-on-top', async () => {
    const win = new MacOsDesktopWindowAdapter();
    expect(win.attach({ kind: 'NSWindow' })).toBe(true);
    expect(win.getWindowSize()).toEqual({ width: 1000, height: 650 });

    const boundsP = firstValueFrom(win.boundsChanged$.pipe(take(1)));
    const closeP = firstValueFrom(win.beforeClose$.pipe(take(1)));

    mocks.shell.emit('boundsChanged', JSON.stringify({ x: 120, y: 140, width: 1120, height: 720, isMaximized: false }));
    mocks.shell.emit('beforeClose', '{}');

    expect(await boundsP).toEqual({ x: 120, y: 140, width: 1120, height: 720, isMaximized: false });
    await closeP;

    win.setPlayerMode('cover', { x: 80, y: 90, width: 350, height: 430, isMaximized: false }, true);
    expect(mocks.shell.setPlayerMode).toHaveBeenCalledWith(
      'cover',
      JSON.stringify({ x: 80, y: 90, width: 350, height: 430, isMaximized: false }),
      true,
      false
    );

    win.setAlwaysOnTop(true);
    expect(mocks.shell.setAlwaysOnTop).toHaveBeenCalledWith(true);

    win.beginDragMove();
    expect(mocks.shell.beginDragMove).toHaveBeenCalled();
    win.dispose();
  });

  it('MacOsSystemIntegrationAdapter wires macOS paths, NSAppearance, NowPlaying, NSStatusBar, Finder, and Discord', async () => {
    const sys = new MacOsSystemIntegrationAdapter();
    expect(sys.getApplicationDataDirectory()).toBe('/Users/alex/Library/Application Support/Dyad');
    expect(sys.getMusicDirectory()).toBe('/Users/alex/Music');
    expect(sys.getBundledAssetsDirectory()).toBe('/Applications/Dyad.app/Contents/Resources/app/assets');
    expect(sys.getPlatformInfo()).toEqual({ os: 'macos', version: 'macOS 15.2.0', arch: 'arm64' });
    expect(sys.shouldUseDarkColors()).toBe(true);
    expect(sys.getSystemAccentColor()).toBe('#007aff');
    expect(sys.consumeInitialFiles()).toEqual(['/Users/alex/Music/open.m4a']);
    expect(await sys.showSaveFileDialogAsync('Export playlist', '/Users/alex/Music/export.m3u8', ['.m3u8'])).toBe(
      '/Users/alex/Music/export.m3u8'
    );

    const themeP = firstValueFrom(sys.nativeThemeUpdated$.pipe(take(1)));
    const accentP = firstValueFrom(sys.accentColorChanged$.pipe(take(1)));
    const mediaP = firstValueFrom(sys.mediaCommand$.pipe(take(1)));

    mocks.shell.emit('systemThemeChanged', JSON.stringify({ isDark: false, accentHex: '#FF2D55' }));
    mocks.shell.emit('mediaCommand', 'next');

    expect(await themeP).toBe(false);
    expect(await accentP).toBe('#ff2d55');
    expect(await mediaP).toBe('next');

    sys.showFileInDirectory('/Users/alex/Music/us.flac');
    expect(mocks.fileSystem.showFileInDirectory).toHaveBeenCalledWith('/Users/alex/Music/us.flac');

    await sys.moveFileToTrashAsync('/Users/alex/Music/old.mp3');
    expect(mocks.fileSystem.moveFileToTrashAsync).toHaveBeenCalledWith('/Users/alex/Music/old.mp3');

    sys.setMediaMetadata({ title: 'Us and Them', artist: 'Pink Floyd', album: 'DSOTM' });
    sys.setMediaPlaybackState('playing', 42, 469, 1);
    expect(mocks.shell.setMediaMetadata).toHaveBeenCalledWith('Us and Them', 'Pink Floyd', 'DSOTM', null);
    expect(mocks.shell.setMediaPlaybackState).toHaveBeenCalledWith('playing', 42, 469, 1);

    sys.setTrayVisible(true, false);
    expect(mocks.shell.setTrayVisible).toHaveBeenCalledWith(true, 'Dyad', false);

    sys.setDiscordPresence({
      details: 'Us and Them',
      state: 'Pink Floyd',
      largeImageKey: 'icon',
      largeImageText: 'Dyad',
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(mocks.discordRpc.connectAsync).toHaveBeenCalledWith(DYAD_DISCORD_CLIENT_ID);
    expect(mocks.discordRpc.setActivityAsync).toHaveBeenCalled();

    sys.dispose();
  });

  it('MacOsSettingsStoreAdapter persists atomic config.json and MacOsLoggerAdapter logs to ~/Library/Logs/Dyad', async () => {
    const configPath = '/Users/alex/Library/Application Support/Dyad/config.json';
    mocks.files.set(configPath, JSON.stringify({ theme: 'Graphite', volume: 0.8 }));

    const store = new MacOsSettingsStoreAdapter();
    await store.initializeAsync();
    expect(store.get('theme')).toBe('Graphite');

    store.set('volume', 0.5);
    expect(mocks.fileSystem.writeTextAtomic).toHaveBeenCalledWith(configPath, expect.stringContaining('"volume": 0.5'));

    store.delete('theme');
    expect(store.get('theme')).toBeUndefined();

    const logger = new MacOsLoggerAdapter();
    logger.info('AppKit attached', 'Shell', 'attach');
    logger.error(new Error('CoreAudio stream reset'), 'Device changed', 'Audio');
    expect(mocks.logger.info).toHaveBeenCalledWith('AppKit attached', 'Shell.attach');
    expect(mocks.logger.error).toHaveBeenCalledWith(expect.stringContaining('Device changed |'), 'Audio');
    expect(logger.getLogFilePath()).toBe('/Users/alex/Library/Logs/Dyad/Dyad.log');
  });
});
