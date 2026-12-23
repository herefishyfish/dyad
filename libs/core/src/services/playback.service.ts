import { Inject, Injectable, Optional, signal } from '@angular/core';
import { Observable, Subject, Subscription } from 'rxjs';
import {
  DYAD_AUDIO_ENGINE,
  DYAD_LOGGER,
  DYAD_SYSTEM_INTEGRATION,
  IAudioEngine,
  ILogger,
  ISystemIntegration,
} from '../adapters/platform-adapters';
import { MemoryLogger, MockAudioEngine } from '../adapters/in-memory-adapters';
import {
  PlaylistSessionRepository,
  QueuedTrackRepository,
  TrackRepository,
} from '../data/repositories';
import {
  LoopMode,
  PlaybackProgress,
  PlaybackState,
  TrackModel,
} from '../models/domain.models';
import { SettingsService } from '../settings/settings.service';
import { FormatHelper } from '../utils/format-helper';
import { ReplayGainCalculator } from '../utils/replay-gain';

export class PlaybackQueue {
  private originalTracks: TrackModel[] = [];
  private orderedTracks: TrackModel[] = [];

  get tracks(): TrackModel[] {
    return [...this.originalTracks];
  }

  get tracksInPlaybackOrder(): TrackModel[] {
    return [...this.orderedTracks];
  }

  get numberOfTracks(): number {
    return this.orderedTracks.length;
  }

  setTracks(tracks: readonly TrackModel[], shuffle: boolean, startTrack?: TrackModel): TrackModel[] {
    this.originalTracks = [...tracks];
    if (shuffle) {
      this.orderedTracks = this.shuffleArray(this.originalTracks, startTrack);
    } else {
      this.orderedTracks = [...this.originalTracks];
    }
    return [...this.orderedTracks];
  }

  addTracks(tracks: readonly TrackModel[]): void {
    this.originalTracks.push(...tracks);
    this.orderedTracks.push(...tracks);
  }

  removeTracks(tracksToRemove: readonly TrackModel[]): void {
    const removePaths = new Set(tracksToRemove.map((t) => t.path.toLowerCase()));
    this.originalTracks = this.originalTracks.filter((t) => !removePaths.has(t.path.toLowerCase()));
    this.orderedTracks = this.orderedTracks.filter((t) => !removePaths.has(t.path.toLowerCase()));
  }

  clear(): void {
    this.originalTracks = [];
    this.orderedTracks = [];
  }

  moveTrackInPlaybackOrder(previousIndex: number, currentIndex: number): void {
    if (
      previousIndex < 0 ||
      currentIndex < 0 ||
      previousIndex >= this.orderedTracks.length ||
      currentIndex >= this.orderedTracks.length ||
      previousIndex === currentIndex
    ) {
      return;
    }
    const [moved] = this.orderedTracks.splice(previousIndex, 1);
    this.orderedTracks.splice(currentIndex, 0, moved);
  }

  shuffle(currentTrack?: TrackModel): void {
    this.orderedTracks = this.shuffleArray(this.originalTracks, currentTrack);
  }

  unShuffle(): void {
    this.orderedTracks = [...this.originalTracks];
  }

  getFirstTrack(): TrackModel | undefined {
    return this.orderedTracks[0];
  }

  getNextTrack(currentTrack: TrackModel | undefined, allowWrapAround: boolean): TrackModel | undefined {
    if (this.orderedTracks.length === 0) return undefined;
    if (!currentTrack) return this.orderedTracks[0];
    const idx = this.orderedTracks.findIndex((t) => t.path === currentTrack.path);
    if (idx < 0) return this.orderedTracks[0];
    if (idx < this.orderedTracks.length - 1) return this.orderedTracks[idx + 1];
    return allowWrapAround ? this.orderedTracks[0] : undefined;
  }

  getPreviousTrack(currentTrack: TrackModel | undefined, allowWrapAround: boolean): TrackModel | undefined {
    if (this.orderedTracks.length === 0) return undefined;
    if (!currentTrack) return this.orderedTracks[0];
    const idx = this.orderedTracks.findIndex((t) => t.path === currentTrack.path);
    if (idx < 0) return this.orderedTracks[0];
    if (idx > 0) return this.orderedTracks[idx - 1];
    return allowWrapAround ? this.orderedTracks[this.orderedTracks.length - 1] : undefined;
  }

  private shuffleArray(source: readonly TrackModel[], keepFirst?: TrackModel): TrackModel[] {
    const copy = [...source];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    if (keepFirst) {
      const idx = copy.findIndex((t) => t.path === keepFirst.path);
      if (idx > 0) {
        const [item] = copy.splice(idx, 1);
        copy.unshift(item);
      }
    }
    return copy;
  }
}

@Injectable({ providedIn: 'root' })
export class PlaybackService {
  private readonly audioEngine: IAudioEngine;
  private readonly logger: ILogger;
  private readonly queue = new PlaybackQueue();
  private readonly subs = new Subscription();

  private readonly playbackStartedSubject = new Subject<{ track: TrackModel; isPlayingPrevious: boolean }>();
  private readonly playbackPausedSubject = new Subject<void>();
  private readonly playbackResumedSubject = new Subject<void>();
  private readonly playbackStoppedSubject = new Subject<void>();
  private readonly playbackSkippedSubject = new Subject<void>();
  private readonly progressChangedSubject = new Subject<PlaybackProgress>();

  readonly playbackStarted$: Observable<{ track: TrackModel; isPlayingPrevious: boolean }> =
    this.playbackStartedSubject.asObservable();
  readonly playbackPaused$: Observable<void> = this.playbackPausedSubject.asObservable();
  readonly playbackResumed$: Observable<void> = this.playbackResumedSubject.asObservable();
  readonly playbackStopped$: Observable<void> = this.playbackStoppedSubject.asObservable();
  readonly playbackSkipped$: Observable<void> = this.playbackSkippedSubject.asObservable();
  readonly progressChanged$: Observable<PlaybackProgress> = this.progressChangedSubject.asObservable();

  private _currentTrack: TrackModel | undefined;
  private _isPlaying = false;
  private _canPause = false;
  private _canResume = true;
  private _volume = 0.5;
  private _volumeBeforeMute = 0.5;
  private _loopMode: LoopMode = LoopMode.None;
  private _isShuffled = false;
  private _playbackSpeed = 1;
  private _progress: PlaybackProgress = {
    progressSeconds: 0,
    totalSeconds: 0,
    progressPercent: 0,
    timeRemainingSeconds: 0,
  };
  private _activePlaylistPath: string | undefined;
  private _preloadTimer: ReturnType<typeof setTimeout> | undefined;

  private readonly stateSignal = signal<PlaybackState>(this.buildStateSnapshot());
  readonly state = this.stateSignal.asReadonly();

  constructor(
    private readonly settings: SettingsService,
    @Optional() @Inject(DYAD_AUDIO_ENGINE) audioEngine?: IAudioEngine,
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
    @Optional() private readonly trackRepository?: TrackRepository,
    @Optional() private readonly queuedTrackRepository?: QueuedTrackRepository,
    @Optional() private readonly playlistSessionRepository?: PlaylistSessionRepository,
    @Optional() @Inject(DYAD_LOGGER) logger?: ILogger
  ) {
    this.audioEngine = audioEngine ?? new MockAudioEngine();
    this.logger = logger ?? new MemoryLogger();

    this._volume = this.settings.get('volume');
    this._loopMode = this.loopModeFromSetting(this.settings.get('playbackControlsLoop'));
    this._isShuffled = Boolean(this.settings.get('playbackControlsShuffle'));

    this.syncTransitionMode();
    this.applyEffectiveVolume();
    this.audioEngine.setPlaybackRate(this._playbackSpeed);

    this.subs.add(
      this.audioEngine.playbackFinished$.subscribe(() => {
        void this.handleTrackFinishedAsync();
      })
    );
    this.subs.add(
      this.audioEngine.playingPreloadedTrack$.subscribe((filePath) => {
        void this.handlePreloadedTrackActiveAsync(filePath);
      })
    );
    this.subs.add(
      this.audioEngine.stateChanged$.subscribe((ev) => {
        this.updateProgress(ev.positionSeconds, ev.durationSeconds);
      })
    );
    if (this.system) {
      this.subs.add(
        this.system.mediaCommand$.subscribe((cmd) => {
          if (cmd === 'play') void this.resumeAsync();
          else if (cmd === 'pause') this.pause();
          else if (cmd === 'togglePlayPause') void this.togglePlaybackAsync();
          else if (cmd === 'next') void this.playNextAsync();
          else if (cmd === 'previous') void this.playPreviousAsync();
          else if (cmd === 'stop') this.stopPlayback();
        })
      );
      if (this.system.mediaSeek$) {
        this.subs.add(
          this.system.mediaSeek$.subscribe((seconds) => {
            if (Number.isFinite(seconds) && seconds >= 0) {
              void this.skipToSecondsAsync(seconds);
            }
          })
        );
      }
    }
    this.emitState();
  }

  get currentTrack(): TrackModel | undefined {
    return this._currentTrack;
  }
  get isPlaying(): boolean {
    return this._isPlaying;
  }
  get canPause(): boolean {
    return this._canPause;
  }
  get canResume(): boolean {
    return this._canResume;
  }
  get volume(): number {
    return this._volume;
  }
  set volume(v: number) {
    this.setVolume(v);
  }
  get loopMode(): LoopMode {
    return this._loopMode;
  }
  get isShuffled(): boolean {
    return this._isShuffled;
  }
  get playbackSpeed(): number {
    return this._playbackSpeed;
  }
  set playbackSpeed(v: number) {
    this.setPlaybackSpeed(v);
  }
  get progress(): PlaybackProgress {
    return this._progress;
  }
  get playbackQueue(): TrackModel[] {
    return this.queue.tracksInPlaybackOrder;
  }

  syncTransitionMode(): void {
    const mode = this.settings.get('useCrossfade')
      ? 'crossfade'
      : this.settings.get('useGaplessPlayback')
        ? 'gapless'
        : 'none';
    this.audioEngine.setTransitionMode(mode, this.settings.get('crossfadeDuration'));
  }

  async enqueueAndPlayTracksAsync(tracks: readonly TrackModel[], startTrack?: TrackModel, playlistPath?: string): Promise<void> {
    if (tracks.length === 0) return;
    this._activePlaylistPath = playlistPath;
    this.queue.setTracks(tracks, this._isShuffled, startTrack);
    const toPlay = startTrack ?? this.queue.getFirstTrack();
    if (toPlay) {
      await this.stopAndPlayAsync(toPlay, false);
    }
    this.persistQueue();
  }

  addTracksToQueue(tracks: readonly TrackModel[]): void {
    if (tracks.length === 0) return;
    this.queue.addTracks(tracks);
    this.persistQueue();
    this.emitState();
  }

  removeFromQueue(tracks: readonly TrackModel[]): void {
    if (tracks.length === 0) return;
    this.queue.removeTracks(tracks);
    this.persistQueue();
    this.emitState();
  }

  clearQueue(): void {
    this.queue.clear();
    this.persistQueue();
    this.emitState();
  }

  reorderQueue(previousIndex: number, currentIndex: number): void {
    this.queue.moveTrackInPlaybackOrder(previousIndex, currentIndex);
    this.persistQueue();
    this.emitState();
  }

  async playQueuedTrackAsync(track: TrackModel): Promise<void> {
    await this.stopAndPlayAsync(track, false);
  }

  toggleLoopMode(): LoopMode {
    if (this._loopMode === LoopMode.None) {
      this._loopMode = LoopMode.All;
      this.settings.set('playbackControlsLoop', 2);
    } else if (this._loopMode === LoopMode.All) {
      this._loopMode = LoopMode.One;
      this.settings.set('playbackControlsLoop', 1);
    } else {
      this._loopMode = LoopMode.None;
      this.settings.set('playbackControlsLoop', 0);
    }
    this.schedulePreload();
    this.emitState();
    return this._loopMode;
  }

  toggleIsShuffled(): boolean {
    this._isShuffled = !this._isShuffled;
    if (this._isShuffled) {
      this.queue.shuffle(this._currentTrack);
    } else {
      this.queue.unShuffle();
    }
    this.settings.set('playbackControlsShuffle', this._isShuffled);
    this.persistQueue();
    this.schedulePreload();
    this.emitState();
    return this._isShuffled;
  }

  setVolume(volume: number): void {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0));
    this._volume = clamped;
    this.settings.set('volume', clamped);
    this.applyEffectiveVolume();
    this.emitState();
  }

  toggleMute(): void {
    if (this._volume === 0) {
      this.setVolume(this._volumeBeforeMute > 0 ? this._volumeBeforeMute : 0.5);
    } else {
      this._volumeBeforeMute = this._volume;
      this.setVolume(0);
    }
  }

  setPlaybackSpeed(rate: number): void {
    const clamped = Math.min(3, Math.max(0.5, Number.isFinite(rate) ? rate : 1));
    const stepped = Math.round((clamped - 0.5) / 0.05) * 0.05 + 0.5;
    this._playbackSpeed = Math.round(stepped * 100) / 100;
    this.audioEngine.setPlaybackRate(this._playbackSpeed);
    this.updateOsMediaState();
    this.emitState();
  }

  pause(): void {
    this.audioEngine.pause();
    this._canPause = false;
    this._canResume = true;
    this.updateOsMediaState();
    this.playbackPausedSubject.next();
    this.emitState();
  }

  async resumeAsync(): Promise<void> {
    if (!this._isPlaying) {
      const target = this._currentTrack ?? this.queue.getFirstTrack();
      if (target) {
        await this.stopAndPlayAsync(target, false);
      }
      return;
    }
    await this.audioEngine.resumeAsync();
    this._canPause = true;
    this._canResume = false;
    this.updateOsMediaState();
    this.playbackResumedSubject.next();
    this.emitState();
  }

  async togglePlaybackAsync(): Promise<void> {
    if (this._canPause) {
      this.pause();
    } else {
      await this.resumeAsync();
    }
  }

  stop(): void {
    this.clearPreloadTimer();
    this.audioEngine.stop();
    this._isPlaying = false;
    this._canPause = false;
    this._canResume = true;
    this._currentTrack = undefined;
    this.updateProgress(0, 0);
    this.system?.clearMediaMetadata();
    this.system?.setMediaPlaybackState('stopped', 0, 0, this._playbackSpeed);
    this.playbackStoppedSubject.next();
    this.emitState();
  }

  stopPlayback(): void {
    if (!this._currentTrack) return;
    this.clearPreloadTimer();
    this.audioEngine.stop();
    this._isPlaying = false;
    this._canPause = false;
    this._canResume = true;
    this.updateProgress(0, this._currentTrack.durationInSeconds);
    this.system?.setMediaPlaybackState('stopped', 0, this._currentTrack.durationInSeconds, this._playbackSpeed);
    this.playbackStoppedSubject.next();
    this.emitState();
  }

  async playNextAsync(): Promise<void> {
    this.increaseCountersBasedOnProgress();
    const allowWrap = this._loopMode === LoopMode.All;
    const next = this.queue.getNextTrack(this._currentTrack, allowWrap);
    if (next) {
      await this.stopAndPlayAsync(next, false);
    } else {
      this.stop();
    }
  }

  async playPreviousAsync(): Promise<void> {
    let target: TrackModel | undefined;
    if (this._currentTrack && this.audioEngine.positionSeconds > 3) {
      target = this._currentTrack;
    } else {
      const allowWrap = this._loopMode === LoopMode.All;
      target = this.queue.getPreviousTrack(this._currentTrack, allowWrap);
    }
    if (target) {
      await this.stopAndPlayAsync(target, true);
    } else {
      this.stop();
    }
  }

  async skipToSecondsAsync(seconds: number): Promise<void> {
    const total = this.audioEngine.durationSeconds || this._currentTrack?.durationInSeconds || 0;
    const clamped = Math.max(0, Math.min(total, seconds));
    await this.audioEngine.seekAsync(clamped);
    this.updateProgress(clamped, total);
    this.updateOsMediaState();
    this.playbackSkippedSubject.next();
  }

  async skipBySecondsAsync(deltaSeconds: number): Promise<void> {
    await this.skipToSecondsAsync(this._progress.progressSeconds + deltaSeconds);
  }

  async skipByFractionAsync(fraction: number): Promise<void> {
    const total = this.audioEngine.durationSeconds || this._currentTrack?.durationInSeconds || 0;
    await this.skipToSecondsAsync(Math.max(0, Math.min(1, fraction)) * total);
  }

  persistQueue(): void {
    if (!this.queuedTrackRepository) return;
    const queued = this.queue.tracksInPlaybackOrder.map((t, index) => ({
      path: t.path,
      safePath: t.path.toLowerCase(),
      isPlaying: this._currentTrack?.path === t.path ? 1 : 0,
      progressSeconds: this._currentTrack?.path === t.path ? Math.floor(this._progress.progressSeconds) : 0,
      orderId: index,
    }));
    this.queuedTrackRepository.saveQueuedTracks(queued);

    if (this._activePlaylistPath && this.playlistSessionRepository) {
      this.playlistSessionRepository.saveSession(
        {
          playlistPath: this._activePlaylistPath,
          loopMode: this._loopMode,
          isShuffled: this._isShuffled ? 1 : 0,
        },
        this.queue.tracksInPlaybackOrder.map((t, index) => ({
          playlistPath: this._activePlaylistPath!,
          path: t.path,
          orderId: index,
          isPlayed: this._currentTrack?.path === t.path ? 1 : 0,
        }))
      );
    }
  }

  async restoreQueueIfNeededAsync(resolveTrackByPath: (path: string) => TrackModel | undefined): Promise<void> {
    if (!this.settings.get('rememberPlaybackStateAfterRestart') || !this.queuedTrackRepository) {
      return;
    }
    const saved = this.queuedTrackRepository.getSavedQueuedTracks();
    if (saved.length === 0) return;

    const tracks: TrackModel[] = [];
    let playingTrack: TrackModel | undefined;
    let progressSeconds = 0;

    for (const q of saved) {
      const resolved = resolveTrackByPath(q.path);
      if (resolved) {
        tracks.push(resolved);
        if (q.isPlaying === 1) {
          playingTrack = resolved;
          progressSeconds = q.progressSeconds;
        }
      }
    }

    if (tracks.length === 0) return;
    this.queue.setTracks(tracks, false);

    if (playingTrack) {
      this._currentTrack = playingTrack;
      const rg = this.computeReplayGainFor(playingTrack);
      await this.audioEngine.startPausedAsync(playingTrack.path, progressSeconds, rg.multiplier);
      this._isPlaying = true;
      this._canPause = false;
      this._canResume = true;
      this.updateProgress(progressSeconds, playingTrack.durationInSeconds);
      this.emitState();
    }
  }

  computeReplayGainFor(track: TrackModel | undefined) {
    return ReplayGainCalculator.compute(track, {
      enabled: this.settings.get('useReplayGainNormalization'),
      mode: this.settings.get('replayGainMode') === 'album' ? 'album' : 'track',
      preAmpDb: this.settings.get('replayGainPreAmp'),
      preventClipping: this.settings.get('replayGainPreventClipping'),
    });
  }

  private async stopAndPlayAsync(track: TrackModel, isPlayingPrevious: boolean): Promise<void> {
    this.clearPreloadTimer();
    this.audioEngine.stop();
    await this.playTrackAsync(track, isPlayingPrevious);
  }

  private async playTrackAsync(track: TrackModel, isPlayingPrevious: boolean): Promise<void> {
    this.syncTransitionMode();
    const rg = this.computeReplayGainFor(track);
    await this.audioEngine.playAsync(track.path, rg.multiplier);
    this.onTrackBecameActive(track, isPlayingPrevious);
  }

  private onTrackBecameActive(track: TrackModel, isPlayingPrevious: boolean): void {
    this._currentTrack = track;
    this._isPlaying = true;
    this._canPause = true;
    this._canResume = false;

    this.applyEffectiveVolume();
    this.updateProgress(0, this.audioEngine.durationSeconds || track.durationInSeconds);

    this.system?.setMediaMetadata({
      title: track.title,
      artist: track.artists.join(', '),
      album: track.albumTitle,
      artworkPath: track.artworkId || undefined,
      durationSeconds: this.audioEngine.durationSeconds || track.durationInSeconds,
    });
    this.updateOsMediaState();

    this.playbackStartedSubject.next({ track, isPlayingPrevious });
    this.schedulePreload();
    this.emitState();
  }

  private async handleTrackFinishedAsync(): Promise<void> {
    this.incrementPlayCountForCurrentTrack();
    if (this._loopMode === LoopMode.One && this._currentTrack) {
      await this.playTrackAsync(this._currentTrack, false);
      return;
    }
    const next = this.queue.getNextTrack(this._currentTrack, this._loopMode === LoopMode.All);
    if (next) {
      await this.playTrackAsync(next, false);
    } else {
      this.stop();
    }
  }

  private async handlePreloadedTrackActiveAsync(filePath: string): Promise<void> {
    this.incrementPlayCountForCurrentTrack();
    if (this._loopMode === LoopMode.One && this._currentTrack) {
      await this.playTrackAsync(this._currentTrack, false);
      return;
    }
    const matched = this.queue.tracksInPlaybackOrder.find((t) => t.path === filePath);
    if (matched) {
      this.onTrackBecameActive(matched, false);
    }
  }

  private schedulePreload(): void {
    this.clearPreloadTimer();
    if (!this._currentTrack || this._loopMode === LoopMode.One) return;
    if (!this.settings.get('useGaplessPlayback') && !this.settings.get('useCrossfade')) return;

    const next = this.queue.getNextTrack(this._currentTrack, this._loopMode === LoopMode.All);
    if (!next) return;

    const delayMs = this.settings.get('useCrossfade') ? 500 : 2000;
    this._preloadTimer = setTimeout(() => {
      if (!this._currentTrack) return;
      const rg = this.computeReplayGainFor(next);
      void this.audioEngine.preloadNextAsync(next.path, rg.multiplier);
    }, delayMs);
  }

  private clearPreloadTimer(): void {
    if (this._preloadTimer !== undefined) {
      clearTimeout(this._preloadTimer);
      this._preloadTimer = undefined;
    }
  }

  private increaseCountersBasedOnProgress(): void {
    if (!this._currentTrack) return;
    if (this._progress.progressPercent <= 80) {
      this._currentTrack.skipCount += 1;
      this.trackRepository?.updateSkipCount(this._currentTrack.id, this._currentTrack.skipCount);
    } else {
      this.incrementPlayCountForCurrentTrack();
    }
  }

  private incrementPlayCountForCurrentTrack(): void {
    if (!this._currentTrack) return;
    this._currentTrack.playCount += 1;
    this._currentTrack.dateLastPlayed = FormatHelper.dateToTicks(Date.now());
    this.trackRepository?.updatePlayCountAndDateLastPlayed(
      this._currentTrack.id,
      this._currentTrack.playCount,
      this._currentTrack.dateLastPlayed
    );
  }

  private applyEffectiveVolume(): void {
    const rg = this.computeReplayGainFor(this._currentTrack);
    const logVol = ReplayGainCalculator.linearToLogarithmicVolume(this._volume);
    this.audioEngine.setVolume(logVol, rg.multiplier);
  }

  private updateProgress(positionSeconds: number, totalSeconds: number): void {
    const safeTotal = Math.max(0, Number.isFinite(totalSeconds) ? totalSeconds : 0);
    const safePos = Math.max(0, Math.min(safeTotal || positionSeconds, Number.isFinite(positionSeconds) ? positionSeconds : 0));
    const percent = safeTotal > 0 ? (safePos / safeTotal) * 100 : 0;
    this._progress = {
      progressSeconds: safePos,
      totalSeconds: safeTotal,
      progressPercent: percent,
      timeRemainingSeconds: Math.max(0, safeTotal - safePos),
    };
    this.progressChangedSubject.next(this._progress);
    this.emitState();
  }

  private updateOsMediaState(): void {
    const state = !this._isPlaying ? 'stopped' : this._canPause ? 'playing' : 'paused';
    this.system?.setMediaPlaybackState(state, this._progress.progressSeconds, this._progress.totalSeconds, this._playbackSpeed);
  }

  private loopModeFromSetting(val: number): LoopMode {
    if (val === 1) return LoopMode.One;
    if (val === 2) return LoopMode.All;
    return LoopMode.None;
  }

  private buildStateSnapshot(): PlaybackState {
    return {
      currentTrack: this._currentTrack,
      isPlaying: this._isPlaying,
      canPause: this._canPause,
      canResume: this._canResume,
      volume: this._volume,
      isMuted: this._volume === 0,
      loopMode: this._loopMode,
      isShuffled: this._isShuffled,
      playbackSpeed: this._playbackSpeed,
      progress: this._progress,
      queue: this.queue.tracksInPlaybackOrder,
    };
  }

  private emitState(): void {
    this.stateSignal.set(this.buildStateSnapshot());
  }

  dispose(): void {
    this.clearPreloadTimer();
    this.subs.unsubscribe();
  }
}
