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
import {
  DpRatingValue,
  DpStarState,
  clampRating,
  computeRatingFromStarClick,
  computeStarState,
} from './rating-love.math';

/**
 * Interactive 5-star half-star rating control (`0..10` internal scale).
 * Each star exposes left (half-star) and right (full-star) hit zones for reliable MasonKit Windows clicks.
 */
@Component({
  selector: 'dp-rating',
  standalone: true,
  imports: [DpIconComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="dp-rating" [class.dp-rating-readonly]="readonlySignal()">
      @for (star of stars; track star) {
        <div
          class="dp-rating-star"
          [style.width.px]="sizeSignal() + 2"
          [style.height.px]="sizeSignal() + 4"
        >
          <dp-icon
            [name]="starIconName(star)"
            [size]="sizeSignal()"
            [color]="starState(star) === 'empty' ? '' : accentColorSignal()"
          />
          @if (!readonlySignal()) {
            <div class="dp-rating-hit-overlay">
              <div class="dp-rating-hit-half" (tap)="onStarHalfTap(star, true)"></div>
              <div class="dp-rating-hit-half" (tap)="onStarHalfTap(star, false)"></div>
            </div>
          }
        </div>
      }
    </div>
  `,
})
export class DpRatingComponent {
  readonly stars = [1, 2, 3, 4, 5] as const;

  private readonly ratingSignal = signal<DpRatingValue>(0);
  readonly sizeSignal = signal<number>(14);
  readonly readonlySignal = signal<boolean>(false);
  readonly accentColorSignal = signal<string>('');

  @Input()
  set rating(value: number) {
    this.ratingSignal.set(clampRating(Number(value)));
  }
  get rating(): DpRatingValue {
    return this.ratingSignal();
  }

  @Input()
  set size(value: number) {
    const parsed = Number(value);
    this.sizeSignal.set(Number.isFinite(parsed) && parsed > 0 ? parsed : 14);
  }

  @Input()
  set readonly(value: boolean) {
    this.readonlySignal.set(Boolean(value));
  }

  @Input()
  set accentColor(value: string) {
    this.accentColorSignal.set(value ?? '');
  }

  @Output() readonly ratingChange = new EventEmitter<DpRatingValue>();

  starState(starIndex: number): DpStarState {
    return computeStarState(this.ratingSignal(), starIndex);
  }

  starIconName(starIndex: number): string {
    const state = this.starState(starIndex);
    if (state === 'full') {
      return 'fas fa-star';
    }
    if (state === 'half') {
      return 'fas fa-star-half-alt';
    }
    return 'far fa-star';
  }

  onStarHalfTap(starIndex: number, isLeftHalf: boolean): void {
    if (this.readonlySignal()) {
      return;
    }
    const next = computeRatingFromStarClick(this.ratingSignal(), starIndex, isLeftHalf);
    this.ratingSignal.set(next);
    this.ratingChange.emit(next);
  }
}
