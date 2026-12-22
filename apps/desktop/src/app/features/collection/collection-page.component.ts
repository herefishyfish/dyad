import { ChangeDetectionStrategy, Component, NO_ERRORS_SCHEMA } from '@angular/core';
import { TitleBarComponent } from '../chrome';
import { CollectionComponent } from './collection.component';
import { CollectionPlaybackPaneComponent } from '../player';

/**
 * Full-screen `/collection` route composing the frameless Dyad TitleBar,
 * the 6-tab Collection workspace, and the persistent bottom CollectionPlaybackPane.
 */
@Component({
  selector: 'dp-collection-page',
  standalone: true,
  imports: [TitleBarComponent, CollectionComponent, CollectionPlaybackPaneComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="dp-bg-main"
      style="display: flex; flex-direction: column; width: 100%; height: 100%;"
    >
      <dp-title-bar
        [showBackButton]="false"
        [showBrand]="true"
        [showMainMenu]="true"
        [showSwitchPlayer]="true"
      />
      <div style="display: flex; flex-direction: column; flex-grow: 1; width: 100%; height: 100%; min-height: 0;">
        <dp-collection style="display: flex; flex-direction: column; width: 100%; height: 100%; flex-grow: 1; min-height: 0;">
          <dp-collection-playback-pane dpCollectionPlaybackPane />
        </dp-collection>
      </div>
    </div>
  `,
})
export class CollectionPageComponent {}
