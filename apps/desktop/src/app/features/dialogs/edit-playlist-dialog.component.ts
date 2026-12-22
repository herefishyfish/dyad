import {
  ChangeDetectionStrategy,
  Component,
  Inject,
  Input,
  NO_ERRORS_SCHEMA,
  OnInit,
  Optional,
  inject,
  signal,
} from '@angular/core';
import {
  DYAD_FILE_SYSTEM,
  DYAD_SYSTEM_INTEGRATION,
  IFileSystem,
  ISystemIntegration,
  Playlist,
  PlaylistFolder,
  PlaylistService,
  SearchHelper,
} from '@dyad/core';
import {
  DpAccentButtonComponent,
  DpIconComponent,
  DpTransparentButtonComponent,
} from '@dyad/ui';

/**
 * Dialog to create or edit a static playlist (name, folder selector, custom cover image picker).
 */
@Component({
  selector: 'dp-edit-playlist-dialog',
  standalone: true,
  imports: [DpIconComponent, DpAccentButtonComponent, DpTransparentButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="display: flex; flex-direction: column; gap: 14;">
      <div style="display: flex; flex-direction: column; gap: 4;">
        <span style="font-size: 12; color: var(--theme-secondary-text);">Playlist name</span>
        <input
          type="text"
          [value]="name()"
          placeholder="My Playlist"
          (input)="onNameInput($event)"
          style="height: 34; padding: 0 10; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text); border-width: 1; border-color: var(--theme-button-border);"
        />
      </div>

      <div style="display: flex; flex-direction: column; gap: 6;">
        <span style="font-size: 12; color: var(--theme-secondary-text);">Playlist folder</span>
        <div style="display: flex; flex-direction: row; flex-wrap: wrap; gap: 6;">
          @for (folder of folders(); track folder.path) {
            <div
              class="dp-btn"
              style="padding: 5 10; border-radius: 4; border-width: 1; background-color: transparent;"
              [style.borderColor]="selectedFolderPath() === folder.path ? 'var(--theme-accent-color)' : 'var(--theme-button-border)'"
              [style.backgroundColor]="selectedFolderPath() === folder.path ? 'var(--theme-selected-item-background)' : 'transparent'"
              (tap)="selectedFolderPath.set(folder.path)"
            >
              <span style="font-size: 12; color: var(--theme-primary-text);">{{ folder.name }}</span>
            </div>
          }
        </div>
      </div>

      <div style="display: flex; flex-direction: row; align-items: center; justify-content: space-between; padding: 8 10; border-radius: 4; background-color: var(--theme-main-background);">
        <div style="display: flex; flex-direction: row; align-items: center; gap: 8;">
          <dp-icon name="las la-image" [size]="18" />
          <span style="font-size: 12; color: var(--theme-primary-text);">{{ coverStatus() }}</span>
        </div>
        <div style="display: flex; flex-direction: row; gap: 8;">
          <dp-transparent-button (pressed)="pickCoverAsync()">Choose cover</dp-transparent-button>
          <dp-transparent-button (pressed)="clearCover()">Clear</dp-transparent-button>
        </div>
      </div>

      <div style="display: flex; flex-direction: row; justify-content: flex-end; gap: 10;">
        <dp-transparent-button (pressed)="onClose?.(undefined)">Cancel</dp-transparent-button>
        <dp-accent-button [disabled]="!name().trim() || saving()" (pressed)="saveAsync()">
          {{ saving() ? 'Saving...' : 'Save' }}
        </dp-accent-button>
      </div>
    </div>
  `,
})
export class EditPlaylistDialogComponent implements OnInit {
  private readonly playlistService = inject(PlaylistService, { optional: true });

  readonly playlistSignal = signal<Playlist | undefined>(undefined);
  readonly folders = signal<PlaylistFolder[]>([]);
  readonly name = signal<string>('');
  readonly selectedFolderPath = signal<string>('');
  readonly coverImagePath = signal<string>('');
  readonly coverStatus = signal<string>('No custom cover');
  readonly saving = signal<boolean>(false);

  constructor(
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
    @Optional() @Inject(DYAD_FILE_SYSTEM) private readonly fs?: IFileSystem,
  ) {}

  @Input() set playlist(v: Playlist | undefined) {
    this.playlistSignal.set(v);
    if (v) {
      this.name.set(v.name);
      if (v.imagePath) {
        this.coverImagePath.set(v.imagePath);
        this.coverStatus.set(this.fs?.getFileName(v.imagePath) ?? v.imagePath);
      }
    }
  }
  @Input() set initialFolderPath(v: string) {
    if (v) this.selectedFolderPath.set(v);
  }
  @Input() onClose?: (saved: Playlist | undefined) => void;

  async ngOnInit(): Promise<void> {
    if (!this.playlistService) return;
    const list = await this.playlistService.getPlaylistFoldersAsync();
    this.folders.set(list);
    if (!this.selectedFolderPath() && list.length > 0) {
      const existing = this.playlistSignal();
      const matched = existing ? list.find((f) => f.name === existing.folderName) : list[0];
      this.selectedFolderPath.set((matched ?? list[0]).path);
    }
  }

  onNameInput(event: any): void {
    this.name.set(String(event?.target?.value ?? event?.object?.value ?? ''));
  }

  async pickCoverAsync(): Promise<void> {
    if (!this.system) return;
    const picked = await this.system.showSelectFileDialogAsync('Choose playlist image', ['.png', '.jpg', '.jpeg']);
    if (!picked) return;
    this.coverImagePath.set(picked);
    this.coverStatus.set(this.fs?.getFileName(picked) ?? picked);
  }

  clearCover(): void {
    this.coverImagePath.set('');
    this.coverStatus.set('No custom cover');
  }

  async saveAsync(): Promise<void> {
    const trimmedName = this.name().trim();
    if (!trimmedName || !this.playlistService) {
      this.onClose?.(undefined);
      return;
    }

    this.saving.set(true);
    try {
      const folderPath = this.selectedFolderPath() || this.playlistService.getPlaylistsParentFolderPath();
      const existing = this.playlistSignal();
      const trackPaths = existing && !existing.isSmartPlaylist
        ? await this.playlistService.decodeM3uTrackPathsAsync(existing.path)
        : [];

      const created = await this.playlistService.createStaticPlaylistAsync(folderPath, trimmedName, trackPaths);

      if (existing && existing.path !== created.path) {
        await this.playlistService.deletePlaylistAsync(existing);
      }

      const coverSrc = this.coverImagePath();
      if (coverSrc && this.fs && this.fs.exists(coverSrc)) {
        const ext = this.fs.getFileExtension(coverSrc) || '.png';
        const safeName = SearchHelper.sanitizeFileName(trimmedName);
        const destImg = this.fs.combinePath([folderPath, `${safeName}${ext}`]);
        if (coverSrc !== destImg) {
          this.fs.copyFile(coverSrc, destImg);
        }
        created.imagePath = destImg;
      }

      this.onClose?.(created);
    } finally {
      this.saving.set(false);
    }
  }
}
