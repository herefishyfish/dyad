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
 * Dyad toggle switch built with pure MasonKit flex containers (zero `::before` pseudo-elements).
 * Supports both thin and thick (`useThickSliders`) visual variants.
 */
@Component({
  selector: 'dp-toggle-switch',
  standalone: true,
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="dp-btn dp-toggle-row"
      [class.dp-toggle-disabled]="disabledSignal()"
      (tap)="toggle()"
    >
      <div
        class="dp-toggle-track"
        [class.dp-toggle-track-checked]="checkedSignal()"
        [class.dp-toggle-track-thick]="thickSignal()"
      >
        <div
          class="dp-toggle-thumb"
          [class.dp-toggle-thumb-checked]="checkedSignal()"
          [class.dp-toggle-thumb-thick]="thickSignal()"
        ></div>
      </div>

      <div
        class="dp-toggle-label-wrap"
        [class.dp-toggle-label-active]="checkedSignal() && !disabledSignal()"
      >
        @if (labelSignal()) {
          <span class="dp-toggle-label">{{ labelSignal() }}</span>
        }
        <ng-content />
      </div>
    </div>
  `,
})
export class DpToggleSwitchComponent {
  readonly checkedSignal = signal<boolean>(false);
  readonly disabledSignal = signal<boolean>(false);
  readonly thickSignal = signal<boolean>(false);
  readonly labelSignal = signal<string>('');

  @Input()
  set checked(value: boolean) {
    this.checkedSignal.set(Boolean(value));
  }
  get checked(): boolean {
    return this.checkedSignal();
  }

  @Input()
  set disabled(value: boolean) {
    this.disabledSignal.set(Boolean(value));
  }

  @Input()
  set thick(value: boolean) {
    this.thickSignal.set(Boolean(value));
  }

  @Input()
  set label(value: string) {
    this.labelSignal.set(value ?? '');
  }

  @Output() readonly checkedChange = new EventEmitter<boolean>();

  toggle(): void {
    if (this.disabledSignal()) {
      return;
    }
    const next = !this.checkedSignal();
    this.checkedSignal.set(next);
    this.checkedChange.emit(next);
  }
}
