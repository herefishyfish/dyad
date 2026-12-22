import { ChangeDetectionStrategy, Component, NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { TitleBarComponent } from '../chrome/title-bar.component';
import { AdvancedSettingsComponent } from './advanced-settings.component';
import { AppearanceSettingsComponent } from './appearance-settings.component';
import { BehaviorSettingsComponent } from './behavior-settings.component';
import { OnlineSettingsComponent } from './online-settings.component';
import { ShortcutSettingsComponent } from './shortcut-settings.component';

export type SettingsTabId = 'appearance' | 'behavior' | 'online' | 'shortcuts' | 'advanced';

@Component({
  selector: 'dp-settings-page',
  standalone: true,
  imports: [
    TitleBarComponent,
    AppearanceSettingsComponent,
    BehaviorSettingsComponent,
    OnlineSettingsComponent,
    ShortcutSettingsComponent,
    AdvancedSettingsComponent,
  ],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="dp-bg-main" style="display: flex; flex-direction: column; width: 100%; height: 100%;">
      <dp-title-bar [showBackButton]="true" title="Settings">
        @for (tab of tabs; track tab.id) {
          <div
            class="dp-btn"
            style="padding: 6 12; border-radius: 4;"
            [style.backgroundColor]="activeTab() === tab.id ? 'var(--theme-selected-item-background)' : 'transparent'"
            (tap)="activeTab.set(tab.id)"
          >
            <span
              style="font-size: 13; font-weight: 600;"
              [style.color]="activeTab() === tab.id ? 'var(--theme-selected-tab-text)' : 'var(--theme-tab-text)'"
            >{{ tab.label }}</span>
          </div>
        }
      </dp-title-bar>

      @switch (activeTab()) {
        @case ('appearance') { <dp-appearance-settings /> }
        @case ('behavior') { <dp-behavior-settings /> }
        @case ('online') { <dp-online-settings /> }
        @case ('shortcuts') { <dp-shortcut-settings /> }
        @case ('advanced') { <dp-advanced-settings /> }
      }
    </div>
  `,
})
export class SettingsComponent {
  readonly tabs: ReadonlyArray<{ id: SettingsTabId; label: string }> = [
    { id: 'appearance', label: 'Appearance' },
    { id: 'behavior', label: 'Behavior' },
    { id: 'online', label: 'Online' },
    { id: 'shortcuts', label: 'Shortcuts' },
    { id: 'advanced', label: 'Advanced' },
  ];

  readonly activeTab = signal<SettingsTabId>('appearance');
}
