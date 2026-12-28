import { ChangeDetectionStrategy, Component, Input, NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { TitleBarComponent } from '../chrome';
import { CollectionComponent } from './collection.component';
import { CollectionPlaybackPaneComponent } from '../player';

/**
 * Full-screen `/collection` route composing the frameless Dyad TitleBar,
 * the 6-tab Collection workspace, and the persistent bottom CollectionPlaybackPane.
 * Stays mounted in Layer 0 while overlay routes open on top; `[active]` pauses
 * background timers/visualizer and yields window drag regions cleanly.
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
        [dragDisabled]="!activeSignal()"
      />
      <div style="display: flex; flex-direction: column; flex-grow: 1; width: 100%; height: 100%; min-height: 0;">
        <dp-collection style="display: flex; flex-direction: column; width: 100%; height: 100%; flex-grow: 1; min-height: 0;">
          <dp-collection-playback-pane
            dpCollectionPlaybackPane
            [active]="activeSignal()"
          />
        </dp-collection>
      </div>
    </div>
  `,
})
export class CollectionPageComponent {
  readonly activeSignal = signal<boolean>(true);

  @Input()
  set active(value: boolean) {
    this.activeSignal.set(Boolean(value));
  }
}
