import {
  ChangeDetectionStrategy,
  Component,
  NO_ERRORS_SCHEMA,
  ViewEncapsulation,
  computed,
  signal,
} from '@angular/core';
import {
  AppearanceService,
  PlaybackService,
  TranslatorService,
} from '@dyad/core';
import {
  DpIconComponent,
  DpIconTextButtonComponent,
} from '@dyad/ui';
import { PlayerMediaHelperService } from './player-media-helper.service';

/**
 * Friendly idle state shown on Now Playing when the queue is empty or stopped.
 */
@Component({
  selector: 'dp-now-playing-nothing-playing',
  standalone: true,
  imports: [DpIconComponent, DpIconTextButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: `
    <div class="dp-np-idle">
      <div class="dp-np-idle-badge" [style.borderColor]="accentColor()">
        <dp-icon name="las la-compact-disc" [size]="48" [color]="accentColor()" />
      </div>

      <span class="dp-np-idle-title">{{ t('nothing-is-playing', 'Nothing is playing') }}</span>
      <span class="dp-np-idle-subtitle">{{ statusSubtitle() }}</span>

      <div class="dp-np-idle-actions">
        <dp-icon-text-button
          icon="las la-play"
          [disabled]="isBusy()"
          (pressed)="playAll()"
        >{{ t('play-all', 'Play all') }}</dp-icon-text-button>

        <dp-icon-text-button
          icon="las la-random"
          [disabled]="isBusy()"
          (pressed)="shuffleAll()"
        >{{ t('shuffle-all', 'Shuffle all') }}</dp-icon-text-button>
      </div>
    </div>
  `,
  styles: [
    `
      dp-now-playing-nothing-playing {
        display: flex;
        flex-direction: column;
        flex-grow: 1;
        width: 100%;
        height: 100%;
      }

      .dp-np-idle {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        flex-grow: 1;
        width: 100%;
        height: 100%;
        gap: 14;
        padding: 32;
      }

      .dp-np-idle-badge {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 96;
        height: 96;
        border-radius: 48;
        border-width: 1;
        border-color: var(--dp-border-accent);
        background-color: var(--dp-surface-2);
      }

      .dp-np-idle-title {
        font-size: 24;
        font-weight: 700;
        letter-spacing: -0.02em;
        color: var(--dp-text-primary);
      }

      .dp-np-idle-subtitle {
        font-size: 13;
        color: var(--dp-text-secondary);
      }

      .dp-np-idle-actions {
        display: flex;
        flex-direction: row;
        align-items: center;
        justify-content: center;
        gap: 12;
        margin-top: 8;
      }
    `,
  ],
})
export class NowPlayingNothingPlayingComponent {
  readonly isBusy = signal<boolean>(false);
  private readonly emptyLibraryNotice = signal<boolean>(false);

  readonly accentColor = computed(
    () => this.appearanceService.tokens()['--theme-accent-color'] ?? '#4883e0',
  );

  readonly statusSubtitle = computed<string>(() => {
    if (this.emptyLibraryNotice()) {
      return this.t('no-folders-in-collection', 'Add music folders to start playing your collection');
    }
    return this.t('playing-with-dyad', 'Start playback from your collection or pick an action below');
  });

  constructor(
    private readonly playbackService: PlaybackService,
    private readonly mediaHelper: PlayerMediaHelperService,
    private readonly appearanceService: AppearanceService,
    private readonly translator: TranslatorService,
  ) {}

  t(key: string, fallback: string): string {
    const val = this.translator.get(key);
    return val === key ? fallback : val;
  }

  async playAll(): Promise<void> {
    await this.startAllTracks(false);
  }

  async shuffleAll(): Promise<void> {
    await this.startAllTracks(true);
  }

  private async startAllTracks(shuffle: boolean): Promise<void> {
    if (this.isBusy()) return;
    this.isBusy.set(true);
    try {
      const tracks = this.mediaHelper.getAllVisibleTrackModels();
      if (tracks.length === 0) {
        this.emptyLibraryNotice.set(true);
        return;
      }
      this.emptyLibraryNotice.set(false);
      if (this.playbackService.isShuffled !== shuffle) {
        this.playbackService.toggleIsShuffled();
      }
      await this.playbackService.enqueueAndPlayTracksAsync(tracks);
    } finally {
      this.isBusy.set(false);
    }
  }
}
