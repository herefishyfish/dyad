import { ChangeDetectionStrategy, Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { APP_INFO } from '@dyad/core';
import { DpAccentButtonComponent } from '@dyad/ui';

const MIT_LICENSE_PARAGRAPHS: readonly string[] = [
  'MIT License',
  APP_INFO.copyright,
  'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:',
  'The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.',
  'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.',
];

@Component({
  selector: 'dp-license-dialog',
  standalone: true,
  imports: [DpAccentButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="display: flex; flex-direction: column; gap: 14;">
      <scroll style="height: 280; padding: 12; border-radius: 4; background-color: var(--theme-main-background);">
        <div style="display: flex; flex-direction: column; gap: 10;">
          @for (paragraph of licenseParagraphs; track $index) {
            <span style="font-size: 12; line-height: 1.5; white-space: pre-line; color: var(--theme-primary-text);">{{ paragraph }}</span>
          }
        </div>
      </scroll>
      <div style="display: flex; flex-direction: row; justify-content: flex-end;">
        <dp-accent-button (pressed)="onClose?.()">Close</dp-accent-button>
      </div>
    </div>
  `,
})
export class LicenseDialogComponent {
  readonly licenseParagraphs = MIT_LICENSE_PARAGRAPHS;
  readonly licenseText = MIT_LICENSE_PARAGRAPHS.join('\n\n');
  @Input() onClose?: () => void;
}
