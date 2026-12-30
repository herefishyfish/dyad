import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { firstValueFrom, take } from 'rxjs';

vi.mock('@nativescript/core', () => ({
  File: { exists: () => false, fromPath: () => ({}) },
  Folder: { exists: () => false, fromPath: () => ({ getEntitiesSync: () => [] }) },
  knownFolders: { currentApp: () => ({ path: '/opt/dyad' }) },
}));

import {
  bootstrapLinuxMasonV2,
  bootstrapLinuxNativeHost,
  MasonV2LinuxBridge,
} from './linux-native-bootstrap';
import {
  DYAD_DISCORD_CLIENT_ID,
  DYAD_PIC_REMOVE,
  DYAD_PIC_SET,
  DYAD_TRANSITION_CROSSFADE,
  DYAD_TRANSITION_GAPLESS,
  DYAD_TRANSITION_NONE,
  DyadLinuxNativeHost,
  isLinuxNativeAvailable,
  LinuxAudioEngineAdapter,
  LinuxDatabaseAdapter,
  LinuxDesktopWindowAdapter,
  LinuxFileSystemAdapter,
  LinuxImageAdapter,
  LinuxLoggerAdapter,
  LinuxMetadataAdapter,
  LinuxPlatformInfoAdapter,
  LinuxSettingsStoreAdapter,
  LinuxSystemIntegrationAdapter,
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
  provideLinuxAdapters,
} from './index';
import {
  detectDesktopNativeBackend,
  provideDesktopAdapters,
} from '../../providers/desktop-adapters.providers';

function createMockLinuxNativeHost() {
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
        positionSeconds: 0.5,
        durationSeconds: 245,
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
        durationSeconds: 245,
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
      JSON.stringify([{ deviceId: 'pipewire-default', label: 'PipeWire Output', isDefault: true }])
    ),
    setOutputDevice: vi.fn(),
    getStatusJson: vi.fn(() => JSON.stringify(audioStatus)),
    getSpectrum: vi.fn((len = 128) => {
      const arr = new Uint8Array(len);
      arr[0] = 210;
      arr[1] = 140;
      return arr;
    }),
  };

  const database: PosixRustDatabaseBridge = {
    open: vi.fn(),
    close: vi.fn(),
    exec: vi.fn(),
    runJson: vi.fn(() => JSON.stringify({ changes: 1, lastInsertRowid: 7 })),
    queryAllJson: vi.fn(() => JSON.stringify([{ TrackID: 7, TrackTitle: 'Breathe' }])),
    queryGetJson: vi.fn((sql: string) =>
      sql.includes('MISSING') ? 'null' : JSON.stringify({ TrackID: 7, TrackTitle: 'Breathe' })
    ),
    beginTx: vi.fn(),
    commitTx: vi.fn(),
    rollbackTx: vi.fn(),
  };

  const files = new Map<string, string>();
  const fileSystem: PosixNativeFileSystem = {
    getUserDataDir: vi.fn(() => '/home/alice/.config/Dyad'),
    getCacheDir: vi.fn(() => '/home/alice/.cache/Dyad'),
    getLogsDir: vi.fn(() => '/home/alice/.config/Dyad/logs'),
    getMusicDir: vi.fn(() => '/home/alice/Music'),
    getAppBaseDir: vi.fn(() => '/opt/dyad'),
    exists: vi.fn((p: string) => files.has(p)),
    existsAsync: vi.fn(async (p: string) => files.has(p)),
    statJson: vi.fn((p: string) =>
      files.has(p)
        ? JSON.stringify({
            exists: true,
            size: files.get(p)!.length,
            createdTicks: 638500000000000000,
            modifiedTicks: 638500000000000000,
            isFile: true,
            isDirectory: false,
          })
        : JSON.stringify({ exists: false })
    ),
    ensureDir: vi.fn(),
    ensureDirAsync: vi.fn(async () => {}),
    getFilesInDirectory: vi.fn(() => ['/home/alice/Music/a.flac']),
    getFilesInDirectoryJsonAsync: vi.fn(async () =>
      JSON.stringify({ files: ['/home/alice/Music/a.flac'], errors: ['EACCES'] })
    ),
    getDirectoriesInDirectoryJsonAsync: vi.fn(async () =>
      JSON.stringify({ directories: ['/home/alice/Music/Rock'], errors: [] })
    ),
    walkDirectoryJsonAsync: vi.fn(async () =>
      JSON.stringify(['/home/alice/Music/a.flac', '/home/alice/Music/Rock/b.opus'])
    ),
    readText: vi.fn((p: string) => files.get(p) ?? ''),
    readTextAsync: vi.fn(async (p: string) => files.get(p) ?? ''),
    readLinesAsync: vi.fn(async (p: string) => (files.get(p) ?? '').split('\n')),
    readBytes: vi.fn(() => new Uint8Array([9, 8, 7])),
    readBytesAsync: vi.fn(async () => new Uint8Array([9, 8, 7])),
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
    showSelectFolderDialogAsync: vi.fn(async () => '/home/alice/Music'),
    showSelectFileDialogAsync: vi.fn(async () => '/home/alice/Music/cover.jpg'),
    showSaveFileDialogAsync: vi.fn(async () => '/home/alice/Music/favorites.m3u8'),
  };

  const metadata: PosixRustMetadataBridge = {
    readJson: vi.fn((filePath: string) =>
      JSON.stringify({
        path: filePath,
        title: 'Breathe',
        album: 'The Dark Side of the Moon',
        artists: ['Pink Floyd'],
        albumArtists: ['Pink Floyd'],
        genres: ['Rock'],
        year: 1973,
        trackNumber: 2,
        trackCount: 10,
        discNumber: 1,
        discCount: 1,
        rating: 8,
        durationInMilliseconds: 163000,
        bitRate: 980,
        sampleRate: 44100,
      })
    ),
    readPicture: vi.fn(() => new Uint8Array([0xff, 0xd8, 0xff, 0xe0])),
    writeJson: vi.fn(),
  };

  const image: PosixRustImageBridge = {
    resizeBytesToJpegFile: vi.fn(),
    resizeFileToJpegFile: vi.fn(),
    extractAccentColor: vi.fn(() => '#1D7DD4'),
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
      JSON.stringify({ x: 0, y: 0, width: 1000, height: 650, isMaximized: false })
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
    getSystemAccentColor: vi.fn(() => '#3584E4'),
    initializeSingleInstance: vi.fn(() => true),
    consumeInitialFilesJson: vi.fn(() => JSON.stringify(['/home/alice/Music/launch.opus'])),
  };

  const discordRpc: PosixNativeDiscordRpc = {
    isConnected: false,
    connectAsync: vi.fn(async () => true),
    setActivityAsync: vi.fn(async () => true),
    clearActivityAsync: vi.fn(async () => true),
    disconnect: vi.fn(),
  };

  const logger: PosixNativeLogger = {
    getLogFilePath: vi.fn(() => '/home/alice/.config/Dyad/logs/Dyad.log'),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };

  const host: DyadLinuxNativeHost = {
    toolkit: 'gtk4',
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
      getRuntimeSummary: vi.fn(() => 'GTK 4.14 · @nativescript/linux (x86_64)'),
      getOsVersion: vi.fn(() => 'Ubuntu 24.04'),
      getArch: vi.fn(() => 'x64'),
    },
  };

  return { host, audio, database, fileSystem, files, metadata, image, shell, discordRpc, logger };
}

describe('Linux native adapters (@nativescript/linux + GTK4 + libdyad_core.so)', () => {
  const globalAny = globalThis as unknown as {
    DyadLinuxNative?: DyadLinuxNativeHost;
    DyadMacNative?: unknown;
    Dyad?: unknown;
  };
  let mocks: ReturnType<typeof createMockLinuxNativeHost>;

  beforeEach(() => {
    delete globalAny.Dyad;
    delete globalAny.DyadMacNative;
    mocks = createMockLinuxNativeHost();
    globalAny.DyadLinuxNative = mocks.host;
  });

  afterEach(() => {
    delete globalAny.DyadLinuxNative;
    delete globalAny.DyadMacNative;
    delete globalAny.Dyad;
    vi.restoreAllMocks();
  });

  it('detects Linux native availability, platform info, and routes provideDesktopAdapters()', () => {
    expect(isLinuxNativeAvailable()).toBe(true);
    expect(detectDesktopNativeBackend()).toBe('linux');

    const info = new LinuxPlatformInfoAdapter().getRuntimeInfo();
    expect(info.platform).toBe('linux');
    expect(info.nativeBridgeReady).toBe(true);
    expect(info.runtimeLabel).toContain('GTK 4.14');
    expect(info.runtimeLabel).toContain('rust-core 0.1.0');

    expect(provideLinuxAdapters()).toBeTruthy();
    expect(provideDesktopAdapters()).toBeTruthy();

    delete globalAny.DyadLinuxNative;
    expect(isLinuxNativeAvailable()).toBe(false);
    expect(detectDesktopNativeBackend()).toBe('fallback');
  });

  it('LinuxAudioEngineAdapter dispatches Rust C-ABI calls, transition codes, EQ, devices, and FFT', async () => {
    const adapter = new LinuxAudioEngineAdapter({ pollIntervalMs: 5000 });
    const preloaded: string[] = [];
    const failed: { filePath: string; error: string }[] = [];
    let finishedCount = 0;

    adapter.playingPreloadedTrack$.subscribe((f) => preloaded.push(f));
    adapter.playbackFailed$.subscribe((e) => failed.push(e));
    adapter.playbackFinished$.subscribe(() => finishedCount++);

    await adapter.playAsync('/home/alice/Music/track1.flac', 0.9);
    expect(mocks.audio.play).toHaveBeenCalledWith('/home/alice/Music/track1.flac', 0.9);
    expect(adapter.positionSeconds).toBeCloseTo(0.5);
    expect(adapter.durationSeconds).toBe(245);
    expect(adapter.isPaused).toBe(false);

    adapter.setTransitionMode('none', 0);
    adapter.setTransitionMode('gapless', 0);
    adapter.setTransitionMode('crossfade', 3.5);
    expect(mocks.audio.setTransitionMode).toHaveBeenNthCalledWith(1, DYAD_TRANSITION_NONE, 0);
    expect(mocks.audio.setTransitionMode).toHaveBeenNthCalledWith(2, DYAD_TRANSITION_GAPLESS, 0);
    expect(mocks.audio.setTransitionMode).toHaveBeenNthCalledWith(3, DYAD_TRANSITION_CROSSFADE, 3.5);

    mocks.audio.setStatus({
      preloadedStartedSeq: 1,
      preloadedStartedFile: '/home/alice/Music/track2.flac',
      currentFile: '/home/alice/Music/track2.flac',
    });
    adapter.pollStatusNow();
    expect(preloaded).toEqual(['/home/alice/Music/track2.flac']);

    mocks.audio.setStatus({
      errorSeq: 1,
      lastError: '/home/alice/Music/bad.opus|decoder error',
    });
    adapter.pollStatusNow();
    expect(failed).toEqual([{ filePath: '/home/alice/Music/bad.opus', error: 'decoder error' }]);

    mocks.audio.setStatus({ endedSeq: 1, isPlaying: false, isPaused: true, state: 'stopped' });
    adapter.pollStatusNow();
    expect(finishedCount).toBe(1);

    adapter.setEqualizerEnabled(true);
    adapter.setEqualizerGains([3, 2, 1, 0, 0, 0, 0, 1, 2, 3]);
    expect(await adapter.getOutputDevicesAsync()).toEqual([
      { deviceId: 'pipewire-default', label: 'PipeWire Output', isDefault: true },
    ]);

    const spectrum = adapter.getFrequencyData();
    expect(spectrum).toBeInstanceOf(Uint8Array);
    expect(spectrum.length).toBe(128);
    expect(spectrum[0]).toBe(210);

    adapter.dispose();
  });

  it('LinuxDatabaseAdapter handles SQLite prepare/run/get/all, named params, and tx rollback', () => {
    const db = new LinuxDatabaseAdapter();
    db.open('/home/alice/.config/Dyad/Dyad.db');
    db.exec('PRAGMA journal_mode = WAL;');

    const res = db.prepare('INSERT INTO Track VALUES (?, ?)').run('Breathe', 8);
    expect(res).toEqual({ changes: 1, lastInsertRowid: 7 });
    expect(mocks.database.runJson).toHaveBeenCalledWith('INSERT INTO Track VALUES (?, ?)', '["Breathe",8]');

    db.prepare('UPDATE Track SET Rating = $r').run({ r: 10 });
    expect(mocks.database.runJson).toHaveBeenLastCalledWith('UPDATE Track SET Rating = $r', '{"r":10}');

    expect(db.prepare('SELECT * FROM Track WHERE TrackID = ?').get<{ TrackTitle: string }>(7)?.TrackTitle).toBe('Breathe');
    expect(db.prepare('SELECT * FROM MISSING').get()).toBeUndefined();
    expect(db.query('SELECT * FROM Track')).toHaveLength(1);

    expect(db.transaction(() => 'committed')).toBe('committed');
    expect(mocks.database.beginTx).toHaveBeenCalledTimes(1);
    expect(mocks.database.commitTx).toHaveBeenCalledTimes(1);

    expect(() =>
      db.transaction(() => {
        throw new Error('constraint failed');
      })
    ).toThrow('constraint failed');
    expect(mocks.database.rollbackTx).toHaveBeenCalledTimes(1);
  });

  it('LinuxFileSystemAdapter handles POSIX path operations, stat, walk, and IO', async () => {
    const fs = new LinuxFileSystemAdapter();
    expect(fs.pathSeparator).toBe('/');
    expect(fs.combinePath(['/home/alice', 'Music/', 'album/song.flac'])).toBe('/home/alice/Music/album/song.flac');
    expect(fs.getDirectoryPath('/home/alice/Music/song.flac')).toBe('/home/alice/Music');
    expect(fs.getFileName('/home/alice/Music/song.flac')).toBe('song.flac');
    expect(fs.getFileNameWithoutExtension('/home/alice/Music/song.flac')).toBe('song');
    expect(fs.getFileExtension('/home/alice/Music/song.flac')).toBe('.flac');
    expect(fs.isAbsolutePath('/home/alice')).toBe(true);
    expect(fs.isAbsolutePath('relative/song.mp3')).toBe(false);
    expect(fs.resolvePath('/home/alice/Music', '../Videos/clip.mp4')).toBe('/home/alice/Videos/clip.mp4');
    expect(fs.getRelativePath('/home/alice/Music', '/home/alice/Music/Rock/song.flac')).toBe('Rock/song.flac');

    fs.writeText('/home/alice/Music/list.m3u', '#EXTM3U\na.flac');
    expect(fs.exists('/home/alice/Music/list.m3u')).toBe(true);
    expect(fs.stat('/home/alice/Music/list.m3u').isFile).toBe(true);
    expect(fs.stat('/home/alice/Music/missing.flac').isFile).toBe(false);

    const errs: Error[] = [];
    expect(await fs.getFilesInDirectoryAsync('/home/alice/Music', true, errs)).toEqual(['/home/alice/Music/a.flac']);
    expect(errs).toHaveLength(1);
    expect((await fs.walkDirectoryAsync('/home/alice/Music', ['.flac', '.opus'])).filePaths).toEqual([
      '/home/alice/Music/a.flac',
      '/home/alice/Music/Rock/b.opus',
    ]);
    expect(await fs.readBytesAsync('/home/alice/Music/a.flac')).toEqual(new Uint8Array([9, 8, 7]));
  });

  it('LinuxMetadataAdapter and LinuxImageAdapter dispatch Lofty tags, binary cover art, and accent color', async () => {
    const meta = new LinuxMetadataAdapter();
    const withArt = await meta.readMetadataAsync('/home/alice/Music/breathe.flac');
    expect(withArt.title).toBe('Breathe');
    expect(withArt.picture).toEqual(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]));

    const noArt = await meta.readMetadataAsync('/home/alice/Music/breathe.flac', { skipPicture: true });
    expect(noArt.picture).toBeUndefined();

    const cover = new Uint8Array([1, 2, 3]);
    await meta.writeMetadataAsync('/home/alice/Music/breathe.flac', { title: 'Breathe (Live)', picture: cover });
    expect(mocks.metadata.writeJson).toHaveBeenLastCalledWith(
      '/home/alice/Music/breathe.flac',
      JSON.stringify({ title: 'Breathe (Live)' }),
      DYAD_PIC_SET,
      cover
    );

    await meta.writeMetadataAsync('/home/alice/Music/breathe.flac', { picture: null });
    expect(mocks.metadata.writeJson).toHaveBeenLastCalledWith(
      '/home/alice/Music/breathe.flac',
      '{}',
      DYAD_PIC_REMOVE,
      null
    );

    const img = new LinuxImageAdapter();
    await img.resizeToJpegFileAsync(cover, '/home/alice/.cache/Dyad/c.jpg', 360, 85);
    expect(mocks.image.resizeBytesToJpegFile).toHaveBeenCalledWith(cover, '/home/alice/.cache/Dyad/c.jpg', 360, 85);
    expect(await img.extractAccentColorAsync('/home/alice/.cache/Dyad/c.jpg')).toBe('#1d7dd4');
  });

  it('LinuxDesktopWindowAdapter manages GTK4 Full (1000x650) vs Cover (350x430) modes, CSD, and signals', async () => {
    const win = new LinuxDesktopWindowAdapter();
    expect(win.attach({ kind: 'GtkWindow' })).toBe(true);
    expect(win.getWindowSize()).toEqual({ width: 1000, height: 650 });

    const boundsP = firstValueFrom(win.boundsChanged$.pipe(take(1)));
    const closeP = firstValueFrom(win.beforeClose$.pipe(take(1)));
    const fsP = firstValueFrom(win.isFullScreen$.pipe(take(1)));

    mocks.shell.emit('boundsChanged', JSON.stringify({ x: 0, y: 0, width: 1200, height: 750, isMaximized: true }));
    mocks.shell.emit('beforeClose', '{}');
    mocks.shell.emit('fullScreenChanged', 'true');

    expect(await boundsP).toEqual({ x: 0, y: 0, width: 1200, height: 750, isMaximized: true });
    await closeP;
    expect(typeof (await fsP)).toBe('boolean');

    win.setUseSystemTitleBar(false);
    expect(mocks.shell.setTitleBarMode).toHaveBeenCalledWith(false);

    win.setPlayerMode('cover', { x: 10, y: 20, width: 0, height: 0, isMaximized: true }, true);
    expect(mocks.shell.setPlayerMode).toHaveBeenCalledWith(
      'cover',
      JSON.stringify({ x: 10, y: 20, width: 350, height: 430, isMaximized: false }),
      true,
      false
    );

    win.confirmClose();
    expect(mocks.shell.confirmClose).toHaveBeenCalled();
    win.dispose();
  });

  it('LinuxSystemIntegrationAdapter wires XDG paths, Portal theme, MPRIS2, StatusNotifierItem tray, and Discord IPC', async () => {
    const sys = new LinuxSystemIntegrationAdapter();
    expect(sys.getApplicationDataDirectory()).toBe('/home/alice/.config/Dyad');
    expect(sys.getMusicDirectory()).toBe('/home/alice/Music');
    expect(sys.getBundledAssetsDirectory()).toBe('/opt/dyad/app/assets');
    expect(sys.getPlatformInfo()).toEqual({ os: 'linux', version: 'Ubuntu 24.04', arch: 'x64' });
    expect(sys.shouldUseDarkColors()).toBe(true);
    expect(sys.getSystemAccentColor()).toBe('#3584e4');
    expect(sys.consumeInitialFiles()).toEqual(['/home/alice/Music/launch.opus']);
    expect(await sys.showSelectFolderDialogAsync('Add music folder')).toBe('/home/alice/Music');

    const themeP = firstValueFrom(sys.nativeThemeUpdated$.pipe(take(1)));
    const accentP = firstValueFrom(sys.accentColorChanged$.pipe(take(1)));
    const mediaP = firstValueFrom(sys.mediaCommand$.pipe(take(1)));
    const trayShowP = firstValueFrom(sys.trayShowRequested$.pipe(take(1)));

    mocks.shell.emit('systemThemeChanged', JSON.stringify({ isDark: false, accentHex: '#E95420' }));
    mocks.shell.emit('mediaCommand', 'togglePlayPause');
    mocks.shell.emit('trayShowRequested', '{}');

    expect(await themeP).toBe(false);
    expect(await accentP).toBe('#e95420');
    expect(await mediaP).toBe('togglePlayPause');
    await trayShowP;

    sys.setMediaMetadata({ title: 'Breathe', artist: 'Pink Floyd', album: 'DSOTM', artworkPath: '/tmp/cover.jpg' });
    sys.setMediaPlaybackState('playing', 12, 163, 1);
    expect(mocks.shell.setMediaMetadata).toHaveBeenCalledWith('Breathe', 'Pink Floyd', 'DSOTM', '/tmp/cover.jpg');
    expect(mocks.shell.setMediaPlaybackState).toHaveBeenCalledWith('playing', 12, 163, 1);

    sys.setTrayVisible(true, true);
    expect(mocks.shell.setTrayVisible).toHaveBeenCalledWith(true, 'Dyad', true);

    sys.setDiscordPresence({
      details: 'Breathe',
      state: 'Pink Floyd',
      largeImageKey: 'icon',
      largeImageText: 'Dyad',
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(mocks.discordRpc.connectAsync).toHaveBeenCalledWith(DYAD_DISCORD_CLIENT_ID);
    expect(mocks.discordRpc.setActivityAsync).toHaveBeenCalled();

    sys.dispose();
  });

  it('LinuxSettingsStoreAdapter writes atomic XDG config.json and LinuxLoggerAdapter formats entries', async () => {
    const configPath = '/home/alice/.config/Dyad/config.json';
    mocks.files.set(configPath, JSON.stringify({ theme: 'Adwaita', volume: 0.65 }));

    const store = new LinuxSettingsStoreAdapter();
    await store.initializeAsync();
    expect(store.get('theme')).toBe('Adwaita');

    store.set('volume', 0.85);
    expect(mocks.fileSystem.writeTextAtomic).toHaveBeenCalledWith(configPath, expect.stringContaining('"volume": 0.85'));

    mocks.files.set(configPath, '{broken');
    const store2 = new LinuxSettingsStoreAdapter();
    await store2.initializeAsync();
    expect(store2.getAll()).toEqual({});

    const logger = new LinuxLoggerAdapter();
    logger.info('GTK4 ready', 'AppComponent', 'init');
    logger.warn('Pulse fallback', 'Audio');
    logger.error(new Error('D-Bus timeout'), 'MPRIS failed', 'System');
    expect(mocks.logger.info).toHaveBeenCalledWith('GTK4 ready', 'AppComponent.init');
    expect(mocks.logger.warn).toHaveBeenCalledWith('Pulse fallback', 'Audio');
    expect(mocks.logger.error).toHaveBeenCalledWith(expect.stringContaining('MPRIS failed |'), 'System');
    expect(logger.getLogFilePath()).toBe('/home/alice/.config/Dyad/logs/Dyad.log');
  });
});

describe('bootstrapLinuxMasonV2() (libns_mason_v2_gtk4.so FFI -> globalThis.__nsMasonLinux)', () => {
  const MASON_FFI_KEYS = [
    'ns_mason_linux_create',
    'ns_mason_linux_destroy',
    'ns_mason_linux_create_node',
    'ns_mason_linux_adopt_widget',
    'ns_mason_linux_destroy_node',
    'ns_mason_linux_get_widget',
    'ns_mason_linux_append_child',
    'ns_mason_linux_insert_child',
    'ns_mason_linux_remove_child',
    'ns_mason_linux_set_root',
    'ns_mason_linux_mark_dirty',
    'ns_mason_linux_layout_root',
    'ns_mason_linux_apply_css_block',
    'ns_mason_linux_set_opacity',
    'ns_mason_linux_set_clip',
    'ns_mason_linux_set_transform',
    'ns_mason_linux_set_text',
    'ns_mason_linux_set_font_family',
    'ns_mason_linux_set_image_src',
    'ns_mason_linux_set_image_stretch',
    'ns_mason_linux_set_scroll_options',
    'ns_mason_linux_scroll_to',
    'ns_mason_linux_get_scroll_offset',
    'ns_mason_linux_set_input_props',
    'ns_mason_linux_set_input_text',
    'ns_mason_linux_set_input_hint',
    'ns_mason_linux_focus_node',
    'ns_mason_linux_blur_node',
    'ns_mason_linux_get_rect',
    'ns_mason_linux_set_pointer_capture',
    'ns_mason_linux_release_pointer_capture',
    'ns_mason_linux_set_event_callback',
    'ns_mason_linux_enable_events',
  ] as const;

  const globalAny = globalThis as unknown as Record<string, unknown> & {
    __nsMasonLinux?: MasonV2LinuxBridge;
    interop?: unknown;
    DyadLinuxNative?: unknown;
    dyad_linux_init?: unknown;
  };

  const cleanupGlobals = (): void => {
    delete globalAny.__nsMasonLinux;
    delete globalAny.interop;
    delete globalAny.DyadLinuxNative;
    delete globalAny.dyad_linux_init;
    for (const key of MASON_FFI_KEYS) {
      delete globalAny[key];
    }
  };

  beforeEach(() => {
    cleanupGlobals();
  });

  afterEach(() => {
    cleanupGlobals();
    vi.restoreAllMocks();
  });

  it('is a safe no-op on non-Linux runtimes without ns_mason_linux_* globals', () => {
    expect(bootstrapLinuxMasonV2()).toBe(false);
    expect(globalAny.__nsMasonLinux).toBeUndefined();
    expect(bootstrapLinuxNativeHost()).toBe(false);
    expect(globalAny.__nsMasonLinux).toBeUndefined();
  });

  it('wires all 33 ns_mason_linux_* C-FFI symbols onto globalThis.__nsMasonLinux with interop marshaling', () => {
    const engineHandle = { kind: 'NsMasonLinuxEngine', ptr: 0xdeadbeef };
    const gtkWidget = { kind: 'GtkFixed', ptr: 0x1234 };
    let nextNodeId = 1;
    let registeredCb: ((nodeId: number, evPtr: unknown, payloadPtr: unknown, ud: unknown) => void) | null = null;

    class MockReference {
      constructor(public type: unknown, public value: unknown = 0) {}
    }

    const cStrings = new Map<symbol, string>();
    const makeCStr = (s: string): symbol => {
      const sym = Symbol(s);
      cStrings.set(sym, s);
      return sym;
    };

    const callbackSpy = vi.fn(
      (fn: (...args: unknown[]) => unknown, _sig: { returns: unknown; args: unknown[] }) => fn
    );
    globalAny.interop = {
      Reference: MockReference,
      stringFromCString: vi.fn((ptr: unknown) => cStrings.get(ptr as symbol) ?? ''),
      callback: callbackSpy,
      types: {
        void: 'void',
        pointer: 'pointer',
        uint32: 'uint32',
        float: 'float',
      },
    };

    const ffi = {
      ns_mason_linux_create: vi.fn(() => engineHandle),
      ns_mason_linux_destroy: vi.fn(),
      ns_mason_linux_create_node: vi.fn((_eng: unknown, _op: number) => nextNodeId++),
      ns_mason_linux_adopt_widget: vi.fn((_eng: unknown, _w: unknown) => 99),
      ns_mason_linux_destroy_node: vi.fn(),
      ns_mason_linux_get_widget: vi.fn((_eng: unknown, _id: number) => gtkWidget),
      ns_mason_linux_append_child: vi.fn(),
      ns_mason_linux_insert_child: vi.fn(),
      ns_mason_linux_remove_child: vi.fn(),
      ns_mason_linux_set_root: vi.fn(),
      ns_mason_linux_mark_dirty: vi.fn(),
      ns_mason_linux_layout_root: vi.fn(),
      ns_mason_linux_apply_css_block: vi.fn(),
      ns_mason_linux_set_opacity: vi.fn(),
      ns_mason_linux_set_clip: vi.fn(),
      ns_mason_linux_set_transform: vi.fn(),
      ns_mason_linux_set_text: vi.fn(),
      ns_mason_linux_set_font_family: vi.fn(),
      ns_mason_linux_set_image_src: vi.fn(),
      ns_mason_linux_set_image_stretch: vi.fn(),
      ns_mason_linux_set_scroll_options: vi.fn(),
      ns_mason_linux_scroll_to: vi.fn(),
      ns_mason_linux_get_scroll_offset: vi.fn(
        (_eng: unknown, _id: number, outX: MockReference, outY: MockReference) => {
          outX.value = 12.5;
          outY.value = 240.0;
        }
      ),
      ns_mason_linux_set_input_props: vi.fn(),
      ns_mason_linux_set_input_text: vi.fn(),
      ns_mason_linux_set_input_hint: vi.fn(),
      ns_mason_linux_focus_node: vi.fn(),
      ns_mason_linux_blur_node: vi.fn(),
      ns_mason_linux_get_rect: vi.fn((_eng: unknown, id: number, outBuf: Float32Array) => {
        if (id === 999) return 0;
        outBuf[0] = 16;
        outBuf[1] = 24;
        outBuf[2] = 640;
        outBuf[3] = 480;
        return 1;
      }),
      ns_mason_linux_set_pointer_capture: vi.fn((_eng: unknown, id: number) => (id === 1 ? 1 : 0)),
      ns_mason_linux_release_pointer_capture: vi.fn(),
      ns_mason_linux_set_event_callback: vi.fn(
        (_eng: unknown, cb: typeof registeredCb, _ud: unknown) => {
          registeredCb = cb;
        }
      ),
      ns_mason_linux_enable_events: vi.fn(),
    };
    Object.assign(globalAny, ffi);

    expect(bootstrapLinuxMasonV2()).toBe(true);
    // Idempotent second call must not recreate the engine
    expect(bootstrapLinuxMasonV2()).toBe(true);
    expect(ffi.ns_mason_linux_create).toHaveBeenCalledTimes(1);

    const bridge = globalAny.__nsMasonLinux!;
    expect(bridge).toBeDefined();

    const rootId = bridge.createNode(0xa0);
    const childId = bridge.createNode(0xa1);
    expect(rootId).toBe(1);
    expect(childId).toBe(2);
    expect(bridge.adoptWidget?.(gtkWidget)).toBe(99);
    expect(bridge.getWidget?.(rootId)).toBe(gtkWidget);

    bridge.setRoot?.(rootId);
    bridge.appendChild(rootId, childId);
    bridge.insertChild(rootId, 99, 0);
    bridge.removeChild(rootId, 99);
    bridge.markDirty?.(rootId);
    bridge.applyCssBlock(rootId, 'display: flex; flex-direction: column;');
    bridge.layoutRoot?.(rootId, 1000, 650);
    bridge.setOpacity?.(childId, 0.85);
    bridge.setClip?.(rootId, true);
    bridge.setTransform?.(childId, 4, 8, 1.1, 1.1, 15);
    bridge.setText?.(childId, 'Dyad');
    bridge.setFontFamily?.(childId, 'Inter');
    bridge.setImageSrc?.(childId, 'cover.jpg');
    bridge.setImageStretch?.(childId, 'aspectFill');
    bridge.setScrollOptions?.(rootId, 'vertical', true);
    bridge.scrollTo?.(rootId, 0, 120, false);
    bridge.setInputProps?.(childId, 'hello', 'Search...', true, false, false, 1);
    bridge.setInputText?.(childId, 'world');
    bridge.setInputHint?.(childId, 'Filter...');
    bridge.focusNode?.(childId);
    bridge.blurNode?.(childId);
    bridge.enableEvents?.(rootId, 1 | 2);

    expect(ffi.ns_mason_linux_set_clip).toHaveBeenCalledWith(engineHandle, rootId, 1);
    expect(ffi.ns_mason_linux_set_scroll_options).toHaveBeenCalledWith(engineHandle, rootId, 'vertical', 1);
    expect(ffi.ns_mason_linux_scroll_to).toHaveBeenCalledWith(engineHandle, rootId, 0, 120, 0);
    expect(ffi.ns_mason_linux_set_input_props).toHaveBeenCalledWith(
      engineHandle,
      childId,
      'hello',
      'Search...',
      1,
      0,
      0,
      1
    );

    // Out-pointer marshaling via interop.Reference(float) & Float32Array(4) struct
    expect(bridge.getScrollOffset?.(rootId)).toEqual({ x: 12.5, y: 240 });
    expect(bridge.getRect?.(rootId)).toEqual({ x: 16, y: 24, width: 640, height: 480 });
    expect(bridge.getRect?.(999)).toBeNull();

    // Pointer capture bool-as-int32 conversion
    expect(bridge.setPointerCapture?.(rootId, 1)).toBe(true);
    expect(bridge.setPointerCapture?.(childId, 1)).toBe(false);
    bridge.releasePointerCapture?.(rootId, 1);
    expect(ffi.ns_mason_linux_release_pointer_capture).toHaveBeenCalledWith(engineHandle, rootId, 1);

    // Event callback marshaling via interop.callback + stringFromCString
    const received: Array<{ nodeId: number; eventType: string; payload: string }> = [];
    bridge.setEventCallback?.((nodeId, eventType, payload) => {
      received.push({ nodeId, eventType, payload });
    });
    expect(callbackSpy).toHaveBeenCalledWith(expect.any(Function), {
      returns: 'void',
      args: ['uint32', 'pointer', 'pointer', 'pointer'],
    });
    expect(registeredCb).toBeTypeOf('function');
    registeredCb!(childId, makeCStr('tap'), makeCStr('{"button":0}'), null);
    expect(received).toEqual([{ nodeId: childId, eventType: 'tap', payload: '{"button":0}' }]);

    bridge.setEventCallback?.(null);
    expect(registeredCb).toBeNull();

    bridge.destroyNode(childId);
    expect(ffi.ns_mason_linux_destroy_node).toHaveBeenCalledWith(engineHandle, childId);

    bridge.destroy?.();
    expect(ffi.ns_mason_linux_destroy).toHaveBeenCalledWith(engineHandle);
    expect(globalAny.__nsMasonLinux).toBeUndefined();
  });

  it('bootstrapLinuxNativeHost() invokes bootstrapLinuxMasonV2() and supports TypedArray fallback without interop', () => {
    const engineHandle = { kind: 'NsMasonLinuxEngine' };
    globalAny.ns_mason_linux_create = vi.fn(() => engineHandle);
    globalAny.ns_mason_linux_create_node = vi.fn(() => 7);
    globalAny.ns_mason_linux_get_scroll_offset = vi.fn(
      (_eng: unknown, _id: number, xBuf: Float32Array, yBuf: Float32Array) => {
        xBuf[0] = 4;
        yBuf[0] = 88;
      }
    );

    // dyad_linux_init is absent -> host returns false, yet Mason v2 bridge is wired cleanly
    expect(bootstrapLinuxNativeHost()).toBe(false);
    expect(globalAny.__nsMasonLinux).toBeDefined();
    expect(globalAny.__nsMasonLinux?.createNode(0xa0)).toBe(7);
    expect(globalAny.__nsMasonLinux?.getScrollOffset?.(7)).toEqual({ x: 4, y: 88 });
  });

  it('bootstrapLinuxNativeHost() wires beginDragMove, setDragRectanglesJson, and native keyShortcut/mediaSeekRequested events', () => {
    let nativeEventCb: ((name: string, payload: string, ud: unknown) => void) | null = null;
    const fns = {
      dyad_linux_init: vi.fn(() => 0),
      dyad_linux_is_core_loaded: vi.fn(() => true),
      dyad_linux_core_version: vi.fn(() => '0.1.0'),
      dyad_linux_runtime_summary: vi.fn(() => 'GTK 4.14 · @nativescript/linux (x86_64)'),
      dyad_linux_set_event_callback: vi.fn((cb: typeof nativeEventCb) => {
        nativeEventCb = cb;
      }),
      dyad_linux_window_attach: vi.fn(() => true),
      dyad_linux_window_set_titlebar_mode: vi.fn(),
      dyad_linux_window_set_drag_rectangles_json: vi.fn(),
      dyad_linux_window_begin_drag_move: vi.fn(),
      dyad_linux_window_is_maximized: vi.fn(() => false),
      dyad_linux_window_is_fullscreen: vi.fn(() => false),
      dyad_linux_window_get_bounds_json: vi.fn(() =>
        JSON.stringify({ x: 0, y: 0, width: 1000, height: 650, isMaximized: false })
      ),
    };
    Object.assign(globalAny, fns);

    try {
      expect(bootstrapLinuxNativeHost()).toBe(true);
      const host = globalAny.DyadLinuxNative as DyadLinuxNativeHost;
      expect(host).toBeDefined();

      const win = new LinuxDesktopWindowAdapter();
      win.setUseSystemTitleBar(false);
      expect(fns.dyad_linux_window_set_titlebar_mode).toHaveBeenCalledWith(false);

      const dragRects = [{ x: 0, y: 0, width: 820, height: 40 }];
      const passthroughRects = [{ x: 120, y: 6, width: 260, height: 28 }];
      win.setDragRegions(dragRects, passthroughRects);
      expect(fns.dyad_linux_window_set_drag_rectangles_json).toHaveBeenCalledWith(
        JSON.stringify(dragRects),
        JSON.stringify(passthroughRects)
      );

      win.setDragRegions(dragRects);
      expect(fns.dyad_linux_window_set_drag_rectangles_json).toHaveBeenLastCalledWith(
        JSON.stringify(dragRects),
        null
      );

      win.beginDragMove();
      expect(fns.dyad_linux_window_begin_drag_move).toHaveBeenCalledTimes(1);

      // Verify native keyShortcut & mediaSeekRequested callback dispatch
      const receivedShortcuts: string[] = [];
      const receivedSeeks: unknown[] = [];
      const sys = new LinuxSystemIntegrationAdapter();
      const sub = sys.keyboardShortcut$.subscribe((s) => receivedShortcuts.push(s));
      host.shell!.addListener('mediaSeekRequested', (p) => receivedSeeks.push(p));

      expect(nativeEventCb).toBeTypeOf('function');
      nativeEventCb!('keyShortcut', 'Ctrl+KeyF', null);
      nativeEventCb!('keyShortcut', 'Space', null);
      nativeEventCb!('mediaSeekRequested', '42.500', null);

      expect(receivedShortcuts).toEqual(['Ctrl+KeyF', 'Space']);
      expect(receivedSeeks).toEqual(['42.500']);

      sub.unsubscribe();
      sys.dispose();
      win.dispose();
    } finally {
      for (const key of Object.keys(fns)) {
        delete globalAny[key];
      }
    }
  });
});
