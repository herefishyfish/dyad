import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@nativescript/core', () => ({
  Application: {
    on: vi.fn(),
    systemAppearanceChangedEvent: 'systemAppearanceChanged',
    systemAppearance: vi.fn(() => 'dark'),
  },
  Folder: {
    exists: vi.fn(() => false),
    fromPath: vi.fn(),
  },
  ImageSource: {
    fromData: vi.fn(async () => ({
      width: 500,
      height: 500,
      resize: vi.fn(() => ({ saveToFile: vi.fn(() => true) })),
      saveToFile: vi.fn(() => true),
    })),
    fromFile: vi.fn(async () => ({
      width: 500,
      height: 500,
      resize: vi.fn(() => ({ saveToFile: vi.fn(() => true) })),
      saveToFile: vi.fn(() => true),
    })),
  },
  Screen: {
    mainScreen: { widthDIPs: 412, heightDIPs: 915 },
  },
  Utils: {
    openUrl: vi.fn(),
    android: {
      getApplicationContext: vi.fn(() => ({})),
    },
  },
  isAndroid: false,
  isIOS: false,
  knownFolders: {
    documents: vi.fn(() => ({ path: '/data/user/0/app.dyad.mobile/files' })),
    currentApp: vi.fn(() => ({ path: '/data/user/0/app.dyad.mobile/files/app' })),
  },
}));

import {
  AndroidDyadCoreJni,
  fromJavaByteArray,
  getAndroidRustCoreVersion,
  isAndroidRustJniAvailable,
  toJavaByteArray,
  toJavaFloatArray,
} from './mobile-rust-jni';
import { MobileAudioEngineAdapter } from './mobile-audio-engine.adapter';
import { MobileDatabaseAdapter } from './mobile-database.adapter';
import { MobileMetadataAdapter } from './mobile-metadata.adapter';
import { MobileImageAdapter } from './mobile-image.adapter';
import { MobilePlatformInfoAdapter } from './mobile-system.adapters';

function createMockAndroidJni() {
  let lastError = '';
  let audioStatus = {
    state: 'stopped' as 'stopped' | 'playing' | 'paused',
    isPlaying: false,
    isPaused: true,
    positionSeconds: 0,
    durationSeconds: 0,
    volume: 0.7,
    muted: false,
    playbackRate: 1.0,
    currentFile: '',
    endedSeq: 0,
    preloadedStartedSeq: 0,
    preloadedStartedFile: '',
    errorSeq: 0,
    lastError: '',
  };

  const jni: AndroidDyadCoreJni & {
    setAudioStatus: (patch: Partial<typeof audioStatus>) => void;
    setLastError: (err: string) => void;
  } = {
    setAudioStatus: (patch) => {
      audioStatus = { ...audioStatus, ...patch };
    },
    setLastError: (err) => {
      lastError = err;
    },
    isAvailable: vi.fn(() => true),
    getLoadError: vi.fn(() => ''),
    initAndroidContext: vi.fn(() => true),
    nativeInitAndroidContext: vi.fn(() => 0),
    nativeGetVersion: vi.fn(() => '0.1.0'),
    nativeGetLastError: vi.fn(() => lastError),

    // Audio
    nativeAudioCreate: vi.fn(() => 1001),
    nativeAudioDestroy: vi.fn(),
    nativeAudioPlay: vi.fn((_h: number, filePath: string) => {
      audioStatus = {
        ...audioStatus,
        state: 'playing',
        isPlaying: true,
        isPaused: false,
        currentFile: filePath,
        positionSeconds: 0.4,
        durationSeconds: 185,
      };
      return 0;
    }),
    nativeAudioStartPaused: vi.fn((_h: number, filePath: string, startSeconds: number) => {
      audioStatus = {
        ...audioStatus,
        state: 'paused',
        isPlaying: false,
        isPaused: true,
        currentFile: filePath,
        positionSeconds: startSeconds,
        durationSeconds: 185,
      };
      return 0;
    }),
    nativeAudioPause: vi.fn(() => {
      audioStatus = { ...audioStatus, state: 'paused', isPlaying: false, isPaused: true };
      return 0;
    }),
    nativeAudioResume: vi.fn(() => {
      audioStatus = { ...audioStatus, state: 'playing', isPlaying: true, isPaused: false };
      return 0;
    }),
    nativeAudioStop: vi.fn(() => {
      audioStatus = {
        ...audioStatus,
        state: 'stopped',
        isPlaying: false,
        isPaused: true,
        positionSeconds: 0,
        durationSeconds: 0,
      };
      return 0;
    }),
    nativeAudioSeek: vi.fn((_h: number, sec: number) => {
      audioStatus = { ...audioStatus, positionSeconds: sec };
      return 0;
    }),
    nativeAudioSetVolume: vi.fn(() => 0),
    nativeAudioSetMute: vi.fn(() => 0),
    nativeAudioSetPlaybackRate: vi.fn(() => 0),
    nativeAudioSetTransitionMode: vi.fn(() => 0),
    nativeAudioPreloadNext: vi.fn(() => 0),
    nativeAudioClearPreloaded: vi.fn(() => 0),
    nativeAudioSetEqEnabled: vi.fn(() => 0),
    nativeAudioSetEqGains: vi.fn(() => 0),
    nativeAudioGetDevicesJson: vi.fn(() =>
      JSON.stringify([{ deviceId: 'aaudio-speaker', label: 'Android Speaker (AAudio)', isDefault: true }])
    ),
    nativeAudioSetOutputDevice: vi.fn(() => 0),
    nativeAudioGetStatusJson: vi.fn(() => JSON.stringify(audioStatus)),
    // Signed Java byte[] simulation (-56 => 200 unsigned, -128 => 128 unsigned)
    nativeAudioGetSpectrum: vi.fn(() => [-56, -128, 64, 12]),

    // SQLite
    nativeDbCreate: vi.fn(() => 2002),
    nativeDbDestroy: vi.fn(),
    nativeDbOpen: vi.fn(() => 0),
    nativeDbClose: vi.fn(() => 0),
    nativeDbExec: vi.fn(() => 0),
    nativeDbRunJson: vi.fn(() => JSON.stringify({ changes: 1, lastInsertRowid: 7 })),
    nativeDbQueryAllJson: vi.fn(() => JSON.stringify([{ TrackID: 7, TrackTitle: 'Starlight' }])),
    nativeDbQueryGetJson: vi.fn((_h: number, sql: string) =>
      sql.includes('MISSING') ? 'null' : JSON.stringify({ user_version: 14 })
    ),
    nativeDbBeginTx: vi.fn(() => 0),
    nativeDbCommitTx: vi.fn(() => 0),
    nativeDbRollbackTx: vi.fn(() => 0),

    // Metadata
    nativeMetaReadJson: vi.fn((path: string) =>
      JSON.stringify({
        path,
        title: 'Starlight',
        album: 'Black Holes and Revelations',
        artists: ['Muse'],
        albumArtists: ['Muse'],
        genres: ['Alternative Rock'],
        year: 2006,
        trackNumber: 2,
        trackCount: 11,
        discNumber: 1,
        discCount: 1,
        rating: 8,
        durationInMilliseconds: 240000,
        bitRate: 320,
        sampleRate: 44100,
        replayGainTrackGain: -2.4,
        replayGainTrackPeak: 0.95,
      })
    ),
    nativeMetaReadPicture: vi.fn(() => [-1, -40, -1, -32]), // JPEG magic 0xFF 0xD8 0xFF 0xE0 as signed Java bytes
    nativeMetaWriteJson: vi.fn(() => 0),

    // Imaging
    nativeImageResizeBytesToJpegFile: vi.fn(() => 0),
    nativeImageResizeFileToJpegFile: vi.fn(() => 0),
    nativeImageExtractAccentColor: vi.fn(() => '#e91e63'),
    nativeImageExtractAccentColorBytes: vi.fn(() => '#00b4d8'),
  };

  return jni;
}

describe('Mobile Rust JNI adapters', () => {
  const globalAny = globalThis as unknown as {
    com?: { dyad?: { audio?: { DyadCoreJni?: AndroidDyadCoreJni } } };
  };
  let mockJni: ReturnType<typeof createMockAndroidJni>;

  beforeEach(() => {
    mockJni = createMockAndroidJni();
    globalAny.com = {
      dyad: {
        audio: {
          DyadCoreJni: mockJni,
        },
      },
    };
  });

  afterEach(() => {
    delete globalAny.com;
    vi.restoreAllMocks();
  });

  it('detects Android Rust JNI availability, converts signed Java bytes, and exposes runtime summary', () => {
    expect(isAndroidRustJniAvailable()).toBe(true);
    expect(getAndroidRustCoreVersion()).toBe('0.1.0');

    const platform = new MobilePlatformInfoAdapter();
    expect(platform.getRuntimeSummary()).toBe('Android · Rust dyad-core v0.1.0');
    const info = platform.getRuntimeInfo();
    expect(info.platform).toBe('android');
    expect(info.nativeBridgeReady).toBe(true);
    expect(info.runtimeLabel).toBe('Android · Rust dyad-core v0.1.0');

    // Signed Java byte[] -> unsigned Uint8Array conversion
    expect(Array.from(fromJavaByteArray([-1, -40, 0, 127]))).toEqual([255, 216, 0, 127]);
    expect(toJavaByteArray(new Uint8Array([1, 2, 255]))).toEqual(new Uint8Array([1, 2, 255]));
    expect(toJavaFloatArray([1.5, -3.0])).toEqual(Float32Array.from([1.5, -3.0]));

    // Fallback when JNI class is absent
    delete globalAny.com;
    expect(isAndroidRustJniAvailable()).toBe(false);
    expect(platform.getRuntimeSummary()).toBe('Mobile · NativeScript');
  });

  it('MobileAudioEngineAdapter drives Rust symphonia/cpal playback, EQ, transitions, devices, and FFT spectrum', async () => {
    const audio = new MobileAudioEngineAdapter({ pollIntervalMs: 5000 });
    const states: unknown[] = [];
    const preloaded: string[] = [];
    const failed: { filePath: string; error: string }[] = [];
    let endedCount = 0;

    audio.stateChanged$.subscribe((s) => states.push(s));
    audio.playingPreloadedTrack$.subscribe((f) => preloaded.push(f));
    audio.playbackFailed$.subscribe((e) => failed.push(e));
    audio.playbackFinished$.subscribe(() => endedCount++);

    await audio.playAsync('/storage/emulated/0/Music/track1.wav', 0.9);
    expect(mockJni.nativeAudioCreate).toHaveBeenCalledTimes(1);
    expect(mockJni.nativeAudioPlay).toHaveBeenCalledWith(1001, '/storage/emulated/0/Music/track1.wav', 0.9);
    expect(audio.positionSeconds).toBeCloseTo(0.4);
    expect(audio.durationSeconds).toBe(185);
    expect(audio.isPaused).toBe(false);
    expect(states.length).toBeGreaterThan(0);

    audio.setEqualizerEnabled(true);
    audio.setEqualizerGains([4, 3, 2, 0, 0, 0, 1, 2, 3, 5]);
    audio.setTransitionMode('crossfade', 3.5);
    audio.setPlaybackRate(1.25);
    audio.setVolume(0.8, 0.95);
    audio.setMute(true);
    await audio.preloadNextAsync('/storage/emulated/0/Music/track2.wav', 1.0);

    expect(mockJni.nativeAudioSetEqEnabled).toHaveBeenCalledWith(1001, true);
    expect(mockJni.nativeAudioSetEqGains).toHaveBeenCalled();
    expect(mockJni.nativeAudioSetTransitionMode).toHaveBeenCalledWith(1001, 2, 3.5);
    expect(mockJni.nativeAudioSetPlaybackRate).toHaveBeenCalledWith(1001, 1.25);
    expect(mockJni.nativeAudioSetVolume).toHaveBeenCalledWith(1001, 0.8, 0.95);
    expect(mockJni.nativeAudioSetMute).toHaveBeenCalledWith(1001, true);
    expect(mockJni.nativeAudioPreloadNext).toHaveBeenCalledWith(1001, '/storage/emulated/0/Music/track2.wav', 1.0);

    const devices = await audio.getOutputDevicesAsync();
    expect(devices).toEqual([{ deviceId: 'aaudio-speaker', label: 'Android Speaker (AAudio)', isDefault: true }]);

    const spectrum = audio.getFrequencyData();
    expect(spectrum).toBeInstanceOf(Uint8Array);
    expect(spectrum.length).toBe(128);
    expect(spectrum[0]).toBe(200);
    expect(spectrum[1]).toBe(128);
    expect(spectrum[2]).toBe(64);

    // Preload promotion, error, and track ended events
    mockJni.setAudioStatus({
      preloadedStartedSeq: 1,
      preloadedStartedFile: '/storage/emulated/0/Music/track2.wav',
      currentFile: '/storage/emulated/0/Music/track2.wav',
    });
    audio.pollStatusNow();
    expect(preloaded).toEqual(['/storage/emulated/0/Music/track2.wav']);

    mockJni.setAudioStatus({ errorSeq: 1, lastError: '/bad.flac|corrupt frame' });
    audio.pollStatusNow();
    expect(failed).toEqual([{ filePath: '/bad.flac', error: 'corrupt frame' }]);

    mockJni.setAudioStatus({ endedSeq: 1, state: 'stopped', isPlaying: false, isPaused: true });
    audio.pollStatusNow();
    expect(endedCount).toBe(1);

    audio.dispose();
    expect(mockJni.nativeAudioDestroy).toHaveBeenCalledWith(1001);
  });

  it('MobileDatabaseAdapter runs Rust rusqlite queries, migrations, and transactions with rollback', () => {
    const db = new MobileDatabaseAdapter();
    db.open('/data/user/0/app.dyad.mobile/files/Dyad.db');
    expect(mockJni.nativeDbCreate).toHaveBeenCalledTimes(1);
    expect(mockJni.nativeDbOpen).toHaveBeenCalledWith(
      2002,
      '/data/user/0/app.dyad.mobile/files/Dyad.db'
    );

    db.exec('PRAGMA user_version = 14;');
    const ver = db.prepare('PRAGMA user_version;').get<{ user_version: number }>();
    expect(ver?.user_version).toBe(14);

    const missing = db.prepare('SELECT * FROM MISSING').get();
    expect(missing).toBeUndefined();

    const runRes = db.prepare('INSERT INTO Track (TrackTitle) VALUES (?)').run('Starlight');
    expect(runRes).toEqual({ changes: 1, lastInsertRowid: 7 });
    expect(mockJni.nativeDbRunJson).toHaveBeenCalledWith(
      2002,
      'INSERT INTO Track (TrackTitle) VALUES (?)',
      '["Starlight"]'
    );

    const all = db.query<{ TrackID: number; TrackTitle: string }>('SELECT * FROM Track');
    expect(all).toEqual([{ TrackID: 7, TrackTitle: 'Starlight' }]);

    const committed = db.transaction(() => 'ok');
    expect(committed).toBe('ok');
    expect(mockJni.nativeDbBeginTx).toHaveBeenCalledTimes(1);
    expect(mockJni.nativeDbCommitTx).toHaveBeenCalledTimes(1);

    expect(() =>
      db.transaction(() => {
        throw new Error('tx-abort');
      })
    ).toThrow('tx-abort');
    expect(mockJni.nativeDbRollbackTx).toHaveBeenCalledTimes(1);

    db.close();
    expect(mockJni.nativeDbClose).toHaveBeenCalledWith(2002);
    expect(mockJni.nativeDbDestroy).toHaveBeenCalledWith(2002);
  });

  it('MobileMetadataAdapter reads and writes tags + binary cover art via Rust lofty', async () => {
    const meta = new MobileMetadataAdapter();
    const readWithPic = await meta.readMetadataAsync('/storage/emulated/0/Music/starlight.wav');
    expect(readWithPic.title).toBe('Starlight');
    expect(readWithPic.artists).toEqual(['Muse']);
    expect(readWithPic.rating).toBe(8);
    expect(readWithPic.picture).toEqual(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]));

    const readWithoutPic = await meta.readMetadataAsync('/storage/emulated/0/Music/starlight.wav', {
      skipPicture: true,
    });
    expect(readWithoutPic.picture).toBeUndefined();

    const coverBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    await meta.writeMetadataAsync('/storage/emulated/0/Music/starlight.wav', {
      title: 'Starlight (Live)',
      rating: 10,
      picture: coverBytes,
    });
    expect(mockJni.nativeMetaWriteJson).toHaveBeenLastCalledWith(
      '/storage/emulated/0/Music/starlight.wav',
      JSON.stringify({ title: 'Starlight (Live)', rating: 10 }),
      1,
      coverBytes
    );

    await meta.writeMetadataAsync('/storage/emulated/0/Music/starlight.wav', { picture: null });
    expect(mockJni.nativeMetaWriteJson).toHaveBeenLastCalledWith(
      '/storage/emulated/0/Music/starlight.wav',
      '{}',
      2,
      null
    );
  });

  it('MobileImageAdapter resizes covers and extracts vibrant accent color via Rust image crate', async () => {
    const img = new MobileImageAdapter();
    const raw = new Uint8Array([1, 2, 3, 4]);
    await img.resizeToJpegFileAsync(raw, '/cache/cover.jpg', 360, 80);
    expect(mockJni.nativeImageResizeBytesToJpegFile).toHaveBeenCalledWith(raw, '/cache/cover.jpg', 360, 80);

    await img.resizeFileToJpegFileAsync('/src/cover.png', '/cache/cover.jpg', 360, 80);
    expect(mockJni.nativeImageResizeFileToJpegFile).toHaveBeenCalledWith(
      '/src/cover.png',
      '/cache/cover.jpg',
      360,
      80
    );

    expect(await img.extractAccentColorAsync('/cache/cover.jpg')).toBe('#e91e63');
    expect(await img.extractAccentColorBytesAsync(raw)).toBe('#00b4d8');
  });

  it('gracefully falls back when Android Rust JNI is unavailable (non-native tests / iOS)', async () => {
    delete globalAny.com;

    const db = new MobileDatabaseAdapter();
    db.open(':memory:');
    db.exec('CREATE TABLE Demo (Id INTEGER PRIMARY KEY, Name TEXT);');
    db.run('INSERT INTO Demo (Name) VALUES (?)', ['fallback']);
    expect(db.query('SELECT * FROM Demo')).toHaveLength(1);
    db.close();

    const meta = new MobileMetadataAdapter();
    const parsed = await meta.readMetadataAsync('/Music/Daft Punk - Digital Love.flac');
    expect(parsed.artists[0]).toBe('Daft Punk');
    expect(parsed.title).toBe('Digital Love');

    const audio = new MobileAudioEngineAdapter({ pollIntervalMs: 5000 });
    await audio.playAsync('/Music/test.wav');
    expect(audio.isPaused).toBe(false);
    audio.stop();
    expect(audio.isPaused).toBe(true);
    audio.dispose();
  });
});
