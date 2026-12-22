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

export type DpDrawerPosition = 'right' | 'bottom';

/**
 * Right-side slide-over drawer (Playback Queue) and bottom sheet (Cover Player queue/volume)
 * replacing Angular Material `MatSidenav` / `MatBottomSheet`.
 */
@Component({
  selector: 'dp-drawer',
  standalone: true,
  imports: [DpIconComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (openSignal()) {
      <div
        class="dp-drawer-overlay"
        [class.dp-drawer-overlay-right]="positionSignal() === 'right'"
        [class.dp-drawer-overlay-bottom]="positionSignal() === 'bottom'"
        [class.dp-drawer-backdrop-visible]="showBackdropSignal()"
        (tap)="onBackdropTap()"
      >
        <div
          class="dp-drawer-panel"
          [class.dp-drawer-panel-right]="positionSignal() === 'right'"
          [class.dp-drawer-panel-bottom]="positionSignal() === 'bottom'"
          [style.width.px]="positionSignal() === 'right' ? sizeSignal() : null"
          [style.height.px]="positionSignal() === 'bottom' ? sizeSignal() : null"
          (tap)="stopPropagation($event)"
        >
          @if (titleSignal() || showCloseButtonSignal()) {
            <div class="dp-drawer-header">
              <span class="dp-drawer-title">{{ titleSignal() }}</span>
              @if (showCloseButtonSignal()) {
                <div class="dp-btn dp-drawer-close-btn" (tap)="close()">
                  <dp-icon name="las la-times" [size]="16" />
                </div>
              }
            </div>
          }
          <div class="dp-drawer-body">
            <ng-content />
          </div>
        </div>
      </div>
    }
  `,
})
export class DpDrawerComponent {
  readonly openSignal = signal<boolean>(false);
  readonly positionSignal = signal<DpDrawerPosition>('right');
  readonly sizeSignal = signal<number>(340);
  readonly titleSignal = signal<string>('');
  readonly showBackdropSignal = signal<boolean>(true);
  readonly showCloseButtonSignal = signal<boolean>(true);
  readonly closeOnBackdropClickSignal = signal<boolean>(true);

  @Input()
  set open(value: boolean) {
    this.openSignal.set(Boolean(value));
  }
  get open(): boolean {
    return this.openSignal();
  }

  @Input()
  set position(value: DpDrawerPosition) {
    this.positionSignal.set(value === 'bottom' ? 'bottom' : 'right');
  }

  @Input()
  set size(value: number) {
    const parsed = Number(value);
    this.sizeSignal.set(Number.isFinite(parsed) && parsed > 0 ? parsed : 340);
  }

  @Input()
  set title(value: string) {
    this.titleSignal.set(value ?? '');
  }

  @Input()
  set showBackdrop(value: boolean) {
    this.showBackdropSignal.set(Boolean(value));
  }

  @Input()
  set showCloseButton(value: boolean) {
    this.showCloseButtonSignal.set(Boolean(value));
  }

  @Input()
  set closeOnBackdropClick(value: boolean) {
    this.closeOnBackdropClickSignal.set(Boolean(value));
  }

  @Output() readonly openChange = new EventEmitter<boolean>();
  @Output() readonly closed = new EventEmitter<void>();

  close(): void {
    if (!this.openSignal()) {
      return;
    }
    this.openSignal.set(false);
    this.openChange.emit(false);
    this.closed.emit();
  }

  onBackdropTap(): void {
    if (this.closeOnBackdropClickSignal()) {
      this.close();
    }
  }

  stopPropagation(event: any): void {
    event?.stopPropagation?.();
  }
}
