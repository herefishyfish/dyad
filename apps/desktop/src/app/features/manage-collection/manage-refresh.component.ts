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
    <scroll class="dp-page-scroll">
      <div class="dp-page-content">
        <div class="dp-page-column">
          <div class="dp-section-card">
            <span class="dp-section-title">Outdated tracks only</span>
            <span class="dp-section-subtitle">
              Scans watched folders for new, modified, or removed audio files without re-reading unchanged tracks.
            </span>
            <div style="display: flex; flex-direction: row;">
              <dp-accent-button [disabled]="isIndexing()" (pressed)="refreshOutdatedAsync()">Refresh now</dp-accent-button>
            </div>
          </div>

          <div class="dp-section-card">
            <span class="dp-section-title">Refresh all tracks & ReplayGain</span>
            <span class="dp-section-subtitle">
              Forces a full metadata and ReplayGain tag re-scan across every track in your library.
            </span>
            <div style="display: flex; flex-direction: row; gap: 10;">
              <dp-transparent-button [disabled]="isIndexing()" (pressed)="refreshAllAsync()">Refresh all tracks</dp-transparent-button>
              <dp-transparent-button [disabled]="isIndexing()" (pressed)="rescanReplayGainAsync()">Re-scan ReplayGain tags</dp-transparent-button>
            </div>
          </div>

          @if (progress(); as p) {
            <div class="dp-section-card">
              <div style="display: flex; flex-direction: row; align-items: center; gap: 8;">
                <dp-icon name="las la-sync" [size]="16" [spin]="isIndexing()" />
                <span class="dp-type-body">
                  Phase: {{ p.phase }} ({{ p.currentCount }}/{{ p.totalCount }} · {{ p.percentage }}%)
                </span>
              </div>
              <div style="width: 100%; height: 6; border-radius: 3; background-color: var(--theme-slider-background); overflow: hidden;">
                <div style="height: 6; background-color: var(--theme-accent-color);" [style.width.%]="p.percentage"></div>
              </div>
            </div>
          }

          @if (lastSummary(); as s) {
            <span class="dp-type-body-sm dp-text-accent">
              Last refresh: +{{ s.addedCount }} added, {{ s.updatedCount }} updated, -{{ s.removedCount }} removed, {{ s.artworkIndexedCount }} covers cached.
            </span>
          }
        </div>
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
