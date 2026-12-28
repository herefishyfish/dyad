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
    <div class="dp-page-shell">
      <dp-title-bar [showBackButton]="true" title="Manage collection">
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

      <div #manageBody class="dp-tab-panel dp-layer-visible">
        @switch (activeTab()) {
          @case ('music') { <dp-manage-music /> }
          @case ('refresh') { <dp-manage-refresh /> }
          @case ('albums') { <dp-manage-albums /> }
        }
      </div>
    </div>
  `,
})
export class ManageCollectionComponent {
  @ViewChild('manageBody') manageBodyRef?: ElementRef<unknown>;

  readonly tabs: ReadonlyArray<{ id: ManageCollectionTab; label: string }> = [
    { id: 'music', label: 'Music' },
    { id: 'refresh', label: 'Refresh' },
    { id: 'albums', label: 'Albums' },
  ];
  readonly activeTab = signal<ManageCollectionTab>('music');

  selectTab(id: ManageCollectionTab): void {
    if (this.activeTab() === id) {
      return;
    }
    this.activeTab.set(id);
    animateDyadCrossfade(this.manageBodyRef, { duration: DYAD_MOTION_DURATION.fast, fromY: 6 });
  }
}
