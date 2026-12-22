import {
  ChangeDetectionStrategy,
  Component,
  NO_ERRORS_SCHEMA,
  OnDestroy,
  inject,
  signal,
} from '@angular/core';
import { Subscription } from 'rxjs';
import {
  CollectionIndexer,
  IndexingProgress,
  IndexingSummary,
  TrackRepository,
} from '@dyad/core';
import { DpAccentButtonComponent, DpIconComponent, DpTransparentButtonComponent } from '@dyad/ui';

@Component({
  selector: 'dp-manage-refresh',
  standalone: true,
  imports: [DpIconComponent, DpAccentButtonComponent, DpTransparentButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <scroll style="flex-grow: 1; padding: 24 32;">
      <div style="display: flex; flex-direction: column; gap: 18; max-width: 720;">
        <span style="font-size: 18; font-weight: 600; color: var(--theme-primary-text);">Refresh collection</span>

        <div style="display: flex; flex-direction: column; gap: 10; padding: 14; border-radius: 6; background-color: var(--theme-side-pane-background);">
          <span style="font-size: 14; font-weight: 600; color: var(--theme-primary-text);">Outdated tracks only</span>
          <span style="font-size: 12; color: var(--theme-secondary-text);">
            Scans watched folders for new, modified, or removed audio files without re-reading unchanged tracks.
          </span>
          <div>
            <dp-accent-button [disabled]="isIndexing()" (pressed)="refreshOutdatedAsync()">Refresh now</dp-accent-button>
          </div>
        </div>

        <div style="display: flex; flex-direction: column; gap: 10; padding: 14; border-radius: 6; background-color: var(--theme-side-pane-background);">
          <span style="font-size: 14; font-weight: 600; color: var(--theme-primary-text);">Refresh all tracks & ReplayGain</span>
          <span style="font-size: 12; color: var(--theme-secondary-text);">
            Forces a full metadata and ReplayGain tag re-scan across every track in your library.
          </span>
          <div style="display: flex; flex-direction: row; gap: 10;">
            <dp-transparent-button [disabled]="isIndexing()" (pressed)="refreshAllAsync()">Refresh all tracks</dp-transparent-button>
            <dp-transparent-button [disabled]="isIndexing()" (pressed)="rescanReplayGainAsync()">Re-scan ReplayGain tags</dp-transparent-button>
          </div>
        </div>

        @if (progress(); as p) {
          <div style="display: flex; flex-direction: column; gap: 8; padding: 14; border-radius: 6; background-color: var(--theme-side-pane-background);">
            <div style="display: flex; flex-direction: row; align-items: center; gap: 8;">
              <dp-icon name="las la-sync" [size]="16" [spin]="isIndexing()" />
              <span style="font-size: 13; color: var(--theme-primary-text);">
                Phase: {{ p.phase }} ({{ p.currentCount }}/{{ p.totalCount }} · {{ p.percentage }}%)
              </span>
            </div>
            <div style="width: 100%; height: 6; border-radius: 3; background-color: var(--theme-slider-background); overflow: hidden;">
              <div style="height: 6; background-color: var(--theme-accent-color);" [style.width.%]="p.percentage"></div>
            </div>
          </div>
        }

        @if (lastSummary(); as s) {
          <span style="font-size: 13; color: var(--theme-accent-color);">
            Last refresh: +{{ s.addedCount }} added, {{ s.updatedCount }} updated, -{{ s.removedCount }} removed, {{ s.artworkIndexedCount }} covers cached.
          </span>
        }
      </div>
    </scroll>
  `,
})
export class ManageRefreshComponent implements OnDestroy {
  private readonly indexer = inject(CollectionIndexer, { optional: true });
  private readonly trackRepo = inject(TrackRepository, { optional: true });

  readonly progress = signal<IndexingProgress | null>(null);
  readonly lastSummary = signal<IndexingSummary | null>(null);

  private readonly sub = new Subscription();

  constructor() {
    if (this.indexer) {
      this.sub.add(this.indexer.progress$.subscribe((p) => this.progress.set(p)));
      this.sub.add(this.indexer.indexingFinished$.subscribe((s) => this.lastSummary.set(s)));
    }
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }

  isIndexing(): boolean {
    return this.indexer?.isIndexing() ?? false;
  }

  async refreshOutdatedAsync(): Promise<void> {
    if (!this.indexer) return;
    await this.indexer.indexCollectionAsync(false);
  }

  async refreshAllAsync(): Promise<void> {
    if (!this.indexer) return;
    await this.indexer.indexCollectionAsync(true);
  }

  async rescanReplayGainAsync(): Promise<void> {
    if (!this.indexer) return;
    this.trackRepo?.enableNeedsIndexingForAllTracks();
    await this.indexer.indexCollectionAsync(true);
  }
}
