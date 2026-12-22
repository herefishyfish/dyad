import { ChangeDetectionStrategy, Component, Inject, NO_ERRORS_SCHEMA, Optional } from '@angular/core';
import {
  DYAD_SYSTEM_INTEGRATION,
  EXTERNAL_COMPONENTS,
  ISystemIntegration,
} from '@dyad/core';
import { DpTransparentButtonComponent } from '@dyad/ui';

@Component({
  selector: 'dp-components-page',
  standalone: true,
  imports: [DpTransparentButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <scroll style="flex-grow: 1; padding: 24 32;">
      <div style="display: flex; flex-direction: column; gap: 12; max-width: 720;">
        <span style="font-size: 18; font-weight: 600; color: var(--theme-primary-text);">Open-source components</span>
        @for (comp of components; track comp.name) {
          <div
            style="display: flex; flex-direction: row; align-items: center; justify-content: space-between; padding: 12 14; border-radius: 6; background-color: var(--theme-side-pane-background); gap: 12;"
          >
            <div style="display: flex; flex-direction: column; gap: 4; flex-grow: 1;">
              <span style="font-size: 14; font-weight: 600; color: var(--theme-primary-text);">{{ comp.name }}</span>
              <span style="font-size: 12; color: var(--theme-secondary-text);">{{ comp.description }}</span>
            </div>
            <div style="display: flex; flex-direction: row; gap: 8; flex-shrink: 0;">
              @if (comp.url) {
                <dp-transparent-button (pressed)="openUrl(comp.url)">Website</dp-transparent-button>
              }
              @if (comp.licenseUrl) {
                <dp-transparent-button (pressed)="openUrl(comp.licenseUrl)">License</dp-transparent-button>
              }
            </div>
          </div>
        }
      </div>
    </scroll>
  `,
})
export class ComponentsComponent {
  readonly components = EXTERNAL_COMPONENTS;

  constructor(
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
  ) {}

  openUrl(url: string): void {
    void this.system?.openExternalUrlAsync(url);
  }
}
