/**
 * Typed bridge to `com.dyad.audio.DyadCoreJni` (Java JNI wrapper
 * over the shared Rust `libdyad_core.so` library on Android).
 *
 * Kept free of top-level `@nativescript/core` imports so it loads cleanly in
 * Node/Vitest unit tests as well as NativeScript Android.
 */
export interface AndroidDyadCoreJni {
  isAvailable(): boolean;
  getLoadError(): string;
  initAndroidContext?(context: unknown): boolean;
  nativeInitAndroidContext?(context: unknown): number;
  nativeGetVersion(): string;
  nativeGetLastError(): string;

  // Audio engine
  nativeAudioCreate(): number;
  nativeAudioDestroy(handle: number): void;
  nativeAudioPlay(handle: number, filePath: string, replayGainMultiplier: number): number;
  nativeAudioStartPaused(
    handle: number,
    filePath: string,
    startSeconds: number,
    replayGainMultiplier: number
  ): number;
  nativeAudioPause(handle: number): number;
  nativeAudioResume(handle: number): number;
  nativeAudioStop(handle: number): number;
  nativeAudioSeek(handle: number, seconds: number): number;
  nativeAudioSetVolume(handle: number, volume: number, replayGainMultiplier: number): number;
  nativeAudioSetMute(handle: number, muted: boolean): number;
  nativeAudioSetPlaybackRate(handle: number, rate: number): number;
  nativeAudioSetTransitionMode(handle: number, mode: number, crossfadeSeconds: number): number;
  nativeAudioPreloadNext(handle: number, filePath: string, replayGainMultiplier: number): number;
  nativeAudioClearPreloaded(handle: number): number;
  nativeAudioSetEqEnabled(handle: number, enabled: boolean): number;
  nativeAudioSetEqGains(handle: number, gains: unknown): number;
  nativeAudioGetDevicesJson(handle: number): string | null;
  nativeAudioSetOutputDevice(handle: number, deviceId: string): number;
  nativeAudioGetStatusJson(handle: number): string | null;
  nativeAudioGetSpectrum(handle: number, length: number): ArrayLike<number> | null;

  // SQLite database
  nativeDbCreate(): number;
  nativeDbDestroy(handle: number): void;
  nativeDbOpen(handle: number, dbPath: string): number;
  nativeDbClose(handle: number): number;
  nativeDbExec(handle: number, sql: string): number;
  nativeDbRunJson(handle: number, sql: string, paramsJson: string | null): string | null;
  nativeDbQueryAllJson(handle: number, sql: string, paramsJson: string | null): string | null;
  nativeDbQueryGetJson(handle: number, sql: string, paramsJson: string | null): string | null;
  nativeDbBeginTx(handle: number): number;
  nativeDbCommitTx(handle: number): number;
  nativeDbRollbackTx(handle: number): number;

  // Metadata
  nativeMetaReadJson(path: string, skipPicture: boolean): string | null;
  nativeMetaReadPicture(path: string): ArrayLike<number> | null;
  nativeMetaWriteJson(
    path: string,
    patchJson: string,
    pictureMode: number,
    pictureBytes: unknown | null
  ): number;

  // Imaging
  nativeImageResizeBytesToJpegFile(
    inputBytes: unknown,
    destPath: string,
    maxDimension: number,
    quality: number
  ): number;
  nativeImageResizeFileToJpegFile(
    srcPath: string,
    destPath: string,
    maxDimension: number,
    quality: number
  ): number;
  nativeImageExtractAccentColor(path: string): string | null;
  nativeImageExtractAccentColorBytes(bytes: unknown): string | null;
}

let androidContextInitialized = false;

export function getRawAndroidRustJni(): AndroidDyadCoreJni | null {
  try {
    const g = globalThis as unknown as {
      com?: { dyad?: { audio?: { DyadCoreJni?: AndroidDyadCoreJni } } };
    };
    const jni = g?.com?.dyad?.audio?.DyadCoreJni;
    if (jni && typeof jni.isAvailable === 'function') {
      return jni;
    }
  } catch {
    // Not on Android / JNI class not bound
  }
  return null;
}

export function initAndroidRustContext(context: unknown, jniOverride?: AndroidDyadCoreJni): boolean {
  const jni = jniOverride ?? getRawAndroidRustJni();
  if (!jni || !jni.isAvailable() || !context) {
    return false;
  }
  try {
    if (typeof jni.initAndroidContext === 'function') {
      const ok = Boolean(jni.initAndroidContext(context));
      if (ok) {
        androidContextInitialized = true;
      }
      return ok;
    }
    if (typeof jni.nativeInitAndroidContext === 'function') {
      const rc = jni.nativeInitAndroidContext(context);
      if (rc === 0) {
        androidContextInitialized = true;
        return true;
      }
    }
  } catch {
    // Ignore context init errors
  }
  return false;
}

export function getAndroidRustJni(override?: AndroidDyadCoreJni): AndroidDyadCoreJni | null {
  if (override) {
    return override.isAvailable() ? override : null;
  }
  const jni = getRawAndroidRustJni();
  if (!jni || !jni.isAvailable()) {
    return null;
  }
  if (!androidContextInitialized) {
    try {
      const g = globalThis as unknown as {
        android?: { app?: { ActivityThread?: { currentApplication?(): unknown } } };
      };
      const appCtx = g?.android?.app?.ActivityThread?.currentApplication?.();
      if (appCtx) {
        initAndroidRustContext(appCtx, jni);
      }
    } catch {
      // Context may already have been initialized in DyadCoreJni static block
    }
  }
  return jni;
}

export function isAndroidRustJniAvailable(override?: AndroidDyadCoreJni): boolean {
  return getAndroidRustJni(override) !== null;
}

export function getAndroidRustCoreVersion(override?: AndroidDyadCoreJni): string {
  const jni = getAndroidRustJni(override);
  if (!jni) {
    return '';
  }
  try {
    return String(jni.nativeGetVersion() || '');
  } catch {
    return '';
  }
}

export function getAndroidRustLoadError(): string {
  const jni = getRawAndroidRustJni();
  if (!jni) {
    return '';
  }
  try {
    return String(jni.getLoadError() || '');
  } catch {
    return '';
  }
}

export function readLastJniError(jni: AndroidDyadCoreJni, fallback: string): string {
  try {
    const err = jni.nativeGetLastError();
    if (err && String(err).trim().length > 0) {
      return String(err);
    }
  } catch {
    // Ignore
  }
  return fallback;
}

/**
 * Converts a JS `Uint8Array` into a Java `byte[]` on NativeScript Android
 * (`Array.create('byte', len)`), or returns the `Uint8Array` unchanged in
 * non-NativeScript environments (e.g. Vitest).
 */
export function toJavaByteArray(bytes: Uint8Array): unknown {
  const arrayCtor = Array as unknown as { create?: (type: string, length: number) => number[] };
  if (typeof arrayCtor.create === 'function') {
    const javaBytes = arrayCtor.create('byte', bytes.length);
    for (let i = 0; i < bytes.length; i++) {
      const v = bytes[i];
      javaBytes[i] = v > 127 ? v - 256 : v;
    }
    return javaBytes;
  }
  return bytes;
}

/**
 * Converts a JS `number[]` into a Java `float[]` on NativeScript Android
 * (`Array.create('float', len)`), or returns a `Float32Array` in tests.
 */
export function toJavaFloatArray(values: readonly number[]): unknown {
  const arrayCtor = Array as unknown as { create?: (type: string, length: number) => number[] };
  if (typeof arrayCtor.create === 'function') {
    const javaFloats = arrayCtor.create('float', values.length);
    for (let i = 0; i < values.length; i++) {
      javaFloats[i] = values[i];
    }
    return javaFloats;
  }
  return Float32Array.from(values);
}

/**
 * Converts a Java `byte[]` (signed -128..127) or `Uint8Array` into an unsigned `Uint8Array`.
 */
export function fromJavaByteArray(raw: ArrayLike<number> | null | undefined, fixedLength?: number): Uint8Array {
  if (!raw || typeof raw.length !== 'number' || raw.length === 0) {
    return new Uint8Array(fixedLength ?? 0);
  }
  if (raw instanceof Uint8Array && (fixedLength === undefined || raw.length === fixedLength)) {
    return raw;
  }
  const len = fixedLength !== undefined ? fixedLength : raw.length;
  const out = new Uint8Array(len);
  const copyLen = Math.min(len, raw.length);
  for (let i = 0; i < copyLen; i++) {
    out[i] = raw[i] & 0xff;
  }
  return out;
}
