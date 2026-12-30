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
  DYAD_DESKTOP_WINDOW,
  DYAD_SYSTEM_INTEGRATION,
  IDesktopWindow,
  ISystemIntegration,
  UpdateService,
} from '@dyad/core';
import {
  DpAccentButtonComponent,
  DpIconTextButtonComponent,
  DpTransparentButtonComponent,
} from '@dyad/ui';
import { isWebPlatform } from '../chrome/runtime-capabilities.util';
import { DyadDialogService } from '../dialogs/dyad-dialog.service';

@Component({
  selector: 'dp-about-page',
  standalone: true,
  imports: [DpAccentButtonComponent, DpTransparentButtonComponent, DpIconTextButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <scroll class="dp-page-scroll">
      <div class="dp-page-content">
        <div class="dp-page-column">
          <div class="dp-section-card">
            <div style="display: flex; flex-direction: row; align-items: center; gap: 16;">
              <img [src]="brandLogoSrc" style="width: 64; height: 64; border-radius: 14; flex-shrink: 0; border-width: 1; border-color: var(--dp-border-default);" />
              <div style="display: flex; flex-direction: column; gap: 4;">
                <span class="dp-type-display" style="font-size: 26;">{{ appInfo.name }}</span>
                <span class="dp-section-subtitle">Version {{ appInfo.version }} · NativeScript + Rust dyad-core</span>
                <span class="dp-type-caption">{{ appInfo.copyright }}</span>
              </div>
            </div>

            <div style="display: flex; flex-direction: row; flex-wrap: wrap; gap: 10;">
              @if (!isWeb) {
                <dp-accent-button (pressed)="checkForUpdatesAsync()">
                  {{ checkingUpdate() ? 'Checking...' : 'Check for updates' }}
                </dp-accent-button>
              }
              <dp-transparent-button (pressed)="dialogs.showLicenseDialogAsync()">View License ({{ appInfo.license }})</dp-transparent-button>
            </div>

            @if (!isWeb && updateStatus()) {
              <span class="dp-type-body-sm dp-text-accent">{{ updateStatus() }}</span>
            }
          </div>

          <div class="dp-section-card">
            <span class="dp-section-title">Links & Credits</span>
            <div style="display: flex; flex-direction: row; flex-wrap: wrap; gap: 8;">
              <dp-icon-text-button icon="lab la-github" (pressed)="openUrl(appInfo.repositoryUrl)">GitHub Repository</dp-icon-text-button>
            </div>
            <span class="dp-section-subtitle">
              Built with Angular, NativeScript, MasonKit, and Rust (Symphonia, cpal, rusqlite, lofty). UI/UX originally inspired by Digimezzo's Dopamine.
            </span>
          </div>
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
  readonly isWeb: boolean;

  constructor(
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
    @Optional() @Inject(DYAD_DESKTOP_WINDOW) desktopWindow?: IDesktopWindow,
  ) {
    this.isWeb = isWebPlatform(desktopWindow);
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
