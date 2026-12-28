import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  NO_ERRORS_SCHEMA,
  ViewChild,
  signal,
} from '@angular/core';
import { DYAD_MOTION_DURATION, animateDyadCrossfade } from '@dyad/ui';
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
    <div class="dp-page-shell">
      <dp-title-bar [showBackButton]="true" title="Settings">
        @for (tab of tabs; track tab.id) {
          <div
            class="dp-btn dp-titlebar-tab"
            [class.dp-titlebar-tab-active]="activeTab() === tab.id"
            (tap)="selectTab(tab.id)"
          >
            <span
              class="dp-titlebar-tab-label"
              [class.dp-titlebar-tab-label-active]="activeTab() === tab.id"
            >{{ tab.label }}</span>
          </div>
        }
      </dp-title-bar>

      <div #settingsBody class="dp-tab-panel dp-layer-visible">
        @if (hasVisited('appearance')) {
          <div class="dp-tab-panel" [class.dp-layer-visible]="activeTab() === 'appearance'" [class.dp-layer-hidden]="activeTab() !== 'appearance'">
            <dp-appearance-settings />
          </div>
        }
        @if (hasVisited('behavior')) {
          <div class="dp-tab-panel" [class.dp-layer-visible]="activeTab() === 'behavior'" [class.dp-layer-hidden]="activeTab() !== 'behavior'">
            <dp-behavior-settings />
          </div>
        }
        @if (hasVisited('online')) {
          <div class="dp-tab-panel" [class.dp-layer-visible]="activeTab() === 'online'" [class.dp-layer-hidden]="activeTab() !== 'online'">
            <dp-online-settings />
          </div>
        }
        @if (hasVisited('shortcuts')) {
          <div class="dp-tab-panel" [class.dp-layer-visible]="activeTab() === 'shortcuts'" [class.dp-layer-hidden]="activeTab() !== 'shortcuts'">
            <dp-shortcut-settings />
          </div>
        }
        @if (hasVisited('advanced')) {
          <div class="dp-tab-panel" [class.dp-layer-visible]="activeTab() === 'advanced'" [class.dp-layer-hidden]="activeTab() !== 'advanced'">
            <dp-advanced-settings />
          </div>
        }
      </div>
    </div>
  `,
})
export class SettingsComponent {
  @ViewChild('settingsBody') settingsBodyRef?: ElementRef<unknown>;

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
    if (this.activeTab() === id) {
      return;
    }
    if (!this.visitedTabs().has(id)) {
      const next = new Set(this.visitedTabs());
      next.add(id);
      this.visitedTabs.set(next);
    }
    this.activeTab.set(id);
    animateDyadCrossfade(this.settingsBodyRef, { duration: DYAD_MOTION_DURATION.fast, fromY: 6 });
  }

  hasVisited(id: SettingsTabId): boolean {
    return this.visitedTabs().has(id) || this.activeTab() === id;
  }
}
