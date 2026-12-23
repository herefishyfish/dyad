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
            (tap)="selectTab(tab.id)"
          >
            <span
              style="font-size: 13; font-weight: 600;"
              [style.color]="activeTab() === tab.id ? 'var(--theme-selected-tab-text)' : 'var(--theme-tab-text)'"
            >{{ tab.label }}</span>
          </div>
        }
      </dp-title-bar>

      @if (hasVisited('appearance')) {
        <div [style.display]="activeTab() === 'appearance' ? 'flex' : 'none'" style="flex-direction: column; flex-grow: 1; min-height: 0;">
          <dp-appearance-settings />
        </div>
      }
      @if (hasVisited('behavior')) {
        <div [style.display]="activeTab() === 'behavior' ? 'flex' : 'none'" style="flex-direction: column; flex-grow: 1; min-height: 0;">
          <dp-behavior-settings />
        </div>
      }
      @if (hasVisited('online')) {
        <div [style.display]="activeTab() === 'online' ? 'flex' : 'none'" style="flex-direction: column; flex-grow: 1; min-height: 0;">
          <dp-online-settings />
        </div>
      }
      @if (hasVisited('shortcuts')) {
        <div [style.display]="activeTab() === 'shortcuts' ? 'flex' : 'none'" style="flex-direction: column; flex-grow: 1; min-height: 0;">
          <dp-shortcut-settings />
        </div>
      }
      @if (hasVisited('advanced')) {
        <div [style.display]="activeTab() === 'advanced' ? 'flex' : 'none'" style="flex-direction: column; flex-grow: 1; min-height: 0;">
          <dp-advanced-settings />
        </div>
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
  private readonly visitedTabs = signal<ReadonlySet<SettingsTabId>>(new Set(['appearance']));

  selectTab(id: SettingsTabId): void {
    if (!this.visitedTabs().has(id)) {
      const next = new Set(this.visitedTabs());
      next.add(id);
      this.visitedTabs.set(next);
    }
    this.activeTab.set(id);
  }

  hasVisited(id: SettingsTabId): boolean {
    return this.visitedTabs().has(id) || this.activeTab() === id;
  }
}
