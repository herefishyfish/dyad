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
  AlbumArtworkRepository,
  DYAD_FILE_SYSTEM,
  DYAD_LOGGER,
  DYAD_SYSTEM_INTEGRATION,
  DopamineImporterService,
  IFileSystem,
  ILogger,
  ISystemIntegration,
  SettingsService,
  ThemeTokenService,
  TrackRepository,
  TranslatorService,
} from '@dyad/core';
import { DpAccentButtonComponent, DpToggleSwitchComponent, DpTransparentButtonComponent } from '@dyad/ui';
import { DyadDialogService } from '../dialogs/dyad-dialog.service';

@Component({
  selector: 'dp-advanced-settings',
  standalone: true,
  imports: [DpAccentButtonComponent, DpToggleSwitchComponent, DpTransparentButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <scroll style="flex-grow: 1; padding: 24 32;">
      <div style="display: flex; flex-direction: column; gap: 22; max-width: 720;">
        <!-- Updates -->
        <div style="display: flex; flex-direction: column; gap: 10;">
          <span style="font-size: 18; font-weight: 600; color: var(--theme-primary-text);">Updates</span>
          <dp-toggle-switch
            label="Check for updates automatically"
            [checked]="settings.settings().checkForUpdates"
            [thick]="settings.settings().useThickSliders"
            (checkedChange)="settings.set('checkForUpdates', $event)"
          />
          <dp-toggle-switch
            label="Also check for pre-releases"
            [checked]="settings.settings().checkForUpdatesIncludesPreReleases"
            [thick]="settings.settings().useThickSliders"
            (checkedChange)="settings.set('checkForUpdatesIncludesPreReleases', $event)"
          />
        </div>

        <div style="height: 1; background-color: var(--theme-settings-separators);"></div>

        <!-- Library Migration -->
        <div style="display: flex; flex-direction: column; gap: 10;">
          <span style="font-size: 18; font-weight: 600; color: var(--theme-primary-text);">Library Migration</span>
          <span style="font-size: 13; color: var(--theme-secondary-text);">
            Import music folders, track ratings, loves, and play counts from an existing Dopamine.db database into Dyad.db (read-only; your original file is never modified).
          </span>
          <div style="display: flex; flex-direction: row; flex-wrap: wrap; gap: 10;">
            <dp-accent-button [disabled]="importing()" (pressed)="importFromDopamineDbAsync()">
              {{ importing() ? 'Importing...' : 'Import from Dopamine.db' }}
            </dp-accent-button>
          </div>
        </div>

        <div style="height: 1; background-color: var(--theme-settings-separators);"></div>

        <!-- Diagnostics & Cache -->
        <div style="display: flex; flex-direction: column; gap: 12;">
          <span style="font-size: 18; font-weight: 600; color: var(--theme-primary-text);">Logs & Cache</span>
          <div style="display: flex; flex-direction: row; flex-wrap: wrap; gap: 10;">
            <dp-transparent-button (pressed)="openLogFile()">Open log file</dp-transparent-button>
            <dp-transparent-button (pressed)="clearCoverArtCacheAsync()">Clear cover art cache</dp-transparent-button>
            <dp-transparent-button (pressed)="resetSettingsAsync()">Reset settings to defaults</dp-transparent-button>
          </div>
          @if (statusText()) {
            <span style="font-size: 12; color: var(--theme-accent-color);">{{ statusText() }}</span>
          }
        </div>
      </div>
    </scroll>
  `,
})
export class AdvancedSettingsComponent {
  readonly settings = inject(SettingsService);
  private readonly themes = inject(ThemeTokenService);
  private readonly translator = inject(TranslatorService);
  private readonly dialogs = inject(DyadDialogService);
  private readonly albumArtworkRepo = inject(AlbumArtworkRepository, { optional: true });
  private readonly trackRepo = inject(TrackRepository, { optional: true });
  private readonly dopamineImporter = inject(DopamineImporterService, { optional: true });

  readonly statusText = signal<string>('');
  readonly importing = signal<boolean>(false);

  constructor(
    @Optional() @Inject(DYAD_LOGGER) private readonly logger?: ILogger,
    @Optional() @Inject(DYAD_FILE_SYSTEM) private readonly fs?: IFileSystem,
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
  ) {}

  async importFromDopamineDbAsync(): Promise<void> {
    if (!this.system || !this.dopamineImporter) {
      this.statusText.set('Database importer is unavailable on this platform.');
      return;
    }

    const picked = await this.system.showSelectFileDialogAsync('Select Dopamine.db', ['.db']);
    if (!picked) {
      return;
    }

    this.importing.set(true);
    this.statusText.set('Importing folders and track metadata from Dopamine.db...');
    try {
      const result = await this.dopamineImporter.importFromDopamineDbAsync(picked, { triggerIndexing: true });
      this.statusText.set(
        `Imported ${result.foldersImported} folder(s) and updated ${result.tracksUpdated} track(s) from Dopamine.db.`,
      );
    } catch (err) {
      this.logger?.error(err, 'Failed importing Dopamine.db', 'AdvancedSettingsComponent', 'importFromDopamineDbAsync');
      this.statusText.set(`Import failed: ${String(err)}`);
    } finally {
      this.importing.set(false);
    }
  }

  openLogFile(): void {
    const logPath = this.logger?.getLogFilePath();
    if (logPath && this.system) {
      void this.system.openPathAsync(logPath);
      this.statusText.set(`Opened log: ${logPath}`);
    }
  }

  async clearCoverArtCacheAsync(): Promise<void> {
    const ok = await this.dialogs.showConfirmationDialogAsync(
      'Clear cover art cache',
      'Delete all automatically cached album covers? Covers will be rebuilt on the next refresh.',
    );
    if (!ok) return;

    if (this.fs && this.system) {
      const coverDir = this.fs.combinePath([this.system.getApplicationDataDirectory(), 'Cache', 'CoverArt']);
      if (this.fs.exists(coverDir)) {
        this.fs.deleteDirectoryRecursively(coverDir);
        this.fs.ensureDir(coverDir);
      }
    }
    this.albumArtworkRepo?.deleteAllAutoGenerated();
    this.trackRepo?.enableNeedsAlbumArtworkIndexingForAllTracks();
    this.statusText.set('Cover art cache cleared.');
  }

  async resetSettingsAsync(): Promise<void> {
    const ok = await this.dialogs.showConfirmationDialogAsync(
      'Reset settings',
      'Reset all Dyad preferences back to factory defaults?',
    );
    if (!ok) return;

    this.settings.resetToDefaults();
    this.settings.set('showWelcome', false);
    this.themes.refreshThemes();
    this.translator.applyLanguage('en');
    this.statusText.set('All settings reset to defaults.');
  }
}
