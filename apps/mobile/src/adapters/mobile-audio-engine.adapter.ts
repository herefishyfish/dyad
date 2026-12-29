import { Utils, isAndroid } from '@nativescript/core';
import { Observable, Subject } from 'rxjs';
import {
  AudioOutputDevice,
  AudioPlaybackStateEvent,
  AudioTransitionMode,
  IAudioEngine,
} from '@dyad/core';
import {
  AndroidDyadCoreJni,
  fromJavaByteArray,
  getAndroidRustJni,
  readLastJniError,
  toJavaFloatArray,
} from './mobile-rust-jni';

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

function transitionModeToInt(mode: AudioTransitionMode): number {
  switch (mode) {
    case 'gapless':
      return 1;
    case 'crossfade':
      return 2;
    default:
      return 0;
  }
}

/**
 * Native mobile audio engine:
 * - Android (primary): Shared Rust `dyad-core` via JNI (`symphonia` + `cpal` AAudio +
 *   10-band biquad EQ + gapless/crossfade dual-deck mixer + 128-bin RustFFT spectrum).
 * - iOS: `AVAudioPlayer`
 * - Non-native / tests without mock JNI: safe timer-based playback state simulation.
 */
export class MobileAudioEngineAdapter implements IAudioEngine {
  private readonly playbackFinishedSubject = new Subject<void>();
  private readonly playbackFailedSubject = new Subject<{ filePath: string; error: string }>();
  private readonly playingPreloadedTrackSubject = new Subject<string>();
  private readonly stateChangedSubject = new Subject<AudioPlaybackStateEvent>();

  readonly playbackFinished$: Observable<void> = this.playbackFinishedSubject.asObservable();
  readonly playbackFailed$: Observable<{ filePath: string; error: string }> =
    this.playbackFailedSubject.asObservable();
  readonly playingPreloadedTrack$: Observable<string> = this.playingPreloadedTrackSubject.asObservable();
  readonly stateChanged$: Observable<AudioPlaybackStateEvent> = this.stateChangedSubject.asObservable();

  private _positionSeconds = 0;
  private _durationSeconds = 0;
  private _isPaused = true;
  private _isPlaying = false;
  private _volume = 1.0;
  private _muted = false;
  private _replayGainMultiplier = 1.0;
  private _playbackRate = 1.0;
  private _eqEnabled = false;
  private _eqGains: number[] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  private _transitionMode: AudioTransitionMode = 'none';
  private _crossfadeSeconds = 0;
  private _pollTimer: ReturnType<typeof setInterval> | null = null;

  private readonly jniOverride?: AndroidDyadCoreJni;
  private pollIntervalMs: number;
  private rustHandle = 0;
  private lastEndedSeq = 0;
  private lastPreloadedSeq = 0;
  private lastErrorSeq = 0;

  private iosPlayer: any = null;

  constructor(options?: { jni?: AndroidDyadCoreJni; pollIntervalMs?: number }) {
    this.jniOverride = options?.jni;
    this.pollIntervalMs = options?.pollIntervalMs ?? 250;
  }

  /**
   * Adjusts playback status polling cadence at runtime (e.g. 100ms while Now Playing
   * scrubber/lyrics are visible, 250ms while minimized) without interrupting playback.
   */
  setPollIntervalMs(intervalMs: number): void {
    const clamped = Math.max(50, Math.min(2000, Math.round(intervalMs)));
    if (clamped === this.pollIntervalMs) {
      return;
    }
    this.pollIntervalMs = clamped;
    if (this._pollTimer !== null) {
      this.stopPolling();
      this.startPolling();
    }
  }

  get positionSeconds(): number {
    return this._positionSeconds;
  }

  get durationSeconds(): number {
    return this._durationSeconds;
  }

  get isPaused(): boolean {
    return this._isPaused;
  }

  private get rustJni(): AndroidDyadCoreJni | null {
    return getAndroidRustJni(this.jniOverride);
  }

  private ensureRustHandle(): { jni: AndroidDyadCoreJni; handle: number } | null {
    const jni = this.rustJni;
    if (!jni) {
      return null;
    }
    if (!this.rustHandle) {
      const handle = Number(jni.nativeAudioCreate());
      if (!handle) {
        return null;
      }
      this.rustHandle = handle;
      // Push any cached settings configured before the first play
      jni.nativeAudioSetVolume(handle, this._volume, this._replayGainMultiplier);
      jni.nativeAudioSetMute(handle, this._muted);
      jni.nativeAudioSetPlaybackRate(handle, this._playbackRate);
      jni.nativeAudioSetTransitionMode(handle, transitionModeToInt(this._transitionMode), this._crossfadeSeconds);
      jni.nativeAudioSetEqEnabled(handle, this._eqEnabled);
      jni.nativeAudioSetEqGains(handle, toJavaFloatArray(this._eqGains));
      this.syncInitialSequences(jni, handle);
    }
    return { jni, handle: this.rustHandle };
  }

  private syncInitialSequences(jni: AndroidDyadCoreJni, handle: number): void {
    try {
      const raw = jni.nativeAudioGetStatusJson(handle);
      if (!raw) return;
      const snap = JSON.parse(String(raw)) as RustAudioStatusSnapshot;
      this.lastEndedSeq = snap.endedSeq ?? 0;
      this.lastPreloadedSeq = snap.preloadedStartedSeq ?? 0;
      this.lastErrorSeq = snap.errorSeq ?? 0;
    } catch {
      // Ignore startup snapshot error
    }
  }

  private requestAndroidAudioFocusEagerly(): void {
    if (!isAndroid) return;
    try {
      const ctrl = (globalThis as any)?.com?.dyad?.audio?.DyadMediaController;
      const ctx = Utils?.android?.getApplicationContext?.();
      if (ctrl && typeof ctrl.requestAudioFocus === 'function' && ctx) {
        ctrl.requestAudioFocus(ctx);
      }
    } catch {
      // Ignore outside native Android runtime
    }
  }

  async playAsync(filePath: string, replayGainMultiplier = 1.0): Promise<void> {
    this._replayGainMultiplier = replayGainMultiplier;
    const rust = this.ensureRustHandle();
    if (rust) {
      this.requestAndroidAudioFocusEagerly();
      const rc = rust.jni.nativeAudioPlay(rust.handle, filePath, replayGainMultiplier);
      if (rc !== 0) {
        const error = readLastJniError(rust.jni, `Failed to play ${filePath}`);
        this._isPlaying = false;
        this._isPaused = true;
        this.playbackFailedSubject.next({ filePath, error });
        throw new Error(error);
      }
      this.startPolling();
      this.pollStatusNow();
      return;
    }
    await this.loadAndPlayFallback(filePath, 0, false);
  }

  async startPausedAsync(filePath: string, startSeconds: number, replayGainMultiplier = 1.0): Promise<void> {
    this._replayGainMultiplier = replayGainMultiplier;
    const rust = this.ensureRustHandle();
    if (rust) {
      const rc = rust.jni.nativeAudioStartPaused(rust.handle, filePath, startSeconds, replayGainMultiplier);
      if (rc !== 0) {
        const error = readLastJniError(rust.jni, `Failed to load ${filePath}`);
        this._isPlaying = false;
        this._isPaused = true;
        this.playbackFailedSubject.next({ filePath, error });
        throw new Error(error);
      }
      this.pollStatusNow();
      return;
    }
    await this.loadAndPlayFallback(filePath, startSeconds, true);
  }

  pause(): void {
    const rust = this.ensureRustHandle();
    if (rust) {
      rust.jni.nativeAudioPause(rust.handle);
      this.stopPolling();
      this.pollStatusNow();
      return;
    }
    if (this.iosPlayer) {
      try {
        this.iosPlayer.pause();
      } catch {
        // Ignore
      }
    }
    this._isPaused = true;
    this.emitState();
  }

  async resumeAsync(): Promise<void> {
    const rust = this.ensureRustHandle();
    if (rust) {
      this.requestAndroidAudioFocusEagerly();
      rust.jni.nativeAudioResume(rust.handle);
      this.startPolling();
      this.pollStatusNow();
      return;
    }
    if (this.iosPlayer) {
      try {
        this.iosPlayer.play();
      } catch {
        // Ignore
      }
    }
    this._isPlaying = true;
    this._isPaused = false;
    this.startPolling();
    this.emitState();
  }

  stop(): void {
    this.stopPolling();
    const rust = this.ensureRustHandle();
    if (rust) {
      rust.jni.nativeAudioStop(rust.handle);
      this._positionSeconds = 0;
      this._durationSeconds = 0;
      this._isPlaying = false;
      this._isPaused = true;
      this.emitState();
      return;
    }
    this.releaseIosPlayer();
    this._isPlaying = false;
    this._isPaused = true;
    this._positionSeconds = 0;
    this.emitState();
  }

  async seekAsync(seconds: number): Promise<void> {
    const target = Math.max(0, seconds);
    const rust = this.ensureRustHandle();
    if (rust) {
      rust.jni.nativeAudioSeek(rust.handle, target);
      this.pollStatusNow();
      return;
    }
    const clamped = Math.max(0, Math.min(this._durationSeconds || target, target));
    if (this.iosPlayer) {
      try {
        this.iosPlayer.currentTime = clamped;
      } catch {
        // Ignore
      }
    }
    this._positionSeconds = clamped;
    this.emitState();
  }

  setVolume(volume: number, replayGainMultiplier?: number): void {
    this._volume = Math.max(0, Math.min(1, volume));
    if (replayGainMultiplier !== undefined) {
      this._replayGainMultiplier = replayGainMultiplier;
    }
    const rust = this.ensureRustHandle();
    if (rust) {
      rust.jni.nativeAudioSetVolume(
        rust.handle,
        this._volume,
        replayGainMultiplier !== undefined ? replayGainMultiplier : -1
      );
      return;
    }
    this.applyVolumeToIos();
  }

  setMute(muted: boolean): void {
    this._muted = muted;
    const rust = this.ensureRustHandle();
    if (rust) {
      rust.jni.nativeAudioSetMute(rust.handle, muted);
    }
  }

  setPlaybackRate(rate: number): void {
    this._playbackRate = Math.max(0.5, Math.min(3.0, rate));
    const rust = this.ensureRustHandle();
    if (rust) {
      rust.jni.nativeAudioSetPlaybackRate(rust.handle, this._playbackRate);
      return;
    }
    if (this.iosPlayer) {
      try {
        this.iosPlayer.enableRate = true;
        this.iosPlayer.rate = this._playbackRate;
      } catch {
        // Ignore
      }
    }
  }

  setTransitionMode(mode: AudioTransitionMode, crossfadeDurationSeconds: number): void {
    this._transitionMode = mode;
    this._crossfadeSeconds = Math.max(0, crossfadeDurationSeconds);
    const rust = this.ensureRustHandle();
    if (rust) {
      rust.jni.nativeAudioSetTransitionMode(
        rust.handle,
        transitionModeToInt(mode),
        this._crossfadeSeconds
      );
    }
  }

  async preloadNextAsync(filePath: string, replayGainMultiplier = 1.0): Promise<void> {
    const rust = this.ensureRustHandle();
    if (rust) {
      const rc = rust.jni.nativeAudioPreloadNext(rust.handle, filePath, replayGainMultiplier);
      if (rc !== 0) {
        throw new Error(readLastJniError(rust.jni, `Failed to preload ${filePath}`));
      }
    }
  }

  clearPreloaded(): void {
    const rust = this.ensureRustHandle();
    if (rust) {
      rust.jni.nativeAudioClearPreloaded(rust.handle);
    }
  }

  setEqualizerEnabled(enabled: boolean): void {
    this._eqEnabled = enabled;
    const rust = this.ensureRustHandle();
    if (rust) {
      rust.jni.nativeAudioSetEqEnabled(rust.handle, enabled);
    }
  }

  setEqualizerGains(gainsDb: number[]): void {
    this._eqGains = [...gainsDb];
    const rust = this.ensureRustHandle();
    if (rust) {
      rust.jni.nativeAudioSetEqGains(rust.handle, toJavaFloatArray(this._eqGains));
    }
  }

  async getOutputDevicesAsync(): Promise<AudioOutputDevice[]> {
    const rust = this.ensureRustHandle();
    if (rust) {
      const raw = rust.jni.nativeAudioGetDevicesJson(rust.handle);
      if (raw) {
        try {
          const parsed = JSON.parse(String(raw));
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed as AudioOutputDevice[];
          }
        } catch {
          // Fall through to default device
        }
      }
    }
    return [{ deviceId: 'default', label: 'Device Audio Output', isDefault: true }];
  }

  async setOutputDeviceAsync(deviceId: string): Promise<void> {
    const rust = this.ensureRustHandle();
    if (rust) {
      const rc = rust.jni.nativeAudioSetOutputDevice(rust.handle, deviceId);
      if (rc !== 0) {
        throw new Error(readLastJniError(rust.jni, `Failed to switch output device to ${deviceId}`));
      }
    }
  }

  getFrequencyData(): Uint8Array {
    const rust = this.ensureRustHandle();
    if (rust) {
      try {
        const raw = rust.jni.nativeAudioGetSpectrum(rust.handle, 128);
        return fromJavaByteArray(raw, 128);
      } catch {
        return new Uint8Array(128);
      }
    }
    return new Uint8Array(128);
  }

  /**
   * Reads a status snapshot immediately from Rust JNI and emits any pending playback events.
   * Exposed publicly for deterministic testing and immediate UI sync.
   */
  pollStatusNow(): void {
    const rust = this.ensureRustHandle();
    if (!rust) {
      return;
    }

    let snap: RustAudioStatusSnapshot | null = null;
    try {
      const raw = rust.jni.nativeAudioGetStatusJson(rust.handle);
      snap = raw ? (JSON.parse(String(raw)) as RustAudioStatusSnapshot) : null;
    } catch {
      return;
    }
    if (!snap) {
      return;
    }

    const posChanged = Math.abs(snap.positionSeconds - this._positionSeconds) > 0.05;
    const durChanged = Math.abs(snap.durationSeconds - this._durationSeconds) > 0.01;
    const stateChanged = snap.isPlaying !== this._isPlaying || snap.isPaused !== this._isPaused;

    this._positionSeconds = Number.isFinite(snap.positionSeconds) ? snap.positionSeconds : 0;
    this._durationSeconds = Number.isFinite(snap.durationSeconds) ? snap.durationSeconds : 0;
    this._isPlaying = Boolean(snap.isPlaying);
    this._isPaused = Boolean(snap.isPaused);

    if (posChanged || durChanged || stateChanged) {
      this.emitState();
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
    const jni = this.rustJni;
    if (jni && this.rustHandle) {
      try {
        jni.nativeAudioDestroy(this.rustHandle);
      } catch {
        // Ignore
      }
      this.rustHandle = 0;
    }
    this.releaseIosPlayer();
    this.playbackFinishedSubject.complete();
    this.playbackFailedSubject.complete();
    this.playingPreloadedTrackSubject.complete();
    this.stateChangedSubject.complete();
  }

  private async loadAndPlayFallback(filePath: string, startSeconds: number, startPaused: boolean): Promise<void> {
    this.stopPolling();
    this.releaseIosPlayer();

    try {
      if (typeof __IOS__ !== 'undefined' && __IOS__ && typeof AVAudioPlayer !== 'undefined') {
        const url = NSURL.fileURLWithPath(filePath);
        const player = AVAudioPlayer.alloc().initWithContentsOfURLError(url);
        if (!player) {
          throw new Error(`Could not initialize AVAudioPlayer for ${filePath}`);
        }
        player.enableRate = true;
        player.prepareToPlay();
        this.iosPlayer = player;
        this._durationSeconds = Number(player.duration || 0);
        this.applyVolumeToIos();
        player.rate = this._playbackRate;
        if (startSeconds > 0) {
          player.currentTime = startSeconds;
        }
        if (!startPaused) {
          player.play();
        }
      } else {
        this._durationSeconds = 180;
      }

      this._positionSeconds = startSeconds;
      this._isPlaying = !startPaused;
      this._isPaused = startPaused;
      if (!startPaused) {
        this.startPolling();
      }
      this.emitState();
    } catch (err) {
      this._isPlaying = false;
      this._isPaused = true;
      this.playbackFailedSubject.next({
        filePath,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  private applyVolumeToIos(): void {
    const effective = Math.max(0, Math.min(1, this._volume * this._replayGainMultiplier));
    if (this.iosPlayer) {
      try {
        this.iosPlayer.volume = effective;
      } catch {
        // Ignore
      }
    }
  }

  private startPolling(): void {
    if (this._pollTimer !== null) {
      return;
    }
    this._pollTimer = setInterval(() => {
      if (this.rustHandle && this.rustJni) {
        this.pollStatusNow();
        return;
      }
      if (!this._isPlaying || this._isPaused) return;
      if (this.iosPlayer) {
        try {
          this._positionSeconds = Number(this.iosPlayer.currentTime || 0);
          if (!this.iosPlayer.playing && this._positionSeconds >= this._durationSeconds - 0.25) {
            this._isPlaying = false;
            this._isPaused = true;
            this.playbackFinishedSubject.next();
            return;
          }
        } catch {
          // Ignore
        }
      }
      this.emitState();
    }, this.pollIntervalMs);
  }

  private stopPolling(): void {
    if (this._pollTimer !== null) {
      clearInterval(this._pollTimer);
      this._pollTimer = null;
    }
  }

  private releaseIosPlayer(): void {
    if (this.iosPlayer) {
      try {
        this.iosPlayer.stop();
      } catch {
        // Ignore
      }
      this.iosPlayer = null;
    }
  }

  private emitState(): void {
    this.stateChangedSubject.next({
      positionSeconds: this._positionSeconds,
      durationSeconds: this._durationSeconds,
      isPlaying: this._isPlaying,
      isPaused: this._isPaused,
    });
  }
}
