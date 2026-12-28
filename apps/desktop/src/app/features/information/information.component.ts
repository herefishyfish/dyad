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
import { AboutComponent } from './about.component';
import { ComponentsComponent } from './components.component';

@Component({
  selector: 'dp-information-page',
  standalone: true,
  imports: [TitleBarComponent, AboutComponent, ComponentsComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="dp-page-shell">
      <dp-title-bar [showBackButton]="true" title="Information">
        <div
          class="dp-btn dp-titlebar-tab"
          [class.dp-titlebar-tab-active]="activeTab() === 'about'"
          (tap)="selectTab('about')"
        >
          <span
            class="dp-titlebar-tab-label"
            [class.dp-titlebar-tab-label-active]="activeTab() === 'about'"
          >About</span>
        </div>
        <div
          class="dp-btn dp-titlebar-tab"
          [class.dp-titlebar-tab-active]="activeTab() === 'components'"
          (tap)="selectTab('components')"
        >
          <span
            class="dp-titlebar-tab-label"
            [class.dp-titlebar-tab-label-active]="activeTab() === 'components'"
          >Components</span>
        </div>
      </dp-title-bar>

      <div #infoBody class="dp-tab-panel dp-layer-visible">
        @if (activeTab() === 'about') {
          <dp-about-page />
        } @else {
          <dp-components-page />
        }
      </div>
    </div>
  `,
})
export class InformationComponent {
  @ViewChild('infoBody') infoBodyRef?: ElementRef<unknown>;

  readonly activeTab = signal<'about' | 'components'>('about');

  selectTab(tab: 'about' | 'components'): void {
    if (this.activeTab() === tab) {
      return;
    }
    this.activeTab.set(tab);
    animateDyadCrossfade(this.infoBodyRef, { duration: DYAD_MOTION_DURATION.fast, fromY: 6 });
  }
}
