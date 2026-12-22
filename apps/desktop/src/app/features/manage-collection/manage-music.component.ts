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
    <scroll style="flex-grow: 1; padding: 24 32;">
      <div style="display: flex; flex-direction: column; gap: 18; max-width: 720;">
        <div style="display: flex; flex-direction: row; align-items: center; justify-content: space-between;">
          <div style="display: flex; flex-direction: column; gap: 4;">
            <span style="font-size: 18; font-weight: 600; color: var(--theme-primary-text);">Music folders</span>
            <span style="font-size: 12; color: var(--theme-secondary-text);">Choose folders that contain your music collection.</span>
          </div>
          <dp-icon-text-button icon="las la-plus" (pressed)="addFolderAsync()">Add folder</dp-icon-text-button>
        </div>

        <div style="display: flex; flex-direction: column; gap: 8;">
          @for (folder of folders(); track folder.folderId) {
            <div
              style="display: flex; flex-direction: row; align-items: center; justify-content: space-between; padding: 10 14; border-radius: 6; background-color: var(--theme-side-pane-background); gap: 12;"
            >
              <dp-toggle-switch
                [checked]="folder.showInCollection === 1"
                [thick]="settings.settings().useThickSliders"
                (checkedChange)="toggleFolderVisible(folder, $event)"
              >
                <div style="display: flex; flex-direction: row; align-items: center; gap: 8;">
                  <dp-icon name="las la-folder" [size]="16" />
                  <span style="font-size: 13; color: var(--theme-primary-text);">{{ folder.path }}</span>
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
            <div style="padding: 16; border-radius: 6; background-color: var(--theme-side-pane-background);">
              <span style="font-size: 13; color: var(--theme-secondary-text);">No music folders configured yet. Click "Add folder" to begin.</span>
            </div>
          }
        </div>

        <div style="height: 1; background-color: var(--theme-settings-separators);"></div>

        <div style="display: flex; flex-direction: column; gap: 8;">
          <span style="font-size: 16; font-weight: 600; color: var(--theme-primary-text);">Refresh options</span>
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
