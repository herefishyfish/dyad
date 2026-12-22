import { ChangeDetectionStrategy, Component, NO_ERRORS_SCHEMA, inject, signal } from '@angular/core';
import { ScrobblingService, SettingsService } from '@dyad/core';
import { DpAccentButtonComponent, DpToggleSwitchComponent, DpTransparentButtonComponent } from '@dyad/ui';

@Component({
  selector: 'dp-online-settings',
  standalone: true,
  imports: [DpToggleSwitchComponent, DpAccentButtonComponent, DpTransparentButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <scroll style="flex-grow: 1; padding: 24 32;">
      <div style="display: flex; flex-direction: column; gap: 22; max-width: 720;">
        <!-- Last.fm -->
        <div style="display: flex; flex-direction: column; gap: 10;">
          <span style="font-size: 18; font-weight: 600; color: var(--theme-primary-text);">Last.fm</span>
          <dp-toggle-switch
            label="Enable Last.fm scrobbling"
            [checked]="settings.settings().enableLastFmScrobbling"
            [thick]="settings.settings().useThickSliders"
            (checkedChange)="settings.set('enableLastFmScrobbling', $event)"
          />

          <div style="display: flex; flex-direction: row; gap: 10;">
            <div style="display: flex; flex-direction: column; gap: 4; flex-grow: 1;">
              <span style="font-size: 12; color: var(--theme-secondary-text);">API Key (optional / from Last.fm API account)</span>
              <input type="text" [value]="settings.settings().lastFmApiKey" (input)="onInput('lastFmApiKey', $event)" style="height: 32; padding: 0 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text);" />
            </div>
            <div style="display: flex; flex-direction: column; gap: 4; flex-grow: 1;">
              <span style="font-size: 12; color: var(--theme-secondary-text);">Shared Secret</span>
              <input type="password" [value]="settings.settings().lastFmSharedSecret" (input)="onInput('lastFmSharedSecret', $event)" style="height: 32; padding: 0 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text);" />
            </div>
          </div>

          <div style="display: flex; flex-direction: row; gap: 10;">
            <div style="display: flex; flex-direction: column; gap: 4; flex-grow: 1;">
              <span style="font-size: 12; color: var(--theme-secondary-text);">Username</span>
              <input type="text" [value]="settings.settings().lastFmUsername" (input)="onInput('lastFmUsername', $event)" style="height: 32; padding: 0 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text);" />
            </div>
            <div style="display: flex; flex-direction: column; gap: 4; flex-grow: 1;">
              <span style="font-size: 12; color: var(--theme-secondary-text);">Password</span>
              <input type="password" [value]="settings.settings().lastFmPassword" (input)="onInput('lastFmPassword', $event)" style="height: 32; padding: 0 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text);" />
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
              style="font-size: 12;"
              [style.color]="settings.settings().lastFmSessionKey ? 'var(--theme-accent-color)' : 'var(--theme-secondary-text)'"
            >
              {{ lastFmStatus() || (settings.settings().lastFmSessionKey ? 'Signed in as ' + (settings.settings().lastFmUsername || 'Last.fm user') : 'Not signed in') }}
            </span>
          </div>
        </div>

        <div style="height: 1; background-color: var(--theme-settings-separators);"></div>

        <!-- ListenBrainz -->
        <div style="display: flex; flex-direction: column; gap: 10;">
          <span style="font-size: 18; font-weight: 600; color: var(--theme-primary-text);">ListenBrainz</span>
          <dp-toggle-switch
            label="Enable ListenBrainz scrobbling"
            [checked]="settings.settings().enableListenbrainzScrobbling"
            [thick]="settings.settings().useThickSliders"
            (checkedChange)="settings.set('enableListenbrainzScrobbling', $event)"
          />

          <div style="display: flex; flex-direction: row; align-items: flex-end; gap: 10;">
            <div style="display: flex; flex-direction: column; gap: 4; flex-grow: 1;">
              <span style="font-size: 12; color: var(--theme-secondary-text);">User token</span>
              <input type="password" [value]="settings.settings().listenbrainzToken" (input)="onInput('listenbrainzToken', $event)" style="height: 32; padding: 0 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text);" />
            </div>
            <dp-accent-button [disabled]="validatingLb()" (pressed)="validateListenBrainzAsync()">
              {{ validatingLb() ? 'Validating...' : 'Validate token' }}
            </dp-accent-button>
          </div>

          @if (settings.settings().listenbrainzUsername) {
            <span style="font-size: 12; color: var(--theme-accent-color);">
              Connected as: {{ settings.settings().listenbrainzUsername }}
            </span>
          }
          @if (lbStatus()) {
            <span style="font-size: 12; color: var(--theme-secondary-text);">{{ lbStatus() }}</span>
          }
        </div>

        <div style="height: 1; background-color: var(--theme-settings-separators);"></div>

        <!-- Discord, Lyrics & Artist Information -->
        <div style="display: flex; flex-direction: column; gap: 10;">
          <span style="font-size: 18; font-weight: 600; color: var(--theme-primary-text);">Rich Presence, Lyrics & Artist Info</span>
          <dp-toggle-switch
            label="Enable Discord Rich Presence"
            [checked]="settings.settings().enableDiscordRichPresence"
            [thick]="settings.settings().useThickSliders"
            (checkedChange)="settings.set('enableDiscordRichPresence', $event)"
          />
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
