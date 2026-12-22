import { ChangeDetectionStrategy, Component, NO_ERRORS_SCHEMA, inject, signal } from '@angular/core';
import {
  AlbumArtworkRepository,
  CollectionIndexer,
  SettingsService,
  TrackRepository,
} from '@dyad/core';
import { DpAccentButtonComponent, DpIconComponent, DpToggleSwitchComponent, DpTransparentButtonComponent } from '@dyad/ui';

export type AlbumGroupingMode = 'title-and-artist' | 'title-only' | 'folders';

@Component({
  selector: 'dp-manage-albums',
  standalone: true,
  imports: [DpIconComponent, DpToggleSwitchComponent, DpAccentButtonComponent, DpTransparentButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <scroll style="flex-grow: 1; padding: 24 32;">
      <div style="display: flex; flex-direction: column; gap: 20; max-width: 720;">
        <div style="display: flex; flex-direction: column; gap: 10;">
          <span style="font-size: 18; font-weight: 600; color: var(--theme-primary-text);">Album grouping</span>
          <span style="font-size: 12; color: var(--theme-secondary-text);">Choose how tracks are grouped into albums.</span>

          @for (opt of groupingModes; track opt.id) {
            <div
              class="dp-btn"
              style="justify-content: flex-start; gap: 12; padding: 10 14; border-radius: 6; border-width: 1; background-color: var(--theme-side-pane-background);"
              [style.borderColor]="activeGroupingMode() === opt.id ? 'var(--theme-accent-color)' : 'var(--theme-button-border)'"
              (tap)="setGroupingMode(opt.id)"
            >
              <dp-icon
                [name]="activeGroupingMode() === opt.id ? 'las la-check' : 'las la-compact-disc'"
                [size]="16"
                [color]="activeGroupingMode() === opt.id ? 'var(--theme-accent-color)' : ''"
              />
              <div style="display: flex; flex-direction: column; gap: 2;">
                <span style="font-size: 13; font-weight: 600; color: var(--theme-primary-text);">{{ opt.label }}</span>
                <span style="font-size: 11; color: var(--theme-secondary-text);">{{ opt.description }}</span>
              </div>
            </div>
          }
        </div>

        <div style="height: 1; background-color: var(--theme-settings-separators);"></div>

        <div style="display: flex; flex-direction: column; gap: 10;">
          <span style="font-size: 18; font-weight: 600; color: var(--theme-primary-text);">Artwork</span>
          <dp-toggle-switch
            label="Download missing album covers automatically"
            [checked]="settings.settings().downloadMissingAlbumCovers"
            [thick]="settings.settings().useThickSliders"
            (checkedChange)="settings.set('downloadMissingAlbumCovers', $event)"
          />
          <dp-toggle-switch
            label="Download artist images automatically"
            [checked]="settings.settings().downloadArtistImages"
            [thick]="settings.settings().useThickSliders"
            (checkedChange)="settings.set('downloadArtistImages', $event)"
          />

          <div style="display: flex; flex-direction: row; gap: 10; padding-top: 6;">
            <dp-accent-button [disabled]="refreshing()" (pressed)="refreshMissingArtworkAsync()">Refresh missing covers</dp-accent-button>
            <dp-transparent-button [disabled]="refreshing()" (pressed)="refreshAllArtworkAsync()">Rebuild all auto covers</dp-transparent-button>
          </div>

          @if (statusText()) {
            <span style="font-size: 12; color: var(--theme-accent-color);">{{ statusText() }}</span>
          }
        </div>
      </div>
    </scroll>
  `,
})
export class ManageAlbumsComponent {
  readonly settings = inject(SettingsService);
  private readonly albumArtworkRepo = inject(AlbumArtworkRepository, { optional: true });
  private readonly trackRepo = inject(TrackRepository, { optional: true });
  private readonly indexer = inject(CollectionIndexer, { optional: true });

  readonly refreshing = signal<boolean>(false);
  readonly statusText = signal<string>('');

  readonly groupingModes: ReadonlyArray<{ id: AlbumGroupingMode; label: string; description: string }> = [
    { id: 'title-and-artist', label: 'Album title & artist', description: 'Tracks with matching Album and Album Artist tags belong to the same album (default).' },
    { id: 'title-only', label: 'Album title only', description: 'Groups tracks with identical Album titles together regardless of Album Artist.' },
    { id: 'folders', label: 'Folders', description: 'Treats every directory containing audio files as its own album.' },
  ];

  activeGroupingMode(): AlbumGroupingMode {
    const s = this.settings.settings();
    if (s.albumsDefinedByFolders) return 'folders';
    if (s.albumsDefinedByTitle) return 'title-only';
    return 'title-and-artist';
  }

  setGroupingMode(mode: AlbumGroupingMode): void {
    this.settings.set('albumsDefinedByTitleAndArtist', mode === 'title-and-artist');
    this.settings.set('albumsDefinedByTitle', mode === 'title-only');
    this.settings.set('albumsDefinedByFolders', mode === 'folders');
    this.statusText.set('Album grouping mode updated.');
  }

  async refreshMissingArtworkAsync(): Promise<void> {
    if (!this.indexer) return;
    this.refreshing.set(true);
    try {
      this.trackRepo?.enableNeedsAlbumArtworkIndexingForAllTracks();
      const summary = await this.indexer.indexCollectionAsync(false);
      this.statusText.set(`Indexed ${summary.artworkIndexedCount} album covers.`);
    } finally {
      this.refreshing.set(false);
    }
  }

  async refreshAllArtworkAsync(): Promise<void> {
    if (!this.indexer) return;
    this.refreshing.set(true);
    try {
      this.albumArtworkRepo?.deleteAllAutoGenerated();
      this.trackRepo?.enableNeedsAlbumArtworkIndexingForAllTracks();
      const summary = await this.indexer.indexCollectionAsync(false);
      this.statusText.set(`Rebuilt ${summary.artworkIndexedCount} album covers.`);
    } finally {
      this.refreshing.set(false);
    }
  }
}
