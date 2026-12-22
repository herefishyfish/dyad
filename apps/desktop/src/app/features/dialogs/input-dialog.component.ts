import { ChangeDetectionStrategy, Component, Input, NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { DpAccentButtonComponent, DpTransparentButtonComponent } from '@dyad/ui';

@Component({
  selector: 'dp-input-dialog',
  standalone: true,
  imports: [DpAccentButtonComponent, DpTransparentButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="display: flex; flex-direction: column; gap: 14;">
      @if (messageSignal()) {
        <span style="font-size: 13; color: var(--theme-secondary-text);">{{ messageSignal() }}</span>
      }
      <input
        type="text"
        [value]="valueSignal()"
        [placeholder]="placeholderSignal()"
        style="width: 100%; height: 34; padding: 0 10; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text); border-width: 1; border-color: var(--theme-button-border); font-size: 13;"
        (input)="onInput($event)"
        (keydown)="onKeyDown($event)"
      />
      <div style="display: flex; flex-direction: row; justify-content: flex-end; gap: 10;">
        <dp-transparent-button (pressed)="onClose?.(undefined)">{{ cancelLabelSignal() }}</dp-transparent-button>
        <dp-accent-button [disabled]="!canSubmit()" (pressed)="submit()">{{ confirmLabelSignal() }}</dp-accent-button>
      </div>
    </div>
  `,
})
export class InputDialogComponent {
  readonly messageSignal = signal<string>('');
  readonly valueSignal = signal<string>('');
  readonly placeholderSignal = signal<string>('');
  readonly confirmLabelSignal = signal<string>('OK');
  readonly cancelLabelSignal = signal<string>('Cancel');
  private readonly allowEmptySignal = signal<boolean>(false);

  @Input() set message(v: string) {
    this.messageSignal.set(v ?? '');
  }
  @Input() set initialValue(v: string) {
    this.valueSignal.set(v ?? '');
  }
  @Input() set placeholder(v: string) {
    this.placeholderSignal.set(v ?? '');
  }
  @Input() set confirmLabel(v: string) {
    this.confirmLabelSignal.set(v || 'OK');
  }
  @Input() set cancelLabel(v: string) {
    this.cancelLabelSignal.set(v || 'Cancel');
  }
  @Input() set allowEmpty(v: boolean) {
    this.allowEmptySignal.set(Boolean(v));
  }
  @Input() onClose?: (value: string | undefined) => void;

  canSubmit(): boolean {
    return this.allowEmptySignal() || this.valueSignal().trim().length > 0;
  }

  onInput(event: any): void {
    const next = event?.target?.value ?? event?.object?.value ?? '';
    this.valueSignal.set(String(next));
  }

  onKeyDown(event: any): void {
    if (event?.key === 'Enter' && this.canSubmit()) {
      this.submit();
    } else if (event?.key === 'Escape') {
      this.onClose?.(undefined);
    }
  }

  submit(): void {
    if (this.canSubmit()) {
      this.onClose?.(this.valueSignal().trim());
    }
  }
}
