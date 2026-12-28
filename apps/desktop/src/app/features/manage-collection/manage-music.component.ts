import {
  ChangeDetectionStrategy,
  Component,
  Inject,
  NO_ERRORS_SCHEMA,
  Optional,
  inject,
  signal,
} from '@angular/core';
import {
  DYAD_SYSTEM_INTEGRATION,
  Folder,
  FolderRepository,
  FolderTrackRepository,
  ISystemIntegration,
  SettingsService,
} from '@dyad/core';
import {
  DpIconButtonComponent,
  DpIconComponent,
  DpIconTextButtonComponent,
  DpToggleSwitchComponent,
} from '@dyad/ui';
import { DyadDialogService } from '../dialogs/dyad-dialog.service';

@Component({
  selector: 'dp-manage-music',
  standalone: true,
  imports: [DpIconComponent, DpIconButtonComponent, DpIconTextButtonComponent, DpToggleSwitchComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <scroll class="dp-page-scroll">
      <div class="dp-page-content">
        <div class="dp-page-column">
          <div class="dp-section-card">
            <div class="dp-section-header">
              <div class="dp-section-heading-group">
                <span class="dp-section-title">Music folders</span>
                <span class="dp-section-subtitle">Choose folders that contain your music collection.</span>
              </div>
              <dp-icon-text-button icon="las la-plus" (pressed)="addFolderAsync()">Add folder</dp-icon-text-button>
            </div>

            <div style="display: flex; flex-direction: column; gap: 8;">
              @for (folder of folders(); track folder.folderId) {
                <div class="dp-row-card">
                  <dp-toggle-switch
                    [checked]="folder.showInCollection === 1"
                    [thick]="settings.settings().useThickSliders"
                    (checkedChange)="toggleFolderVisible(folder, $event)"
                  >
                    <div style="display: flex; flex-direction: row; align-items: center; gap: 8;">
                      <dp-icon name="las la-folder" [size]="16" />
                      <span class="dp-type-body">{{ folder.path }}</span>
                    </div>
                  </dp-toggle-switch>

                  <dp-icon-button
                    icon="las la-trash"
                    [size]="15"
                    [buttonSize]="30"
                    (pressed)="removeFolderAsync(folder)"
                  />
                </div>
              }

              @if (folders().length === 0) {
                <div class="dp-row-card">
                  <span class="dp-section-subtitle">No music folders configured yet. Click "Add folder" to begin.</span>
                </div>
              }
            </div>
          </div>

          <div class="dp-section-card">
            <span class="dp-section-title">Refresh options</span>
            <dp-toggle-switch
              label="Skip previously removed files during refresh"
              [checked]="settings.settings().skipRemovedFilesDuringRefresh"
              [thick]="settings.settings().useThickSliders"
              (checkedChange)="settings.set('skipRemovedFilesDuringRefresh', $event)"
            />
            <dp-toggle-switch
              label="Refresh collection automatically at startup"
              [checked]="settings.settings().refreshCollectionAutomatically"
              [thick]="settings.settings().useThickSliders"
              (checkedChange)="settings.set('refreshCollectionAutomatically', $event)"
            />
            <dp-toggle-switch
              label="Show refresh notification at startup"
              [checked]="settings.settings().showRefreshNotificationAtStartup"
              [thick]="settings.settings().useThickSliders"
              (checkedChange)="settings.set('showRefreshNotificationAtStartup', $event)"
            />
          </div>
        </div>
      </div>
    </scroll>
  `,
})
export class ManageMusicComponent {
  readonly settings = inject(SettingsService);
  private readonly folderRepo = inject(FolderRepository, { optional: true });
  private readonly folderTrackRepo = inject(FolderTrackRepository, { optional: true });
  private readonly dialogs = inject(DyadDialogService);

  readonly folders = signal<Folder[]>(this.folderRepo?.getFolders() ?? []);

  constructor(
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
  ) {}

  async addFolderAsync(): Promise<void> {
    if (!this.system || !this.folderRepo) return;
    const picked = await this.system.showSelectFolderDialogAsync('Select a music folder');
    if (!picked) return;
    if (!this.folderRepo.getFolderByPath(picked)) {
      this.folderRepo.addFolder(picked, 1);
      this.folders.set(this.folderRepo.getFolders());
    }
  }

  toggleFolderVisible(folder: Folder, visible: boolean): void {
    if (!this.folderRepo) return;
    this.folderRepo.setFolderShowInCollection(folder.folderId, visible ? 1 : 0);
    this.folders.set(this.folderRepo.getFolders());
  }

  async removeFolderAsync(folder: Folder): Promise<void> {
    if (!this.folderRepo) return;
    const confirmed = await this.dialogs.showConfirmationDialogAsync(
      'Remove folder',
      `Remove "${folder.path}" from your Dyad collection? (Audio files on disk will NOT be deleted.)`,
    );
    if (!confirmed) return;
    this.folderTrackRepo?.deleteByFolderId(folder.folderId);
    this.folderRepo.deleteFolder(folder.folderId);
    this.folders.set(this.folderRepo.getFolders());
  }
}
