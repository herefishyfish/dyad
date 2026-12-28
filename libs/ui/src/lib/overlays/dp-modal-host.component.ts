import { NgComponentOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  NO_ERRORS_SCHEMA,
  inject,
} from '@angular/core';
import { DpIconComponent } from '../icons/dp-icon.component';
import { animateDyadEntrance } from '../motion/dyad-motion';
import { DpModalAction, DpModalEntry, DpModalService } from './dp-modal.service';

/**
 * Root modal dialog overlay host replacing Angular Material `MatDialog`.
 * Mount once near the root of the application shell.
 */
@Component({
  selector: 'dp-modal-host',
  standalone: true,
  imports: [NgComponentOutlet, DpIconComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (modal of modalService.modals(); track modal.id) {
      <div class="dp-modal-backdrop" (tap)="onBackdropTap(modal)">
        <div
          class="dp-modal-card dp-motion-pop"
          [style.width.px]="modal.config.width"
          [style.maxWidth.px]="modal.config.maxWidth ?? null"
          (loaded)="onModalCardLoaded($event)"
          (tap)="stopPropagation($event)"
        >
          @if (modal.config.title || modal.config.showCloseButton) {
            <div class="dp-modal-header">
              <span class="dp-modal-title">{{ modal.config.title ?? '' }}</span>
              @if (modal.config.showCloseButton) {
                <div class="dp-btn dp-modal-close-btn" (tap)="modalService.close(modal.id)">
                  <dp-icon name="las la-times" [size]="16" />
                </div>
              }
            </div>
          }

          <div class="dp-modal-body">
            @if (modal.config.message) {
              <span class="dp-modal-message">{{ modal.config.message }}</span>
            }

            @if (modal.config.component) {
              <ng-container
                [ngComponentOutlet]="modal.config.component"
                [ngComponentOutletInputs]="modal.config.componentInputs"
              />
            }
          </div>

          @if (modal.config.actions && modal.config.actions.length > 0) {
            <div class="dp-modal-footer">
              @for (action of modal.config.actions; track action.label) {
                <div
                  class="dp-btn"
                  [class.dp-accent-btn]="action.variant === 'accent'"
                  [class.dp-transparent-btn]="action.variant !== 'accent' && action.variant !== 'danger'"
                  [class.dp-danger-btn]="action.variant === 'danger'"
                  (tap)="onActionTap(modal, action)"
                >
                  <span
                    [class.dp-accent-btn-text]="action.variant === 'accent' || action.variant === 'danger'"
                    [class.dp-transparent-btn-text]="action.variant !== 'accent' && action.variant !== 'danger'"
                  >{{ action.label }}</span>
                </div>
              }
            </div>
          }
        </div>
      </div>
    }
  `,
})
export class DpModalHostComponent {
  readonly modalService = inject(DpModalService);

  onBackdropTap(modal: DpModalEntry): void {
    if (modal.config.closeOnBackdropClick) {
      this.modalService.close(modal.id);
    }
  }

  onActionTap(modal: DpModalEntry, action: DpModalAction): void {
    this.modalService.close(modal.id, action.result);
  }

  onModalCardLoaded(event: unknown): void {
    animateDyadEntrance(event, 'modal', { deferFrame: true });
  }

  stopPropagation(event: any): void {
    event?.stopPropagation?.();
  }
}
