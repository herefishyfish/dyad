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
  APP_INFO,
  DYAD_SYSTEM_INTEGRATION,
  ISystemIntegration,
  UpdateService,
} from '@dyad/core';
import {
  DpAccentButtonComponent,
  DpIconComponent,
  DpIconTextButtonComponent,
  DpTransparentButtonComponent,
} from '@dyad/ui';
import { DyadDialogService } from '../dialogs/dyad-dialog.service';

@Component({
  selector: 'dp-about-page',
  standalone: true,
  imports: [DpIconComponent, DpAccentButtonComponent, DpTransparentButtonComponent, DpIconTextButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <scroll style="flex-grow: 1; padding: 24 32;">
      <div style="display: flex; flex-direction: column; gap: 20; max-width: 680;">
        <div style="display: flex; flex-direction: row; align-items: center; gap: 16;">
          <img [src]="brandLogoSrc" style="width: 64; height: 64; border-radius: 14; flex-shrink: 0;" />
          <div style="display: flex; flex-direction: column; gap: 4;">
            <span class="dp-font-brand" style="font-size: 26; color: var(--theme-primary-text);">{{ appInfo.name }}</span>
            <span style="font-size: 13; color: var(--theme-secondary-text);">Version {{ appInfo.version }} · NativeScript + Rust dyad-core</span>
            <span style="font-size: 12; color: var(--theme-secondary-text);">{{ appInfo.copyright }}</span>
          </div>
        </div>

        <div style="display: flex; flex-direction: row; flex-wrap: wrap; gap: 10;">
          <dp-accent-button (pressed)="checkForUpdatesAsync()">
            {{ checkingUpdate() ? 'Checking...' : 'Check for updates' }}
          </dp-accent-button>
          <dp-transparent-button (pressed)="dialogs.showLicenseDialogAsync()">View License ({{ appInfo.license }})</dp-transparent-button>
        </div>

        @if (updateStatus()) {
          <span style="font-size: 13; color: var(--theme-accent-color);">{{ updateStatus() }}</span>
        }

        <div style="height: 1; background-color: var(--theme-settings-separators);"></div>

        <div style="display: flex; flex-direction: column; gap: 8;">
          <span style="font-size: 16; font-weight: 600; color: var(--theme-primary-text);">Links & Credits</span>
          <div style="display: flex; flex-direction: row; flex-wrap: wrap; gap: 8;">
            <dp-icon-text-button icon="lab la-github" (pressed)="openUrl(appInfo.repositoryUrl)">GitHub Repository</dp-icon-text-button>
          </div>
          <span style="font-size: 12; color: var(--theme-secondary-text);">
            Built with Angular, NativeScript, MasonKit, and Rust (Symphonia, cpal, rusqlite, lofty). UI/UX originally inspired by Digimezzo's Dopamine.
          </span>
        </div>
      </div>
    </scroll>
  `,
})
export class AboutComponent {
  readonly dialogs = inject(DyadDialogService);
  private readonly updateService = inject(UpdateService);

  readonly appInfo = APP_INFO;
  readonly checkingUpdate = signal<boolean>(false);
  readonly updateStatus = signal<string>('');
  readonly brandLogoSrc: string;

  constructor(
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
  ) {
    const base = this.system?.getBundledAssetsDirectory() ?? '/assets';
    const sep = base.includes('\\') ? '\\' : '/';
    this.brandLogoSrc = `${base.replace(/[\\/]+$/, '')}${sep}images${sep}icon.png`;
  }

  openUrl(url: string): void {
    void this.system?.openExternalUrlAsync(url);
  }

  async checkForUpdatesAsync(): Promise<void> {
    this.checkingUpdate.set(true);
    try {
      const info = await this.updateService.checkForUpdatesAsync(APP_INFO.version);
      if (info.isUpdateAvailable) {
        this.updateStatus.set(`Update available: v${info.latestVersion}`);
      } else {
        this.updateStatus.set(`You are running the latest version (${APP_INFO.version}).`);
      }
    } finally {
      this.checkingUpdate.set(false);
    }
  }
}
