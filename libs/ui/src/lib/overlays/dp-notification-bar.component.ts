import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  NO_ERRORS_SCHEMA,
  Output,
  computed,
  signal,
} from '@angular/core';
import { DpIconComponent } from '../icons/dp-icon.component';

export type DpNotificationSeverity = 'info' | 'warning' | 'error' | 'success' | 'progress';

/**
 * Dyad's top in-app toast / status notification bar
 * (indexing progress, update available, info/warning/error).
 */
@Component({
  selector: 'dp-notification-bar',
  standalone: true,
  imports: [DpIconComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visibleSignal()) {
      <div
        class="dp-notification-bar"
        [class]="'dp-notification-bar dp-notification-' + severitySignal()"
      >
        <div class="dp-notification-leading">
          <dp-icon
            [name]="resolvedIcon()"
            [size]="16"
            [spin]="animateIconSignal()"
          />
          <span class="dp-notification-text">{{ messageSignal() }}</span>
        </div>

        <div class="dp-notification-actions">
          @if (actionLabelSignal()) {
            <div class="dp-btn dp-notification-action-btn" (tap)="actionClick.emit()">
              <span class="dp-notification-action-text">{{ actionLabelSignal() }}</span>
            </div>
          }
          @if (showCloseButtonSignal()) {
            <div class="dp-btn dp-notification-close-btn" (tap)="dismiss()">
              <dp-icon name="las la-times" [size]="15" />
            </div>
          }
        </div>
      </div>
    }
  `,
})
export class DpNotificationBarComponent {
  readonly visibleSignal = signal<boolean>(false);
  readonly messageSignal = signal<string>('');
  readonly iconSignal = signal<string>('');
  readonly severitySignal = signal<DpNotificationSeverity>('info');
  readonly animateIconSignal = signal<boolean>(false);
  readonly showCloseButtonSignal = signal<boolean>(true);
  readonly actionLabelSignal = signal<string>('');

  @Input()
  set visible(value: boolean) {
    this.visibleSignal.set(Boolean(value));
  }
  get visible(): boolean {
    return this.visibleSignal();
  }

  @Input()
  set message(value: string) {
    this.messageSignal.set(value ?? '');
  }

  @Input()
  set icon(value: string) {
    this.iconSignal.set(value ?? '');
  }

  @Input()
  set severity(value: DpNotificationSeverity) {
    this.severitySignal.set(value ?? 'info');
  }

  @Input()
  set animateIcon(value: boolean) {
    this.animateIconSignal.set(Boolean(value));
  }

  @Input()
  set showCloseButton(value: boolean) {
    this.showCloseButtonSignal.set(Boolean(value));
  }

  @Input()
  set actionLabel(value: string) {
    this.actionLabelSignal.set(value ?? '');
  }

  @Output() readonly dismissed = new EventEmitter<void>();
  @Output() readonly actionClick = new EventEmitter<void>();

  readonly resolvedIcon = computed<string>(() => {
    const custom = this.iconSignal().trim();
    if (custom) {
      return custom;
    }
    switch (this.severitySignal()) {
      case 'progress':
        return 'las la-sync';
      case 'warning':
        return 'las la-exclamation-triangle';
      case 'error':
        return 'las la-exclamation';
      case 'success':
        return 'las la-check';
      default:
        return 'las la-info-circle';
    }
  });

  dismiss(): void {
    this.visibleSignal.set(false);
    this.dismissed.emit();
  }
}
