import { Inject, Injectable, OnDestroy, Optional, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import {
  DYAD_DESKTOP_WINDOW,
  DYAD_FILE_SYSTEM,
  DYAD_LOGGER,
  DYAD_SYSTEM_INTEGRATION,
  IDesktopWindow,
  IFileSystem,
  ILogger,
  ISystemIntegration,
} from '../adapters/platform-adapters';
import { MemoryLogger } from '../adapters/in-memory-adapters';
import { TrackRepository } from '../data/repositories';
import { DYAD_CONSTANTS } from '../models/constants';
import { AudioVisualizerStyle, NotificationMessage, NotificationSeverity, Track } from '../models/domain.models';
import { SettingsService } from '../settings/settings.service';
import { DiscordPresenceService } from './online.services';
import { PlaybackService } from './playback.service';

// ---------------------------------------------------------------------------
// 1. NotificationService (in-app top banner queue)
// ---------------------------------------------------------------------------
@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly activeNotificationSignal = signal<NotificationMessage | undefined>(undefined);
  readonly activeNotification = this.activeNotificationSignal.asReadonly();
  private dismissTimer: ReturnType<typeof setTimeout> | undefined;

  show(
    message: string,
    options?: {
      icon?: string;
      severity?: NotificationSeverity;
      animateIcon?: boolean;
      dismissible?: boolean;
      autoDismissMs?: number;
      actionLabel?: string;
      actionUrl?: string;
    }
  ): void {
    this.clearTimer();
    this.activeNotificationSignal.set({
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      icon: options?.icon ?? 'las la-info-circle',
      message,
      severity: options?.severity ?? 'info',
      animateIcon: options?.animateIcon ?? false,
      dismissible: options?.dismissible ?? true,
      actionLabel: options?.actionLabel,
      actionUrl: options?.actionUrl,
    });

    if (options?.autoDismissMs && options.autoDismissMs > 0) {
      this.dismissTimer = setTimeout(() => this.dismiss(), options.autoDismissMs);
    }
  }

  dismiss(): void {
    this.clearTimer();
    this.activeNotificationSignal.set(undefined);
  }

  private clearTimer(): void {
    if (this.dismissTimer !== undefined) {
      clearTimeout(this.dismissTimer);
      this.dismissTimer = undefined;
    }
  }
}

// ---------------------------------------------------------------------------
// 2. SearchService
// ---------------------------------------------------------------------------
@Injectable({ providedIn: 'root' })
export class SearchService implements OnDestroy {
  static readonly DEFAULT_DEBOUNCE_MS = 90;

  private readonly searchTextSignal = signal<string>('');
  private readonly debouncedSearchTextSignal = signal<string>('');
  private debounceTimer: ReturnType<typeof setTimeout> | undefined;

  /** Immediate input value for search boxes and synchronous callers. */
  readonly searchText = this.searchTextSignal.asReadonly();

  /**
   * Debounced (90 ms) search query for expensive collection filtering.
   * Flushes immediately when cleared to empty/whitespace so Escape / Clear is instant.
   */
  readonly debouncedSearchText = this.debouncedSearchTextSignal.asReadonly();

  setSearchText(text: string, debounceMs: number = SearchService.DEFAULT_DEBOUNCE_MS): void {
    const next = text ?? '';
    this.searchTextSignal.set(next);
    this.clearDebounceTimer();

    if (next.trim().length === 0 || debounceMs <= 0) {
      this.debouncedSearchTextSignal.set(next);
      return;
    }

    if (this.debouncedSearchTextSignal() === next) {
      return;
    }

    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = undefined;
      this.debouncedSearchTextSignal.set(this.searchTextSignal());
    }, debounceMs);
  }

  clear(): void {
    this.clearDebounceTimer();
    this.searchTextSignal.set('');
    this.debouncedSearchTextSignal.set('');
  }

  get hasSearchText(): boolean {
    return this.searchTextSignal().trim().length > 0;
  }

  ngOnDestroy(): void {
    this.clearDebounceTimer();
  }

  private clearDebounceTimer(): void {
    if (this.debounceTimer !== undefined) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = undefined;
    }
  }
}

// ---------------------------------------------------------------------------
// 3. RatingBackupService
// ---------------------------------------------------------------------------
interface RatingBackupEntry {
  safePath: string;
  newRating: number;
  love: number;
}

@Injectable({ providedIn: 'root' })
export class RatingBackupService {
  private readonly logger: ILogger;

  constructor(
    @Optional() private readonly trackRepository?: TrackRepository,
    @Optional() @Inject(DYAD_FILE_SYSTEM) private readonly fs?: IFileSystem,
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
    @Optional() @Inject(DYAD_LOGGER) logger?: ILogger
  ) {
    this.logger = logger ?? new MemoryLogger();
  }

  getBackupFilePath(): string {
    if (!this.fs || !this.system) return '';
    return this.fs.combinePath([this.system.getApplicationDataDirectory(), 'RatingsBackup', 'ratings-backup.json']);
  }

  backupRatings(tracks?: readonly Track[]): number {
    if (!this.fs || !this.system) return 0;
    const source = tracks ?? this.trackRepository?.getVisibleTracks() ?? [];
    const entries: RatingBackupEntry[] = source
      .filter((t) => t.newRating > 0 || t.love !== 0)
      .map((t) => ({ safePath: t.safePath, newRating: t.newRating, love: t.love }));

    const filePath = this.getBackupFilePath();
    this.fs.ensureDir(this.fs.getDirectoryPath(filePath));
    this.fs.writeText(filePath, JSON.stringify(entries, null, 2));
    return entries.length;
  }

  restoreRatings(): number {
    if (!this.fs || !this.system || !this.trackRepository) return 0;
    const filePath = this.getBackupFilePath();
    if (!this.fs.exists(filePath)) return 0;

    try {
      const entries = JSON.parse(this.fs.readText(filePath)) as RatingBackupEntry[];
      if (!Array.isArray(entries)) return 0;

      let restored = 0;
      for (const entry of entries) {
        const track = this.trackRepository.getTrackByPath(entry.safePath);
        if (!track) continue;
        if (entry.newRating > 0 && track.newRating === 0) {
          this.trackRepository.updateRating(track.trackId, entry.newRating);
          restored += 1;
        }
        if (entry.love !== 0 && track.love === 0) {
          this.trackRepository.updateLove(track.trackId, entry.love);
        }
      }
      return restored;
    } catch (err) {
      this.logger.error(err, 'Failed restoring ratings backup', 'RatingBackupService', 'restoreRatings');
      return 0;
    }
  }
}

// ---------------------------------------------------------------------------
// 4. AudioVisualizerService
// ---------------------------------------------------------------------------
@Injectable({ providedIn: 'root' })
export class AudioVisualizerService {
  readonly styles = DYAD_CONSTANTS.visualizerStyles;
  readonly frameRates = DYAD_CONSTANTS.visualizerFrameRates;

  constructor(private readonly settings: SettingsService) {}

  get showAudioVisualizer(): boolean {
    return this.settings.get('showAudioVisualizer');
  }

  set showAudioVisualizer(value: boolean) {
    this.settings.set('showAudioVisualizer', value);
  }

  get selectedStyle(): AudioVisualizerStyle {
    const raw = this.settings.get('audioVisualizerStyle') as AudioVisualizerStyle;
    return this.styles.includes(raw) ? raw : 'flames';
  }

  set selectedStyle(style: AudioVisualizerStyle) {
    this.settings.set('audioVisualizerStyle', style);
  }

  get selectedFrameRate(): number {
    const raw = this.settings.get('audioVisualizerFrameRate');
    return this.frameRates.includes(raw) ? raw : 10;
  }

  set selectedFrameRate(fps: number) {
    this.settings.set('audioVisualizerFrameRate', fps);
  }

  cycleStyle(): AudioVisualizerStyle {
    const idx = this.styles.indexOf(this.selectedStyle);
    const next = this.styles[(idx + 1) % this.styles.length];
    this.selectedStyle = next;
    return next;
  }
}

// ---------------------------------------------------------------------------
// 5. LifetimeService (graceful shutdown flush)
// ---------------------------------------------------------------------------
@Injectable({ providedIn: 'root' })
export class LifetimeService {
  private subs = new Subscription();
  private initialized = false;
  private closingTasksPerformed = false;

  constructor(
    private readonly playbackService: PlaybackService,
    @Optional() private readonly discordService?: DiscordPresenceService,
    @Optional() @Inject(DYAD_DESKTOP_WINDOW) private readonly desktopWindow?: IDesktopWindow
  ) {}

  initialize(): void {
    if (this.initialized || !this.desktopWindow) return;
    this.initialized = true;
    this.subs.add(
      this.desktopWindow.beforeClose$.subscribe(() => {
        try {
          this.performClosingTasks();
        } catch {
          // Ensure a closing task failure never blocks confirmClose()
        } finally {
          this.desktopWindow?.confirmClose();
        }
      })
    );
  }

  performClosingTasks(): void {
    if (this.closingTasksPerformed) return;
    this.closingTasksPerformed = true;
    try {
      this.playbackService.persistQueue();
    } finally {
      this.discordService?.clearPresence();
    }
  }

  dispose(): void {
    this.initialized = false;
    this.closingTasksPerformed = false;
    this.subs.unsubscribe();
    this.subs = new Subscription();
  }
}
