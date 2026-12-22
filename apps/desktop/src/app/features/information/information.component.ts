import { ChangeDetectionStrategy, Component, NO_ERRORS_SCHEMA, signal } from '@angular/core';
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
    <div class="dp-bg-main" style="display: flex; flex-direction: column; width: 100%; height: 100%;">
      <dp-title-bar [showBackButton]="true" title="Information">
        <div
          class="dp-btn"
          style="padding: 6 12; border-radius: 4;"
          [style.backgroundColor]="activeTab() === 'about' ? 'var(--theme-selected-item-background)' : 'transparent'"
          (tap)="activeTab.set('about')"
        >
          <span
            style="font-size: 13; font-weight: 600;"
            [style.color]="activeTab() === 'about' ? 'var(--theme-selected-tab-text)' : 'var(--theme-tab-text)'"
          >About</span>
        </div>
        <div
          class="dp-btn"
          style="padding: 6 12; border-radius: 4;"
          [style.backgroundColor]="activeTab() === 'components' ? 'var(--theme-selected-item-background)' : 'transparent'"
          (tap)="activeTab.set('components')"
        >
          <span
            style="font-size: 13; font-weight: 600;"
            [style.color]="activeTab() === 'components' ? 'var(--theme-selected-tab-text)' : 'var(--theme-tab-text)'"
          >Components</span>
        </div>
      </dp-title-bar>

      @if (activeTab() === 'about') {
        <dp-about-page />
      } @else {
        <dp-components-page />
      }
    </div>
  `,
})
export class InformationComponent {
  readonly activeTab = signal<'about' | 'components'>('about');
}
