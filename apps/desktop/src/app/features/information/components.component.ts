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
    <scroll class="dp-page-scroll">
      <div class="dp-page-content">
        <div class="dp-page-column">
          <div class="dp-section-card">
            <span class="dp-section-title">Open-source components</span>
            @for (comp of components; track comp.name) {
              <div class="dp-row-card">
                <div style="display: flex; flex-direction: column; gap: 4; flex-grow: 1;">
                  <span style="font-size: 14; font-weight: 600; color: var(--dp-text-primary);">{{ comp.name }}</span>
                  <span class="dp-section-subtitle">{{ comp.description }}</span>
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
        </div>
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
