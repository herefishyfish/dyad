import { ChangeDetectionStrategy, Component, NO_ERRORS_SCHEMA, inject } from '@angular/core';
import {
  DpDrawerComponent,
  DpSliderComponent,
  DpToggleSwitchComponent,
  DpTransparentButtonComponent,
} from '@dyad/ui';
import { MobileAppStateService } from './mobile-app-state.service';

@Component({
  selector: 'dp-mobile-equalizer-sheet',
  standalone: true,
  imports: [DpDrawerComponent, DpSliderComponent, DpToggleSwitchComponent, DpTransparentButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dp-drawer
      position="bottom"
      [size]="460"
      title="10-Band Equalizer"
      [open]="state.equalizerOpen()"
      (openChange)="state.equalizerOpen.set($event)"
    >
      <div class="m-eq-body">
        <div class="m-eq-top-row">
          <dp-toggle-switch
            label="Enable Equalizer"
            [checked]="state.equalizer.isEnabled()"
            (checkedChange)="state.equalizer.setEnabled($event)"
          />
          <dp-transparent-button (pressed)="state.equalizer.reset()">Reset</dp-transparent-button>
        </div>

        <!-- Presets -->
        <div class="m-eq-presets">
          @for (preset of state.equalizer.presets; track preset.id) {
            <div
              class="dp-btn m-preset-pill"
              [style.backgroundColor]="state.equalizer.selectedPresetId() === preset.id ? state.accentColor() : 'transparent'"
              [style.borderColor]="state.borderColor()"
              (tap)="state.equalizer.selectPreset(preset.id)"
            >
              <span
                class="m-preset-text"
                [style.color]="state.equalizer.selectedPresetId() === preset.id ? '#ffffff' : state.secondaryText()"
              >{{ preset.id }}</span>
            </div>
          }
        </div>

        <!-- 10 Vertical Faders -->
        <div class="m-eq-bands">
          @for (freq of state.equalizer.frequencies; track freq; let i = $index) {
            <div class="m-eq-band">
              <span class="m-eq-db" [style.color]="state.secondaryText()">{{ state.equalizer.gains()[i] }}</span>
              <div class="m-eq-slider-wrap">
                <dp-slider
                  orientation="vertical"
                  [verticalHeight]="140"
                  [min]="-12"
                  [max]="12"
                  [step]="0.5"
                  [value]="state.equalizer.gains()[i]"
                  [disabled]="!state.equalizer.isEnabled()"
                  [alwaysShowThumb]="true"
                  [accentColor]="state.accentColor()"
                  (valueChange)="state.equalizer.setBandGain(i, $event)"
                />
              </div>
              <span class="m-eq-freq" [style.color]="state.secondaryText()">{{ freq }}</span>
            </div>
          }
        </div>
      </div>
    </dp-drawer>
  `,
})
export class MobileEqualizerSheetComponent {
  readonly state = inject(MobileAppStateService);
}
