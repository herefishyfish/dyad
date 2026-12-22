import {
  ChangeDetectionStrategy,
  Component,
  Inject,
  Input,
  NO_ERRORS_SCHEMA,
  Optional,
  inject,
  signal,
} from '@angular/core';
import {
  Album,
  AlbumArtworkRepository,
  DYAD_CONSTANTS,
  DYAD_FILE_SYSTEM,
  DYAD_IMAGE_SERVICE,
  DYAD_SYSTEM_INTEGRATION,
  IFileSystem,
  IImageService,
  ISystemIntegration,
  TrackRepository,
} from '@dyad/core';
import {
  DpAccentButtonComponent,
  DpIconComponent,
  DpTransparentButtonComponent,
} from '@dyad/ui';

/**
 * Dialog to set a custom album cover image or reset to automatic artwork extraction.
 */
@Component({
  selector: 'dp-edit-album-dialog',
  standalone: true,
  imports: [DpIconComponent, DpAccentButtonComponent, DpTransparentButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="display: flex; flex-direction: column; gap: 16;">
      <div style="display: flex; flex-direction: row; align-items: center; gap: 14;">
        <div style="display: flex; align-items: center; justify-content: center; width: 96; height: 96; border-radius: 6; background-color: var(--theme-album-cover-background); flex-shrink: 0;">
          <dp-icon name="las la-compact-disc" [size]="40" />
        </div>
        <div style="display: flex; flex-direction: column; gap: 6; flex-grow: 1;">
          <span style="font-size: 16; font-weight: 600; color: var(--theme-primary-text);">{{ albumSignal()?.albumTitle || 'Unknown Album' }}</span>
          <span style="font-size: 13; color: var(--theme-secondary-text);">{{ albumSignal()?.albumArtists?.join(', ') || '' }}</span>
          <span style="font-size: 12; color: var(--theme-secondary-text);">{{ statusText() }}</span>
        </div>
      </div>

      <div style="display: flex; flex-direction: row; gap: 10;">
        <dp-accent-button (pressed)="pickCoverAsync()">Choose cover image...</dp-accent-button>
        <dp-transparent-button (pressed)="resetCover()">Reset to automatic</dp-transparent-button>
      </div>

      <div style="display: flex; flex-direction: row; justify-content: flex-end; gap: 10;">
        <dp-transparent-button (pressed)="onClose?.(false)">Cancel</dp-transparent-button>
        <dp-accent-button [disabled]="saving()" (pressed)="saveAsync()">
          {{ saving() ? 'Saving...' : 'Save' }}
        </dp-accent-button>
      </div>
    </div>
  `,
})
export class EditAlbumDialogComponent {
  private readonly albumArtworkRepo = inject(AlbumArtworkRepository, { optional: true });
  private readonly trackRepo = inject(TrackRepository, { optional: true });

  readonly albumSignal = signal<Album | undefined>(undefined);
  readonly selectedImagePath = signal<string>('');
  readonly resetRequested = signal<boolean>(false);
  readonly saving = signal<boolean>(false);
  readonly statusText = signal<string>('Using current album artwork');

  constructor(
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
    @Optional() @Inject(DYAD_FILE_SYSTEM) private readonly fs?: IFileSystem,
    @Optional() @Inject(DYAD_IMAGE_SERVICE) private readonly imageService?: IImageService,
  ) {}

  @Input() set album(v: Album | undefined) {
    this.albumSignal.set(v);
  }
  @Input() onClose?: (changed: boolean) => void;

  async pickCoverAsync(): Promise<void> {
    if (!this.system) return;
    const path = await this.system.showSelectFileDialogAsync('Choose album cover', ['.png', '.jpg', '.jpeg', '.webp']);
    if (!path) return;
    this.selectedImagePath.set(path);
    this.resetRequested.set(false);
    this.statusText.set(`Selected: ${this.fs?.getFileName(path) ?? path}`);
  }

  resetCover(): void {
    this.selectedImagePath.set('');
    this.resetRequested.set(true);
    this.statusText.set('Will reset to automatic artwork');
  }

  async saveAsync(): Promise<void> {
    const album = this.albumSignal();
    if (!album) {
      this.onClose?.(false);
      return;
    }

    this.saving.set(true);
    try {
      if (this.resetRequested()) {
        this.albumArtworkRepo?.deleteByAlbumKey(album.albumKey);
        this.trackRepo?.enableNeedsAlbumArtworkIndexingForAllTracks();
        this.onClose?.(true);
        return;
      }

      const src = this.selectedImagePath();
      if (src && this.fs && this.system && this.imageService && this.albumArtworkRepo) {
        const coverDir = this.fs.combinePath([this.system.getApplicationDataDirectory(), 'Cache', 'CoverArt']);
        this.fs.ensureDir(coverDir);
        const artworkId = `album-manual-${Date.now().toString(36)}`;
        const dest = this.fs.combinePath([coverDir, `${artworkId}.jpg`]);
        await this.imageService.resizeFileToJpegFileAsync(
          src,
          dest,
          DYAD_CONSTANTS.cachedArtworkMaximumSize,
          DYAD_CONSTANTS.cachedArtworkJpegQuality,
        );
        this.albumArtworkRepo.upsert(album.albumKey, artworkId, 1);
        this.onClose?.(true);
        return;
      }

      this.onClose?.(false);
    } finally {
      this.saving.set(false);
    }
  }
}
