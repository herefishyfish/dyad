import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  NO_ERRORS_SCHEMA,
  Output,
  signal,
} from '@angular/core';

/**
 * Primary themed accent button using `<div class="dp-btn">` (MasonKit-safe).
 */
@Component({
  selector: 'dp-accent-button',
  standalone: true,
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="dp-btn dp-accent-btn"
      [class.dp-btn-fill]="fillSignal()"
      [class.dp-btn-disabled]="disabledSignal()"
      (tap)="onTap()"
    >
      <span class="dp-accent-btn-text"><ng-content /></span>
    </div>
  `,
})
export class DpAccentButtonComponent {
  readonly fillSignal = signal<boolean>(false);
  readonly disabledSignal = signal<boolean>(false);

  @Input()
  set fill(value: boolean) {
    this.fillSignal.set(Boolean(value));
  }

  @Input()
  set disabled(value: boolean) {
    this.disabledSignal.set(Boolean(value));
  }

  @Output() readonly pressed = new EventEmitter<void>();

  onTap(): void {
    if (!this.disabledSignal()) {
      this.pressed.emit();
    }
  }
}
