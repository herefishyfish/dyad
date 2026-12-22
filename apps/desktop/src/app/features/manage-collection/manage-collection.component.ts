import { ChangeDetectionStrategy, Component, NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { TitleBarComponent } from '../chrome/title-bar.component';
import { ManageAlbumsComponent } from './manage-albums.component';
import { ManageMusicComponent } from './manage-music.component';
import { ManageRefreshComponent } from './manage-refresh.component';

export type ManageCollectionTab = 'music' | 'refresh' | 'albums';

@Component({
  selector: 'dp-manage-collection-page',
  standalone: true,
  imports: [TitleBarComponent, ManageMusicComponent, ManageRefreshComponent, ManageAlbumsComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="dp-bg-main" style="display: flex; flex-direction: column; width: 100%; height: 100%;">
      <dp-title-bar [showBackButton]="true" title="Manage collection">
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
        @case ('music') { <dp-manage-music /> }
        @case ('refresh') { <dp-manage-refresh /> }
        @case ('albums') { <dp-manage-albums /> }
      }
    </div>
  `,
})
export class ManageCollectionComponent {
  readonly tabs: ReadonlyArray<{ id: ManageCollectionTab; label: string }> = [
    { id: 'music', label: 'Music' },
    { id: 'refresh', label: 'Refresh' },
    { id: 'albums', label: 'Albums' },
  ];
  readonly activeTab = signal<ManageCollectionTab>('music');
}
