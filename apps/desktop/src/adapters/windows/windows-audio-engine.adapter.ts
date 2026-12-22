import { Subject } from 'rxjs';
import {
  AudioOutputDevice,
  AudioPlaybackStateEvent,
  AudioTransitionMode,
  IAudioEngine,
} from '@dyad/core';
import { getDyadNative, NativeAudioBridge, toUint8Array } from './native-bridge.types';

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

export class WindowsAudioEngineAdapter implements IAudioEngine {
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
  private readonly bridgeOverride?: NativeAudioBridge;

  constructor(options?: { bridge?: NativeAudioBridge; pollIntervalMs?: number }) {
    this.bridgeOverride = options?.bridge;
    this.pollIntervalMs = options?.pollIntervalMs ?? 100;
    this.syncInitialSequences();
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

  private get bridge(): NativeAudioBridge {
    const b = this.bridgeOverride ?? getDyadNative()?.DyadAudioBridge?.Instance;
    if (!b) {
      throw new Error('DyadAudioBridge is not available in the current runtime.');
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
      // Ignore during lazy startup if native bridge is not yet loaded
    }
  }

  async playAsync(filePath: string, replayGainMultiplier = 1): Promise<void> {
    await this.bridge.PlayAsync(filePath, replayGainMultiplier);
    this.startPolling();
    this.pollStatusNow();
  }

  async startPausedAsync(filePath: string, startSeconds: number, replayGainMultiplier = 1): Promise<void> {
    await this.bridge.StartPausedAsync(filePath, startSeconds, replayGainMultiplier);
    this.pollStatusNow();
  }

  pause(): void {
    this.bridge.Pause();
    this.stopPolling();
    this.pollStatusNow();
  }

  async resumeAsync(): Promise<void> {
    await this.bridge.ResumeAsync();
    this.startPolling();
    this.pollStatusNow();
  }

  stop(): void {
    this.bridge.Stop();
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
    await this.bridge.SeekAsync(Math.max(0, seconds));
    this.pollStatusNow();
  }

  setVolume(volume: number, replayGainMultiplier = -1): void {
    this.bridge.SetVolume(volume, replayGainMultiplier);
  }

  setMute(muted: boolean): void {
    this.bridge.SetMute(muted);
  }

  setPlaybackRate(rate: number): void {
    this.bridge.SetPlaybackRate(rate);
  }

  setTransitionMode(mode: AudioTransitionMode, crossfadeDurationSeconds: number): void {
    this.bridge.SetTransitionModeName(mode, crossfadeDurationSeconds);
  }

  async preloadNextAsync(filePath: string, replayGainMultiplier = 1): Promise<void> {
    await this.bridge.PreloadNextAsync(filePath, replayGainMultiplier);
  }

  clearPreloaded(): void {
    this.bridge.ClearPreloaded();
  }

  setEqualizerEnabled(enabled: boolean): void {
    this.bridge.SetEqualizerEnabled(enabled);
  }

  setEqualizerGains(gainsDb: number[]): void {
    this.bridge.SetEqualizerGains(gainsDb);
  }

  async getOutputDevicesAsync(): Promise<AudioOutputDevice[]> {
    const raw = await this.bridge.GetDevicesJsonAsync();
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as AudioOutputDevice[]) : [];
    } catch {
      return [];
    }
  }

  async setOutputDeviceAsync(deviceId: string): Promise<void> {
    await this.bridge.SetOutputDeviceAsync(deviceId);
  }

  getFrequencyData(): Uint8Array {
    try {
      return toUint8Array(this.bridge.GetSpectrum(128));
    } catch {
      return new Uint8Array(128);
    }
  }

  /**
   * Reads a status snapshot immediately and emits any pending playback events.
   * Exposed publicly for deterministic testing and immediate UI sync.
   */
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
      const json = this.bridge.GetStatusJson();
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
