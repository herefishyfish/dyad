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
import { DpLoveState, nextLoveState, normalizeLoveState } from './rating-love.math';

/**
 * Interactive 3-state heart/love toggle (`0` neutral -> `1` loved -> `-1` disliked -> `0`).
 */
@Component({
  selector: 'dp-love',
  standalone: true,
  imports: [DpIconComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="dp-btn dp-love"
      [class.dp-love-active]="loveSignal() !== 0"
      [class.dp-love-readonly]="readonlySignal()"
      (tap)="toggle()"
    >
      <dp-icon
        [name]="iconName()"
        [size]="sizeSignal()"
        [color]="loveSignal() === 0 ? '' : accentColorSignal()"
      />
    </div>
  `,
})
export class DpLoveComponent {
  readonly loveSignal = signal<DpLoveState>(0);
  readonly sizeSignal = signal<number>(14);
  readonly readonlySignal = signal<boolean>(false);
  readonly accentColorSignal = signal<string>('');

  @Input()
  set love(value: number) {
    this.loveSignal.set(normalizeLoveState(Number(value)));
  }
  get love(): DpLoveState {
    return this.loveSignal();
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

  @Output() readonly loveChange = new EventEmitter<DpLoveState>();

  readonly iconName = computed<string>(() => {
    switch (this.loveSignal()) {
      case 1:
        return 'fas fa-heart';
      case -1:
        return 'fas fa-heart-crack';
      default:
        return 'far fa-heart';
    }
  });

  toggle(): void {
    if (this.readonlySignal()) {
      return;
    }
    const next = nextLoveState(this.loveSignal());
    this.loveSignal.set(next);
    this.loveChange.emit(next);
  }
}
