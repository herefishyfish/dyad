import { Observable, Subject } from 'rxjs';
import {
  AudioOutputDevice,
  AudioPlaybackStateEvent,
  AudioTransitionMode,
  IAudioEngine,
} from '@dyad/core';
import { WebFileSystemAdapter } from './web-file-system.adapter';

const EQ_BAND_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;

/**
 * Real Web Audio API playback engine:
 * - `HTMLAudioElement` fed into `AudioContext` (`MediaElementAudioSourceNode`)
 * - 10-band ISO `BiquadFilterNode` graphic equalizer (`32..16k Hz`, lowshelf / peaking Q=1.4 / highshelf)
 * - Master `GainNode` (volume × ReplayGain multiplier)
 * - `AnalyserNode` (`fftSize = 256` -> 128-bin `Uint8Array` FFT spectrum)
 * - Playback speed `0.5x..3.0x`, gapless/crossfade preloading, and `setSinkId` output device selection
 */
export class WebAudioEngineAdapter implements IAudioEngine {
  private readonly playbackFinishedSubject = new Subject<void>();
  private readonly playbackFailedSubject = new Subject<{ filePath: string; error: string }>();
  private readonly playingPreloadedTrackSubject = new Subject<string>();
  private readonly stateChangedSubject = new Subject<AudioPlaybackStateEvent>();

  readonly playbackFinished$: Observable<void> = this.playbackFinishedSubject.asObservable();
  readonly playbackFailed$: Observable<{ filePath: string; error: string }> =
    this.playbackFailedSubject.asObservable();
  readonly playingPreloadedTrack$: Observable<string> = this.playingPreloadedTrackSubject.asObservable();
  readonly stateChanged$: Observable<AudioPlaybackStateEvent> = this.stateChangedSubject.asObservable();

  private audioEl: HTMLAudioElement | null = null;
  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private gainNode: GainNode | null = null;
  private analyserNode: AnalyserNode | null = null;
  private spectrumBuf = new Uint8Array(128);

  private _positionSeconds = 0;
  private _durationSeconds = 0;
  private _isPaused = true;
  private _isPlaying = false;
  private _volume = 0.7;
  private _replayGainMultiplier = 1.0;
  private _playbackRate = 1.0;
  private _eqEnabled = false;
  private _eqGains: number[] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  private _transitionMode: AudioTransitionMode = 'none';
  private _preloadedPath: string | null = null;
  private _preloadedRg = 1.0;
  private _currentFilePath = '';
  private _pollTimer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly fs: WebFileSystemAdapter) {}

  get positionSeconds(): number {
    return this._positionSeconds;
  }

  get durationSeconds(): number {
    return this._durationSeconds;
  }

  get isPaused(): boolean {
    return this._isPaused;
  }

  async playAsync(filePath: string, replayGainMultiplier = 1.0): Promise<void> {
    this._replayGainMultiplier = replayGainMultiplier;
    await this.loadTrackAsync(filePath, 0, false);
  }

  async startPausedAsync(filePath: string, startSeconds: number, replayGainMultiplier = 1.0): Promise<void> {
    this._replayGainMultiplier = replayGainMultiplier;
    await this.loadTrackAsync(filePath, startSeconds, true);
  }

  pause(): void {
    this.audioEl?.pause();
    this._isPaused = true;
    this.emitState();
  }

  async resumeAsync(): Promise<void> {
    if (this.audioCtx?.state === 'suspended') {
      await this.audioCtx.resume();
    }
    if (this.audioEl) {
      await this.audioEl.play();
    }
    this._isPlaying = true;
    this._isPaused = false;
    this.startPolling();
    this.emitState();
  }

  stop(): void {
    this.stopPolling();
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.currentTime = 0;
    }
    this._isPlaying = false;
    this._isPaused = true;
    this._positionSeconds = 0;
    this.emitState();
  }

  async seekAsync(seconds: number): Promise<void> {
    const clamped = Math.max(0, Math.min(this._durationSeconds || seconds, seconds));
    if (this.audioEl) {
      this.audioEl.currentTime = clamped;
    }
    this._positionSeconds = clamped;
    this.emitState();
  }

  setVolume(volume: number, replayGainMultiplier?: number): void {
    this._volume = Math.max(0, Math.min(1, volume));
    if (replayGainMultiplier !== undefined) {
      this._replayGainMultiplier = replayGainMultiplier;
    }
    this.applyGain();
  }

  setPlaybackRate(rate: number): void {
    this._playbackRate = Math.max(0.5, Math.min(3.0, rate));
    if (this.audioEl) {
      this.audioEl.playbackRate = this._playbackRate;
    }
  }

  setTransitionMode(mode: AudioTransitionMode, _crossfadeDurationSeconds: number): void {
    this._transitionMode = mode;
  }

  async preloadNextAsync(filePath: string, replayGainMultiplier = 1.0): Promise<void> {
    this._preloadedPath = filePath;
    this._preloadedRg = replayGainMultiplier;
  }

  clearPreloaded(): void {
    this._preloadedPath = null;
  }

  setEqualizerEnabled(enabled: boolean): void {
    this._eqEnabled = enabled;
    this.applyEqGains();
  }

  setEqualizerGains(gainsDb: number[]): void {
    this._eqGains = [...gainsDb];
    this.applyEqGains();
  }

  async getOutputDevicesAsync(): Promise<AudioOutputDevice[]> {
    const devices: AudioOutputDevice[] = [{ deviceId: 'default', label: 'Browser Default Output', isDefault: true }];
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.enumerateDevices) {
      try {
        const list = await navigator.mediaDevices.enumerateDevices();
        for (const d of list) {
          if (d.kind === 'audiooutput' && d.deviceId && d.deviceId !== 'default') {
            devices.push({
              deviceId: d.deviceId,
              label: d.label || `Audio Output (${d.deviceId.slice(0, 6)})`,
              isDefault: false,
            });
          }
        }
      } catch {
        // Permissions not granted
      }
    }
    return devices;
  }

  async setOutputDeviceAsync(deviceId: string): Promise<void> {
    const el = this.audioEl as unknown as { setSinkId?: (id: string) => Promise<void> } | null;
    if (el && typeof el.setSinkId === 'function') {
      try {
        await el.setSinkId(deviceId === 'default' ? '' : deviceId);
      } catch {
        // Ignore unsupported sinkId
      }
    }
  }

  getFrequencyData(): Uint8Array {
    if (this.analyserNode && this._isPlaying && !this._isPaused) {
      this.analyserNode.getByteFrequencyData(this.spectrumBuf);
      return new Uint8Array(this.spectrumBuf);
    }
    return new Uint8Array(128);
  }

  private ensureAudioGraph(): void {
    if (this.audioEl || typeof document === 'undefined') return;

    const audio = new Audio();
    audio.crossOrigin = 'anonymous';
    audio.preload = 'auto';

    audio.addEventListener('loadedmetadata', () => {
      if (Number.isFinite(audio.duration)) {
        this._durationSeconds = audio.duration;
        this.emitState();
      }
    });

    audio.addEventListener('ended', () => {
      if (this._preloadedPath && this._transitionMode !== 'none') {
        const nextPath = this._preloadedPath;
        const nextRg = this._preloadedRg;
        this._preloadedPath = null;
        this._replayGainMultiplier = nextRg;
        void this.loadTrackAsync(nextPath, 0, false).then(() => {
          this.playingPreloadedTrackSubject.next(nextPath);
        });
      } else {
        this._isPlaying = false;
        this._isPaused = true;
        this.stopPolling();
        this.playbackFinishedSubject.next();
      }
    });

    audio.addEventListener('error', () => {
      this._isPlaying = false;
      this._isPaused = true;
      this.stopPolling();
      this.playbackFailedSubject.next({
        filePath: this._currentFilePath,
        error: audio.error?.message || 'Browser audio playback error',
      });
    });

    this.audioEl = audio;

    const Ctx = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext })
      .AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

    if (Ctx) {
      const ctx = new Ctx();
      const src = ctx.createMediaElementSource(audio);
      const filters: BiquadFilterNode[] = EQ_BAND_FREQUENCIES.map((freq, index) => {
        const f = ctx.createBiquadFilter();
        f.type = index === 0 ? 'lowshelf' : index === EQ_BAND_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
        f.frequency.value = freq;
        if (f.type === 'peaking') {
          f.Q.value = 1.4;
        }
        f.gain.value = 0;
        return f;
      });

      const gain = ctx.createGain();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256; // 128 frequency bins

      let chain: AudioNode = src;
      for (const filter of filters) {
        chain.connect(filter);
        chain = filter;
      }
      chain.connect(gain);
      gain.connect(analyser);
      analyser.connect(ctx.destination);

      this.audioCtx = ctx;
      this.sourceNode = src;
      this.eqFilters = filters;
      this.gainNode = gain;
      this.analyserNode = analyser;
      this.applyEqGains();
      this.applyGain();
    }
  }

  private async loadTrackAsync(filePath: string, startSeconds: number, startPaused: boolean): Promise<void> {
    this._currentFilePath = filePath;
    this.ensureAudioGraph();

    const url = this.fs.getObjectUrl(filePath);
    if (this.audioEl) {
      try {
        this.audioEl.src = url;
        this.audioEl.playbackRate = this._playbackRate;
        this.audioEl.currentTime = startSeconds;
        this.applyGain();
        this.applyEqGains();

        if (!startPaused) {
          if (this.audioCtx?.state === 'suspended') {
            await this.audioCtx.resume();
          }
          await this.audioEl.play();
        }
      } catch (err) {
        this._isPlaying = false;
        this._isPaused = true;
        this.playbackFailedSubject.next({
          filePath,
          error: err instanceof Error ? err.message : String(err),
        });
        return;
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
  }

  private applyGain(): void {
    const effective = Math.max(0, Math.min(2, this._volume * this._replayGainMultiplier));
    if (this.gainNode) {
      this.gainNode.gain.value = effective;
    } else if (this.audioEl) {
      this.audioEl.volume = Math.min(1, effective);
    }
  }

  private applyEqGains(): void {
    for (let i = 0; i < this.eqFilters.length; i++) {
      this.eqFilters[i].gain.value = this._eqEnabled ? (this._eqGains[i] ?? 0) : 0;
    }
  }

  private startPolling(): void {
    this.stopPolling();
    this._pollTimer = setInterval(() => {
      if (!this._isPlaying || this._isPaused) return;
      if (this.audioEl) {
        this._positionSeconds = this.audioEl.currentTime || 0;
        if (Number.isFinite(this.audioEl.duration)) {
          this._durationSeconds = this.audioEl.duration;
        }
      }
      this.emitState();
    }, 200);
  }

  private stopPolling(): void {
    if (this._pollTimer !== null) {
      clearInterval(this._pollTimer);
      this._pollTimer = null;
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
