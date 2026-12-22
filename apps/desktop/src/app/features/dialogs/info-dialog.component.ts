import { ChangeDetectionStrategy, Component, Input, NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { DpAccentButtonComponent, DpIconComponent } from '@dyad/ui';

@Component({
  selector: 'dp-info-dialog',
  standalone: true,
  imports: [DpIconComponent, DpAccentButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="display: flex; flex-direction: column; gap: 16;">
      <div style="display: flex; flex-direction: row; align-items: center; gap: 12;">
        <dp-icon name="las la-info-circle" [size]="24" color="var(--theme-accent-color)" />
        <span style="font-size: 14; color: var(--theme-primary-text); flex-grow: 1;">{{ messageSignal() }}</span>
      </div>
      <div style="display: flex; flex-direction: row; justify-content: flex-end;">
        <dp-accent-button (pressed)="onClose?.()">{{ okLabelSignal() }}</dp-accent-button>
      </div>
    </div>
  `,
})
export class InfoDialogComponent {
  readonly messageSignal = signal<string>('');
  readonly okLabelSignal = signal<string>('OK');

  @Input() set message(v: string) {
    this.messageSignal.set(v ?? '');
  }
  @Input() set okLabel(v: string) {
    this.okLabelSignal.set(v || 'OK');
  }
  @Input() onClose?: () => void;
}
