import { ChangeDetectionStrategy, Component, Inject, Input, NO_ERRORS_SCHEMA, Optional, signal } from '@angular/core';
import { DYAD_LOGGER, DYAD_SYSTEM_INTEGRATION, ILogger, ISystemIntegration } from '@dyad/core';
import { DpAccentButtonComponent, DpIconComponent, DpTransparentButtonComponent } from '@dyad/ui';

@Component({
  selector: 'dp-error-dialog',
  standalone: true,
  imports: [DpIconComponent, DpAccentButtonComponent, DpTransparentButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="display: flex; flex-direction: column; gap: 14;">
      <div style="display: flex; flex-direction: row; align-items: center; gap: 12;">
        <dp-icon name="las la-exclamation-triangle" [size]="24" color="#f05252" />
        <span style="font-size: 14; color: var(--theme-primary-text); flex-grow: 1;">{{ messageSignal() }}</span>
      </div>
      @if (detailsSignal()) {
        <div style="padding: 10; border-radius: 4; background-color: var(--theme-search-box);">
          <span style="font-size: 12; color: var(--theme-secondary-text);">{{ detailsSignal() }}</span>
        </div>
      }
      <div style="display: flex; flex-direction: row; justify-content: flex-end; gap: 10;">
        @if (showViewLogSignal()) {
          <dp-transparent-button (pressed)="openLog()">View log</dp-transparent-button>
        }
        <dp-accent-button (pressed)="onClose?.()">{{ okLabelSignal() }}</dp-accent-button>
      </div>
    </div>
  `,
})
export class ErrorDialogComponent {
  readonly messageSignal = signal<string>('');
  readonly detailsSignal = signal<string>('');
  readonly okLabelSignal = signal<string>('OK');
  readonly showViewLogSignal = signal<boolean>(true);

  constructor(
    @Optional() @Inject(DYAD_LOGGER) private readonly logger?: ILogger,
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
  ) {}

  @Input() set message(v: string) {
    this.messageSignal.set(v ?? '');
  }
  @Input() set details(v: string) {
    this.detailsSignal.set(v ?? '');
  }
  @Input() set okLabel(v: string) {
    this.okLabelSignal.set(v || 'OK');
  }
  @Input() set showViewLog(v: boolean) {
    this.showViewLogSignal.set(Boolean(v));
  }
  @Input() onClose?: () => void;

  openLog(): void {
    const logPath = this.logger?.getLogFilePath();
    if (logPath && this.system) {
      void this.system.openPathAsync(logPath);
    }
  }
}
