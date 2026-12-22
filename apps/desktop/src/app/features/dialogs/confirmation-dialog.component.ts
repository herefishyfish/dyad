import { ChangeDetectionStrategy, Component, Input, NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { DpAccentButtonComponent, DpTransparentButtonComponent } from '@dyad/ui';

@Component({
  selector: 'dp-confirmation-dialog',
  standalone: true,
  imports: [DpAccentButtonComponent, DpTransparentButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="display: flex; flex-direction: column; gap: 16;">
      <span style="font-size: 14; color: var(--theme-primary-text);">{{ messageSignal() }}</span>
      <div style="display: flex; flex-direction: row; justify-content: flex-end; gap: 10;">
        <dp-transparent-button (pressed)="onClose?.(false)">{{ cancelLabelSignal() }}</dp-transparent-button>
        <dp-accent-button (pressed)="onClose?.(true)">{{ confirmLabelSignal() }}</dp-accent-button>
      </div>
    </div>
  `,
})
export class ConfirmationDialogComponent {
  readonly messageSignal = signal<string>('');
  readonly confirmLabelSignal = signal<string>('Yes');
  readonly cancelLabelSignal = signal<string>('No');

  @Input() set message(v: string) {
    this.messageSignal.set(v ?? '');
  }
  @Input() set confirmLabel(v: string) {
    this.confirmLabelSignal.set(v || 'Yes');
  }
  @Input() set cancelLabel(v: string) {
    this.cancelLabelSignal.set(v || 'No');
  }
  @Input() onClose?: (confirmed: boolean) => void;
}
