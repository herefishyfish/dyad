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

/**
 * Dot-based step indicator used by Dyad's Welcome onboarding wizard.
 */
@Component({
  selector: 'dp-step-indicator',
  standalone: true,
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="dp-step-indicator" role="group" aria-label="Onboarding steps">
      @for (step of steps(); track step) {
        <div
          class="dp-btn dp-step-dot"
          role="button"
          [attr.aria-label]="'Step ' + (step + 1) + ' of ' + totalSteps"
          [attr.aria-current]="step === currentStepSignal() ? 'step' : null"
          [class.dp-step-dot-active]="step === currentStepSignal()"
          [class.dp-step-dot-completed]="step < currentStepSignal()"
          (tap)="onStepTap(step)"
        ></div>
      }
    </div>
  `,
})
export class DpStepIndicatorComponent {
  private readonly totalStepsSignal = signal<number>(5);
  readonly currentStepSignal = signal<number>(0);
  private readonly interactiveSignal = signal<boolean>(false);

  @Input()
  set totalSteps(value: number) {
    const parsed = Math.max(1, Math.floor(Number(value) || 1));
    this.totalStepsSignal.set(parsed);
  }
  get totalSteps(): number {
    return this.totalStepsSignal();
  }

  @Input()
  set currentStep(value: number) {
    const parsed = Math.max(0, Math.floor(Number(value) || 0));
    this.currentStepSignal.set(parsed);
  }
  get currentStep(): number {
    return this.currentStepSignal();
  }

  @Input()
  set interactive(value: boolean) {
    this.interactiveSignal.set(Boolean(value));
  }

  @Output() readonly stepSelect = new EventEmitter<number>();

  readonly steps = computed<number[]>(() =>
    Array.from({ length: this.totalStepsSignal() }, (_, i) => i),
  );

  onStepTap(step: number): void {
    if (this.interactiveSignal()) {
      this.stepSelect.emit(step);
    }
  }
}
