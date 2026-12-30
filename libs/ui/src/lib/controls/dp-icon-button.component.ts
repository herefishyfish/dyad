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
import { MasonPointerEventLike, isSecondaryMouseButton } from '../utils/mason-helpers';

/**
 * Circular / square icon-only button using `<div class="dp-btn">` (never `<button>` on MasonKit).
 * Supports right-click via `pointerup` `button === 2`.
 */
@Component({
  selector: 'dp-icon-button',
  standalone: true,
  imports: [DpIconComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="dp-btn dp-icon-btn"
      role="button"
      [attr.aria-label]="ariaLabelSignal() || null"
      [class.dp-icon-btn-active]="activeSignal()"
      [class.dp-btn-disabled]="disabledSignal()"
      [style.width.px]="buttonSizeSignal()"
      [style.height.px]="buttonSizeSignal()"
      [style.borderRadius.px]="buttonSizeSignal() / 2"
      (tap)="onTap()"
      (pointerup)="onPointerUp($event)"
    >
      <dp-icon
        [name]="iconSignal()"
        [size]="sizeSignal()"
        [color]="colorSignal()"
      />
    </div>
  `,
})
export class DpIconButtonComponent {
  readonly iconSignal = signal<string>('');
  readonly sizeSignal = signal<number>(16);
  readonly buttonSizeSignal = signal<number>(32);
  readonly activeSignal = signal<boolean>(false);
  readonly disabledSignal = signal<boolean>(false);
  readonly colorSignal = signal<string>('');
  readonly ariaLabelSignal = signal<string>('');

  @Input()
  set ariaLabel(value: string) {
    this.ariaLabelSignal.set(value ?? '');
  }

  @Input()
  set icon(value: string) {
    this.iconSignal.set(value ?? '');
  }

  @Input()
  set size(value: number) {
    const parsed = Number(value);
    this.sizeSignal.set(Number.isFinite(parsed) && parsed > 0 ? parsed : 16);
  }

  @Input()
  set buttonSize(value: number) {
    const parsed = Number(value);
    this.buttonSizeSignal.set(Number.isFinite(parsed) && parsed > 0 ? parsed : 32);
  }

  @Input()
  set active(value: boolean) {
    this.activeSignal.set(Boolean(value));
  }

  @Input()
  set disabled(value: boolean) {
    this.disabledSignal.set(Boolean(value));
  }

  @Input()
  set color(value: string) {
    this.colorSignal.set(value ?? '');
  }

  @Output() readonly pressed = new EventEmitter<void>();
  @Output() readonly contextMenu = new EventEmitter<MasonPointerEventLike>();

  onTap(): void {
    if (!this.disabledSignal()) {
      this.pressed.emit();
    }
  }

  onPointerUp(event: MasonPointerEventLike): void {
    if (!this.disabledSignal() && isSecondaryMouseButton(event)) {
      event.preventDefault?.();
      event.stopPropagation?.();
      this.contextMenu.emit(event);
    }
  }
}
