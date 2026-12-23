import {
  ChangeDetectionStrategy,
  Component,
  Inject,
  NO_ERRORS_SCHEMA,
  OnInit,
  Optional,
  inject,
  signal,
} from '@angular/core';
import {
  AlbumArtworkRepository,
  DYAD_CONSTANTS,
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

export interface SyncServerStatusSnapshot {
  running: boolean;
  port: number;
  requiresPin: boolean;
  urls: string[];
}

interface NativeSyncServerBridge {
  SyncServerStart?: (dbPath: string, cacheDir: string, port: number, pin: string) => void;
  SyncServerStop?: () => void;
  SyncServerStatusJson?: () => string;
}

const DEFAULT_SYNC_PORT = 41820;

function getNativeSyncBridge(): NativeSyncServerBridge | undefined {
  const g = globalThis as unknown as {
    Dyad?: { Native?: { DyadCoreNative?: NativeSyncServerBridge } };
  };
  const core = g.Dyad?.Native?.DyadCoreNative;
  if (
    core &&
    typeof core.SyncServerStart === 'function' &&
    typeof core.SyncServerStop === 'function' &&
    typeof core.SyncServerStatusJson === 'function'
  ) {
    return core;
  }
  return undefined;
}

@Component({
  selector: 'dp-advanced-settings',
  standalone: true,
  imports: [DpAccentButtonComponent, DpToggleSwitchComponent, DpTransparentButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <scroll style="flex-grow: 1; padding: 24 32;">
      <div style="display: flex; flex-direction: column; gap: 22; max-width: 720;">
        <!-- Wi-Fi / Tailscale Library Sync Server -->
        <div style="display: flex; flex-direction: column; gap: 10;">
          <div style="display: flex; flex-direction: row; align-items: center; gap: 10;">
            <span style="font-size: 18; font-weight: 600; color: var(--theme-primary-text);">
              Wi-Fi / Tailscale Library Sync Server
            </span>
            <div
              style="padding: 2 8; border-radius: 10;"
              [style.backgroundColor]="
                syncStatus().running
                  ? 'var(--theme-accent-color)'
                  : 'var(--theme-secondary-button-background)'
              "
            >
              <span
                style="font-size: 11; font-weight: 600;"
                [style.color]="
                  syncStatus().running
                    ? 'var(--theme-primary-button-text)'
                    : 'var(--theme-secondary-text)'
                "
              >
                {{
                  !syncSupported()
                    ? 'Unavailable'
                    : syncStatus().running
                      ? 'Running'
                      : 'Stopped'
                }}
              </span>
            </div>
          </div>

          <span style="font-size: 13; color: var(--theme-secondary-text);">
            Serve your local library read-only over LAN Wi-Fi or Tailscale so Dyad Mobile can stream lossless audio and sync albums (your database and music files are never modified).
          </span>

          <dp-toggle-switch
            label="Enable library sync & streaming server"
            [checked]="syncStatus().running"
            [thick]="settings.settings().useThickSliders"
            (checkedChange)="toggleSyncServer($event)"
          />

          <div style="display: flex; flex-direction: row; gap: 10;">
            <div style="display: flex; flex-direction: column; gap: 4; width: 140;">
              <span style="font-size: 12; color: var(--theme-secondary-text);">Port</span>
              <input
                type="text"
                [value]="syncPortInput()"
                (input)="onSyncPortInput($event)"
                style="height: 32; padding: 0 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text);"
              />
            </div>
            <div style="display: flex; flex-direction: column; gap: 4; flex-grow: 1;">
              <span style="font-size: 12; color: var(--theme-secondary-text);">Optional PIN (leave empty for open LAN access)</span>
              <input
                type="password"
                [value]="syncPinInput()"
                (input)="onSyncPinInput($event)"
                style="height: 32; padding: 0 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text);"
              />
            </div>
          </div>

          <div style="display: flex; flex-direction: row; flex-wrap: wrap; gap: 10;">
            @if (syncStatus().running) {
              <dp-accent-button (pressed)="restartSyncServer()">Apply &amp; Restart</dp-accent-button>
              <dp-transparent-button (pressed)="refreshSyncStatus()">Refresh URLs</dp-transparent-button>
            } @else {
              <dp-accent-button [disabled]="!syncSupported()" (pressed)="startSyncServer()">Start Server</dp-accent-button>
            }
          </div>

          @if (syncStatus().running && syncStatus().urls.length > 0) {
            <div
              style="display: flex; flex-direction: column; gap: 6; padding: 10 12; border-radius: 6; background-color: var(--theme-side-pane-background);"
            >
              <span style="font-size: 12; font-weight: 600; color: var(--theme-primary-text);">
                Connect Dyad Mobile to {{ syncStatus().requiresPin ? '(PIN required)' : '(No PIN)' }}:
              </span>
              @for (url of syncStatus().urls; track url) {
                <span style="font-size: 13; color: var(--theme-accent-color);">{{ url }}</span>
              }
            </div>
          }

          @if (syncMessage()) {
            <span style="font-size: 12; color: var(--theme-secondary-text);">{{ syncMessage() }}</span>
          }
        </div>

        <div style="height: 1; background-color: var(--theme-settings-separators);"></div>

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
export class AdvancedSettingsComponent implements OnInit {
  readonly settings = inject(SettingsService);
  private readonly themes = inject(ThemeTokenService);
  private readonly translator = inject(TranslatorService);
  private readonly dialogs = inject(DyadDialogService);
  private readonly albumArtworkRepo = inject(AlbumArtworkRepository, { optional: true });
  private readonly trackRepo = inject(TrackRepository, { optional: true });
  private readonly dopamineImporter = inject(DopamineImporterService, { optional: true });

  readonly statusText = signal<string>('');
  readonly importing = signal<boolean>(false);

  readonly syncSupported = signal<boolean>(false);
  readonly syncPortInput = signal<string>(String(DEFAULT_SYNC_PORT));
  readonly syncPinInput = signal<string>('');
  readonly syncMessage = signal<string>('');
  readonly syncStatus = signal<SyncServerStatusSnapshot>({
    running: false,
    port: 0,
    requiresPin: false,
    urls: [],
  });

  constructor(
    @Optional() @Inject(DYAD_LOGGER) private readonly logger?: ILogger,
    @Optional() @Inject(DYAD_FILE_SYSTEM) private readonly fs?: IFileSystem,
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
  ) {}

  ngOnInit(): void {
    this.refreshSyncStatus();
  }

  onSyncPortInput(event: unknown): void {
    const e = event as { target?: { value?: string }; object?: { value?: string } } | null | undefined;
    const raw = String(e?.target?.value ?? e?.object?.value ?? '').replace(/[^0-9]/g, '');
    this.syncPortInput.set(raw);
  }

  onSyncPinInput(event: unknown): void {
    const e = event as { target?: { value?: string }; object?: { value?: string } } | null | undefined;
    const raw = String(e?.target?.value ?? e?.object?.value ?? '');
    this.syncPinInput.set(raw);
  }

  toggleSyncServer(enabled: boolean): void {
    if (enabled) {
      this.startSyncServer();
    } else {
      this.stopSyncServer();
    }
  }

  startSyncServer(): void {
    const bridge = getNativeSyncBridge();
    if (!bridge || !this.fs || !this.system) {
      this.syncSupported.set(false);
      this.syncMessage.set('Library sync server is only available in the native Windows desktop runtime.');
      return;
    }

    const parsedPort = Number.parseInt(this.syncPortInput().trim() || String(DEFAULT_SYNC_PORT), 10);
    if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
      this.syncMessage.set('Please enter a valid port number between 1 and 65535.');
      return;
    }

    const appDataDir = this.system.getApplicationDataDirectory();
    const dbPath = this.fs.combinePath([appDataDir, DYAD_CONSTANTS.databaseFileName]);
    const cacheDir = this.fs.combinePath([appDataDir, 'Cache']);
    const pin = this.syncPinInput().trim();

    try {
      bridge.SyncServerStart?.(dbPath, cacheDir, parsedPort, pin);
      this.syncMessage.set('');
      this.refreshSyncStatus();
    } catch (err) {
      this.logger?.error(err, 'Failed to start library sync server', 'AdvancedSettingsComponent', 'startSyncServer');
      this.syncMessage.set(`Failed to start server: ${String(err)}`);
      this.refreshSyncStatus();
    }
  }

  stopSyncServer(): void {
    const bridge = getNativeSyncBridge();
    if (!bridge) {
      this.syncStatus.set({ running: false, port: 0, requiresPin: false, urls: [] });
      return;
    }

    try {
      bridge.SyncServerStop?.();
      this.syncMessage.set('Sync server stopped.');
      this.refreshSyncStatus();
    } catch (err) {
      this.logger?.error(err, 'Failed to stop library sync server', 'AdvancedSettingsComponent', 'stopSyncServer');
      this.syncMessage.set(`Failed to stop server: ${String(err)}`);
    }
  }

  restartSyncServer(): void {
    this.startSyncServer();
  }

  refreshSyncStatus(): void {
    const bridge = getNativeSyncBridge();
    if (!bridge) {
      this.syncSupported.set(false);
      this.syncStatus.set({ running: false, port: 0, requiresPin: false, urls: [] });
      return;
    }

    this.syncSupported.set(true);
    try {
      const raw = bridge.SyncServerStatusJson?.() ?? '{}';
      const parsed = JSON.parse(raw) as Partial<SyncServerStatusSnapshot>;
      const snapshot: SyncServerStatusSnapshot = {
        running: Boolean(parsed.running),
        port: Number(parsed.port ?? 0),
        requiresPin: Boolean(parsed.requiresPin),
        urls: Array.isArray(parsed.urls) ? parsed.urls.filter((u): u is string => typeof u === 'string') : [],
      };
      this.syncStatus.set(snapshot);
      if (snapshot.running && snapshot.port > 0) {
        this.syncPortInput.set(String(snapshot.port));
      }
    } catch (err) {
      this.logger?.warn(`Could not read sync server status: ${String(err)}`, 'AdvancedSettingsComponent', 'refreshSyncStatus');
    }
  }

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
