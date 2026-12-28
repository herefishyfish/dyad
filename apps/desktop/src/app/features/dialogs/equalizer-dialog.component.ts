import { ChangeDetectionStrategy, Component, Input, NO_ERRORS_SCHEMA, inject } from '@angular/core';
import { EQUALIZER_MANUAL_PRESET, EqualizerService, SettingsService } from '@dyad/core';
import {
  DpAccentButtonComponent,
  DpSliderComponent,
  DpToggleSwitchComponent,
  DpTransparentButtonComponent,
} from '@dyad/ui';

/**
 * 10-band ISO graphic equalizer dialog wired live to `EqualizerService`
 * (enable toggle, 14 presets + manual, 10 vertical `<dp-slider>` faders -12..+12 dB at 32..16k Hz, Reset).
 */
@Component({
  selector: 'dp-equalizer-dialog',
  standalone: true,
  imports: [DpToggleSwitchComponent, DpSliderComponent, DpTransparentButtonComponent, DpAccentButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="display: flex; flex-direction: column; gap: 16;">
      <div style="display: flex; flex-direction: row; align-items: center; justify-content: space-between; gap: 12;">
        <dp-toggle-switch
          label="Enable equalizer"
          [checked]="equalizer.isEnabled()"
          [thick]="settings.settings().useThickSliders"
          (checkedChange)="equalizer.setEnabled($event)"
        />
        <dp-transparent-button (pressed)="equalizer.reset()">Reset</dp-transparent-button>
      </div>

      <!-- Preset chips (14 built-in presets + manual indicator) -->
      <div style="display: flex; flex-direction: row; flex-wrap: wrap; gap: 6;">
        @for (preset of equalizer.presets; track preset.id) {
          <div
            class="dp-btn dp-chip-btn"
            [class.dp-chip-btn-active]="equalizer.selectedPresetId() === preset.id"
            style="border-radius: 999; padding: 4 11;"
            (tap)="equalizer.selectPreset(preset.id)"
          >
            <span
              class="dp-chip-text"
              [class.dp-chip-text-active]="equalizer.selectedPresetId() === preset.id"
              style="font-size: 11;"
            >{{ formatPresetLabel(preset.id) }}</span>
          </div>
        }
        @if (equalizer.selectedPresetId() === manualPresetId) {
          <div class="dp-status-pill dp-status-pill-active">
            <span class="dp-status-pill-text dp-status-pill-text-active">Manual</span>
          </div>
        }
      </div>

      <!-- 10 vertical ISO frequency faders (-12..+12 dB) -->
      <div
        style="display: flex; flex-direction: row; align-items: stretch; justify-content: space-between; gap: 6; height: 214; padding: 12 10; border-radius: 10; background-color: var(--dp-surface-0); border-width: 1; border-color: var(--dp-border-subtle);"
      >
        @for (freq of equalizer.frequencies; track freq; let i = $index) {
          <div style="display: flex; flex-direction: column; align-items: center; gap: 6; flex-grow: 1;">
            <span style="font-size: 10; color: var(--theme-secondary-text); flex-shrink: 0;">
              {{ formatDb(equalizer.gains()[i]) }}
            </span>
            <div style="width: 28; height: 140; flex-shrink: 0; display: flex; align-items: center; justify-content: center;">
              <dp-slider
                style="display: flex; width: 28; height: 140; flex-shrink: 0;"
                orientation="vertical"
                [verticalHeight]="140"
                [min]="-12"
                [max]="12"
                [step]="0.5"
                [mouseStepSize]="1"
                [alwaysShowThumb]="true"
                [thick]="settings.settings().useThickSliders"
                [disabled]="!equalizer.isEnabled()"
                [value]="equalizer.gains()[i]"
                (valueChange)="equalizer.setBandGain(i, $event)"
              />
            </div>
            <span style="font-size: 10; color: var(--theme-primary-text); flex-shrink: 0;">
              {{ formatFreq(freq) }}
            </span>
          </div>
        }
      </div>

      <div style="display: flex; flex-direction: row; justify-content: flex-end;">
        <dp-accent-button (pressed)="onClose?.()">Close</dp-accent-button>
      </div>
    </div>
  `,
})
export class EqualizerDialogComponent {
  readonly equalizer = inject(EqualizerService);
  readonly settings = inject(SettingsService);
  readonly manualPresetId = EQUALIZER_MANUAL_PRESET;

  @Input() onClose?: () => void;

  formatFreq(hz: number): string {
    return hz >= 1000 ? `${hz / 1000}k` : `${hz}`;
  }

  formatDb(db: number): string {
    const val = Number(db ?? 0);
    return val > 0 ? `+${val}` : `${val}`;
  }

  formatPresetLabel(id: string): string {
    return id
      .split('-')
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }
}
