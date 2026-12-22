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
  Artist,
  ArtistArtworkRepository,
  DYAD_CONSTANTS,
  DYAD_FILE_SYSTEM,
  DYAD_IMAGE_SERVICE,
  DYAD_SYSTEM_INTEGRATION,
  IFileSystem,
  IImageService,
  ISystemIntegration,
} from '@dyad/core';
import {
  DpAccentButtonComponent,
  DpIconComponent,
  DpTransparentButtonComponent,
} from '@dyad/ui';

/**
 * Dialog to set a custom artist image or reset to automatic artwork.
 */
@Component({
  selector: 'dp-edit-artist-dialog',
  standalone: true,
  imports: [DpIconComponent, DpAccentButtonComponent, DpTransparentButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="display: flex; flex-direction: column; gap: 16;">
      <div style="display: flex; flex-direction: row; align-items: center; gap: 14;">
        <div style="display: flex; align-items: center; justify-content: center; width: 88; height: 88; border-radius: 44; background-color: var(--theme-album-cover-background); flex-shrink: 0;">
          <dp-icon name="las la-user" [size]="36" />
        </div>
        <div style="display: flex; flex-direction: column; gap: 6; flex-grow: 1;">
          <span style="font-size: 16; font-weight: 600; color: var(--theme-primary-text);">{{ artistSignal()?.displayName || artistSignal()?.name || 'Artist' }}</span>
          <span style="font-size: 12; color: var(--theme-secondary-text);">{{ statusText() }}</span>
        </div>
      </div>

      <div style="display: flex; flex-direction: row; gap: 10;">
        <dp-accent-button (pressed)="pickImageAsync()">Choose artist image...</dp-accent-button>
        <dp-transparent-button (pressed)="resetImage()">Reset</dp-transparent-button>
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
export class EditArtistDialogComponent {
  private readonly artistArtworkRepo = inject(ArtistArtworkRepository, { optional: true });

  readonly artistSignal = signal<Artist | undefined>(undefined);
  readonly selectedImagePath = signal<string>('');
  readonly resetRequested = signal<boolean>(false);
  readonly saving = signal<boolean>(false);
  readonly statusText = signal<string>('Using current artist image');

  constructor(
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
    @Optional() @Inject(DYAD_FILE_SYSTEM) private readonly fs?: IFileSystem,
    @Optional() @Inject(DYAD_IMAGE_SERVICE) private readonly imageService?: IImageService,
  ) {}

  @Input() set artist(v: Artist | undefined) {
    this.artistSignal.set(v);
  }
  @Input() onClose?: (changed: boolean) => void;

  async pickImageAsync(): Promise<void> {
    if (!this.system) return;
    const path = await this.system.showSelectFileDialogAsync('Choose artist image', ['.png', '.jpg', '.jpeg', '.webp']);
    if (!path) return;
    this.selectedImagePath.set(path);
    this.resetRequested.set(false);
    this.statusText.set(`Selected: ${this.fs?.getFileName(path) ?? path}`);
  }

  resetImage(): void {
    this.selectedImagePath.set('');
    this.resetRequested.set(true);
    this.statusText.set('Will clear custom artist image');
  }

  async saveAsync(): Promise<void> {
    const artist = this.artistSignal();
    if (!artist) {
      this.onClose?.(false);
      return;
    }

    this.saving.set(true);
    try {
      if (this.resetRequested()) {
        this.artistArtworkRepo?.deleteByArtist(artist.name);
        this.onClose?.(true);
        return;
      }

      const src = this.selectedImagePath();
      if (src && this.fs && this.system && this.imageService && this.artistArtworkRepo) {
        const artistDir = this.fs.combinePath([this.system.getApplicationDataDirectory(), 'Cache', 'ArtistArt']);
        this.fs.ensureDir(artistDir);
        const artworkId = `artist-manual-${Date.now().toString(36)}`;
        const dest = this.fs.combinePath([artistDir, `${artworkId}.jpg`]);
        await this.imageService.resizeFileToJpegFileAsync(
          src,
          dest,
          DYAD_CONSTANTS.cachedArtworkMaximumSize,
          DYAD_CONSTANTS.cachedArtworkJpegQuality,
        );
        this.artistArtworkRepo.upsert(artist.name, artworkId, 1);
        this.onClose?.(true);
        return;
      }

      this.onClose?.(false);
    } finally {
      this.saving.set(false);
    }
  }
}
