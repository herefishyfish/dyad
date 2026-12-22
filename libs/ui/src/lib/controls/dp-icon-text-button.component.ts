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
 * Icon + label action button using `<div class="dp-btn">` (MasonKit-safe).
 */
@Component({
  selector: 'dp-icon-text-button',
  standalone: true,
  imports: [DpIconComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="dp-btn dp-icon-text-btn"
      [class.dp-icon-text-btn-active]="activeSignal()"
      [class.dp-btn-disabled]="disabledSignal()"
      (tap)="onTap()"
    >
      @if (iconSignal()) {
        <dp-icon [name]="iconSignal()" [size]="iconSizeSignal()" />
      }
      <span class="dp-icon-text-btn-label"><ng-content /></span>
    </div>
  `,
})
export class DpIconTextButtonComponent {
  readonly iconSignal = signal<string>('');
  readonly iconSizeSignal = signal<number>(16);
  readonly activeSignal = signal<boolean>(false);
  readonly disabledSignal = signal<boolean>(false);

  @Input()
  set icon(value: string) {
    this.iconSignal.set(value ?? '');
  }

  @Input()
  set iconSize(value: number) {
    const parsed = Number(value);
    this.iconSizeSignal.set(Number.isFinite(parsed) && parsed > 0 ? parsed : 16);
  }

  @Input()
  set active(value: boolean) {
    this.activeSignal.set(Boolean(value));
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
