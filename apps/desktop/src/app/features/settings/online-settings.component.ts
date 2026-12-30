import { ChangeDetectionStrategy, Component, Inject, NO_ERRORS_SCHEMA, Optional, inject, signal } from '@angular/core';
import { DYAD_DESKTOP_WINDOW, IDesktopWindow, ScrobblingService, SettingsService } from '@dyad/core';
import { DpAccentButtonComponent, DpToggleSwitchComponent, DpTransparentButtonComponent } from '@dyad/ui';
import { isWebPlatform } from '../chrome/runtime-capabilities.util';

@Component({
  selector: 'dp-online-settings',
  standalone: true,
  imports: [DpToggleSwitchComponent, DpAccentButtonComponent, DpTransparentButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <scroll class="dp-page-scroll">
      <div class="dp-page-content">
        <div class="dp-page-column">
          <!-- Last.fm -->
          <div class="dp-section-card">
            <span class="dp-section-title">Last.fm</span>
            <dp-toggle-switch
              label="Enable Last.fm scrobbling"
              [checked]="settings.settings().enableLastFmScrobbling"
              [thick]="settings.settings().useThickSliders"
              (checkedChange)="settings.set('enableLastFmScrobbling', $event)"
            />

            <div style="display: flex; flex-direction: row; gap: 10;">
              <div style="display: flex; flex-direction: column; gap: 5; flex-grow: 1;">
                <span class="dp-section-subtitle">API Key (optional / from Last.fm API account)</span>
                <input type="text" class="dp-field-input" [value]="settings.settings().lastFmApiKey" (input)="onInput('lastFmApiKey', $event)" />
              </div>
              <div style="display: flex; flex-direction: column; gap: 5; flex-grow: 1;">
                <span class="dp-section-subtitle">Shared Secret</span>
                <input type="password" class="dp-field-input" [value]="settings.settings().lastFmSharedSecret" (input)="onInput('lastFmSharedSecret', $event)" />
              </div>
            </div>

            <div style="display: flex; flex-direction: row; gap: 10;">
              <div style="display: flex; flex-direction: column; gap: 5; flex-grow: 1;">
                <span class="dp-section-subtitle">Username</span>
                <input type="text" class="dp-field-input" [value]="settings.settings().lastFmUsername" (input)="onInput('lastFmUsername', $event)" />
              </div>
              <div style="display: flex; flex-direction: column; gap: 5; flex-grow: 1;">
                <span class="dp-section-subtitle">Password</span>
                <input type="password" class="dp-field-input" [value]="settings.settings().lastFmPassword" (input)="onInput('lastFmPassword', $event)" />
              </div>
            </div>

            <div style="display: flex; flex-direction: row; align-items: center; gap: 12;">
              <dp-accent-button [disabled]="signingInLastFm()" (pressed)="signInLastFmAsync()">
                {{ signingInLastFm() ? 'Signing in...' : 'Sign in' }}
              </dp-accent-button>
              @if (settings.settings().lastFmSessionKey) {
                <dp-transparent-button (pressed)="signOutLastFm()">Sign out</dp-transparent-button>
              }
              <span
                class="dp-type-body-sm"
                [class.dp-text-accent]="!!settings.settings().lastFmSessionKey"
              >
                {{ lastFmStatus() || (settings.settings().lastFmSessionKey ? 'Signed in as ' + (settings.settings().lastFmUsername || 'Last.fm user') : 'Not signed in') }}
              </span>
            </div>
          </div>

          <!-- ListenBrainz -->
          <div class="dp-section-card">
            <span class="dp-section-title">ListenBrainz</span>
            <dp-toggle-switch
              label="Enable ListenBrainz scrobbling"
              [checked]="settings.settings().enableListenbrainzScrobbling"
              [thick]="settings.settings().useThickSliders"
              (checkedChange)="settings.set('enableListenbrainzScrobbling', $event)"
            />

            <div style="display: flex; flex-direction: row; align-items: flex-end; gap: 10;">
              <div style="display: flex; flex-direction: column; gap: 5; flex-grow: 1;">
                <span class="dp-section-subtitle">User token</span>
                <input type="password" class="dp-field-input" [value]="settings.settings().listenbrainzToken" (input)="onInput('listenbrainzToken', $event)" />
              </div>
              <dp-accent-button [disabled]="validatingLb()" (pressed)="validateListenBrainzAsync()">
                {{ validatingLb() ? 'Validating...' : 'Validate token' }}
              </dp-accent-button>
            </div>

            @if (settings.settings().listenbrainzUsername) {
              <span class="dp-type-body-sm dp-text-accent">
                Connected as: {{ settings.settings().listenbrainzUsername }}
              </span>
            }
            @if (lbStatus()) {
              <span class="dp-section-subtitle">{{ lbStatus() }}</span>
            }
          </div>

          <!-- Discord, Lyrics & Artist Information -->
          <div class="dp-section-card">
            <span class="dp-section-title">{{ isWeb ? 'Lyrics & Artist Info' : 'Rich Presence, Lyrics & Artist Info' }}</span>
            @if (!isWeb) {
              <dp-toggle-switch
                label="Enable Discord Rich Presence"
                [checked]="settings.settings().enableDiscordRichPresence"
                [thick]="settings.settings().useThickSliders"
                (checkedChange)="settings.set('enableDiscordRichPresence', $event)"
              />
            }
            <dp-toggle-switch
              label="Download lyrics online (LRCLIB / ChartLyrics)"
              [checked]="settings.settings().downloadLyricsOnline"
              [thick]="settings.settings().useThickSliders"
              (checkedChange)="settings.set('downloadLyricsOnline', $event)"
            />
            <dp-toggle-switch
              label="Download artist biographies & similar artists from Last.fm"
              [checked]="settings.settings().downloadArtistInformationFromLastFm"
              [thick]="settings.settings().useThickSliders"
              (checkedChange)="settings.set('downloadArtistInformationFromLastFm', $event)"
            />
          </div>
        </div>
      </div>
    </scroll>
  `,
})
export class OnlineSettingsComponent {
  readonly settings = inject(SettingsService);
  private readonly scrobbling = inject(ScrobblingService, { optional: true });

  readonly signingInLastFm = signal<boolean>(false);
  readonly lastFmStatus = signal<string>('');
  readonly validatingLb = signal<boolean>(false);
  readonly lbStatus = signal<string>('');
  readonly isWeb: boolean;

  constructor(@Optional() @Inject(DYAD_DESKTOP_WINDOW) desktopWindow?: IDesktopWindow) {
    this.isWeb = isWebPlatform(desktopWindow);
  }

  onInput(
    key: 'lastFmApiKey' | 'lastFmSharedSecret' | 'lastFmUsername' | 'lastFmPassword' | 'listenbrainzToken',
    event: any,
  ): void {
    const val = String(event?.target?.value ?? event?.object?.value ?? '');
    this.settings.set(key, val);
  }

  async signInLastFmAsync(): Promise<void> {
    if (!this.scrobbling) {
      this.lastFmStatus.set('Scrobbling service unavailable.');
      return;
    }
    this.signingInLastFm.set(true);
    this.lastFmStatus.set('');
    try {
      const res = await this.scrobbling.signInLastFmAsync();
      if (res.success) {
        this.lastFmStatus.set(`Signed in as ${this.settings.get('lastFmUsername')}.`);
      } else {
        this.lastFmStatus.set(res.error || 'Last.fm sign-in failed.');
      }
    } finally {
      this.signingInLastFm.set(false);
    }
  }

  signOutLastFm(): void {
    this.scrobbling?.signOutLastFm();
    this.settings.set('lastFmSessionKey', '');
    this.lastFmStatus.set('Signed out.');
  }

  async validateListenBrainzAsync(): Promise<void> {
    const token = this.settings.get('listenbrainzToken').trim();
    if (!token || !this.scrobbling) {
      this.lbStatus.set('Enter a ListenBrainz user token first.');
      return;
    }
    this.validatingLb.set(true);
    try {
      const result = await this.scrobbling.validateListenBrainzTokenAsync(token);
      if (result.valid) {
        this.settings.set('listenbrainzUsername', result.username);
        this.lbStatus.set(`Token verified for ${result.username}.`);
      } else {
        this.lbStatus.set('Invalid ListenBrainz token.');
      }
    } finally {
      this.validatingLb.set(false);
    }
  }
}
