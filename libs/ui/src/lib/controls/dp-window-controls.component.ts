import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  NO_ERRORS_SCHEMA,
  Output,
  signal,
} from '@angular/core';
import { DpIconComponent } from '../icons/dp-icon.component';

/**
 * Custom frameless Windows titlebar controls (Minimize / Maximize-Restore / Close)
 * built with `<div class="dp-btn dp-window-btn">` for MasonKit Windows parity.
 */
@Component({
  selector: 'dp-window-controls',
  standalone: true,
  imports: [DpIconComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="dp-window-controls">
      <div
        class="dp-btn dp-window-btn"
        [class.dp-window-btn-high-contrast]="highContrastSignal()"
        (tap)="minimizeClick.emit()"
      >
        <dp-icon name="window-minimize" [size]="12" />
      </div>

      @if (showMaximizeSignal()) {
        <div
          class="dp-btn dp-window-btn"
          [class.dp-window-btn-high-contrast]="highContrastSignal()"
          (tap)="maximizeRestoreClick.emit()"
        >
          <dp-icon
            [name]="isMaximizedSignal() ? 'window-restore' : 'window-maximize'"
            [size]="12"
          />
        </div>
      }

      <div
        class="dp-btn dp-window-btn dp-window-btn-close"
        [class.dp-window-btn-high-contrast]="highContrastSignal()"
        (tap)="closeClick.emit()"
      >
        <dp-icon name="window-close" [size]="12" />
      </div>
    </div>
  `,
})
export class DpWindowControlsComponent {
  readonly showMaximizeSignal = signal<boolean>(true);
  readonly isMaximizedSignal = signal<boolean>(false);
  readonly highContrastSignal = signal<boolean>(false);

  @Input()
  set showMaximize(value: boolean) {
    this.showMaximizeSignal.set(Boolean(value));
  }

  @Input()
  set isMaximized(value: boolean) {
    this.isMaximizedSignal.set(Boolean(value));
  }

  @Input()
  set highContrast(value: boolean) {
    this.highContrastSignal.set(Boolean(value));
  }

  @Output() readonly minimizeClick = new EventEmitter<void>();
  @Output() readonly maximizeRestoreClick = new EventEmitter<void>();
  @Output() readonly closeClick = new EventEmitter<void>();
}
