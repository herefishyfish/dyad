import {
  ChangeDetectionStrategy,
  Component,
  Inject,
  NO_ERRORS_SCHEMA,
  OnDestroy,
  Optional,
  inject,
  signal,
} from '@angular/core';
import { Subscription } from 'rxjs';
import {
  DEFAULT_SETTINGS,
  DYAD_SYSTEM_INTEGRATION,
  ISystemIntegration,
  SettingsService,
} from '@dyad/core';
import { DpAccentButtonComponent, DpTransparentButtonComponent } from '@dyad/ui';

type ShortcutSettingKey =
  | 'searchShortcut'
  | 'refreshCollectionShortcut'
  | 'skipBackwardShortcut'
  | 'skipForwardShortcut';

@Component({
  selector: 'dp-shortcut-settings',
  standalone: true,
  imports: [DpAccentButtonComponent, DpTransparentButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <scroll class="dp-page-scroll">
      <div class="dp-page-content">
        <div class="dp-page-column">
          <div class="dp-section-card">
            <div class="dp-section-heading-group">
              <span class="dp-section-title">Customizable shortcuts</span>
              <span class="dp-section-subtitle">
                Click "Record" and press your desired key combination, or type a shortcut string directly.
              </span>
            </div>

            @for (item of editableShortcuts; track item.key) {
              <div class="dp-row-card">
                <div style="display: flex; flex-direction: column; gap: 2; flex-grow: 1;">
                  <span style="font-size: 13; font-weight: 600; color: var(--dp-text-primary);">{{ item.label }}</span>
                  <span class="dp-type-caption">Default: {{ defaultFor(item.key) }}</span>
                </div>

                <input
                  type="text"
                  class="dp-field-input"
                  [value]="recordingKey() === item.key ? 'Press key...' : settings.settings()[item.key]"
                  (keydown)="onShortcutInputKeyDown(item.key, $event)"
                  style="width: 150; height: 32; font-size: 12;"
                />

                <dp-accent-button (pressed)="toggleRecording(item.key)">
                  {{ recordingKey() === item.key ? 'Cancel' : 'Record' }}
                </dp-accent-button>
                <dp-transparent-button (pressed)="resetShortcut(item.key)">Reset</dp-transparent-button>
              </div>
            }
          </div>

          <div class="dp-section-card">
            <span class="dp-section-title">Built-in reference shortcuts</span>
            @for (ref of referenceShortcuts; track ref.keys) {
              <div class="dp-row-card">
                <span class="dp-type-body">{{ ref.action }}</span>
                <div class="dp-status-pill dp-status-pill-active">
                  <span class="dp-status-pill-text dp-status-pill-text-active">{{ ref.keys }}</span>
                </div>
              </div>
            }
          </div>
        </div>
      </div>
    </scroll>
  `,
})
export class ShortcutSettingsComponent implements OnDestroy {
  readonly settings = inject(SettingsService);
  readonly recordingKey = signal<ShortcutSettingKey | null>(null);

  readonly editableShortcuts: ReadonlyArray<{ key: ShortcutSettingKey; label: string }> = [
    { key: 'searchShortcut', label: 'Focus search box' },
    { key: 'refreshCollectionShortcut', label: 'Refresh collection' },
    { key: 'skipBackwardShortcut', label: 'Skip backward (10s)' },
    { key: 'skipForwardShortcut', label: 'Skip forward (10s)' },
  ];

  readonly referenceShortcuts: ReadonlyArray<{ action: string; keys: string }> = [
    { action: 'Play / Pause', keys: 'Space / MediaPlayPause' },
    { action: 'Next track', keys: 'MediaNextTrack' },
    { action: 'Previous track', keys: 'MediaPreviousTrack' },
    { action: 'Close dialog / Clear search', keys: 'Escape' },
    { action: 'Multi-select items', keys: 'Ctrl + Click / Shift + Click' },
  ];

  private readonly sub = new Subscription();

  constructor(
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
  ) {
    if (this.system) {
      this.sub.add(
        this.system.keyboardShortcut$.subscribe((combo) => {
          const active = this.recordingKey();
          if (active && combo && combo !== 'Escape') {
            this.settings.set(active, combo);
            this.recordingKey.set(null);
          } else if (active && combo === 'Escape') {
            this.recordingKey.set(null);
          }
        }),
      );
    }
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }

  defaultFor(key: ShortcutSettingKey): string {
    return DEFAULT_SETTINGS[key];
  }

  toggleRecording(key: ShortcutSettingKey): void {
    this.recordingKey.set(this.recordingKey() === key ? null : key);
  }

  resetShortcut(key: ShortcutSettingKey): void {
    this.settings.set(key, DEFAULT_SETTINGS[key]);
    if (this.recordingKey() === key) {
      this.recordingKey.set(null);
    }
  }

  onShortcutInputKeyDown(key: ShortcutSettingKey, event: any): void {
    const rawKey = event?.key;
    if (!rawKey || rawKey === 'Control' || rawKey === 'Shift' || rawKey === 'Alt' || rawKey === 'Meta') {
      return;
    }
    event?.preventDefault?.();
    if (rawKey === 'Escape') {
      this.recordingKey.set(null);
      return;
    }
    const parts: string[] = [];
    if (event?.ctrlKey) parts.push('Ctrl');
    if (event?.shiftKey) parts.push('Shift');
    if (event?.altKey) parts.push('Alt');
    const normalized = rawKey.length === 1 && /[a-z]/i.test(rawKey) ? `Key${rawKey.toUpperCase()}` : rawKey;
    parts.push(normalized);
    this.settings.set(key, parts.join('+'));
    this.recordingKey.set(null);
  }
}
