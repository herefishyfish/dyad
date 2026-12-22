import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  NO_ERRORS_SCHEMA,
  Output,
  ViewChild,
  computed,
  signal,
} from '@angular/core';
import { DpIconComponent } from '../icons/dp-icon.component';

/**
 * Dyad search box with live input, clear button, Escape-to-clear handling,
 * and imperative `focus()` / `blur()` / `clear()` handles for Ctrl+F shortcut wiring.
 */
@Component({
  selector: 'dp-search-box',
  standalone: true,
  imports: [DpIconComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="dp-search-box"
      [class.dp-search-box-highlight]="hasText()"
      [class.dp-search-box-disabled]="disabledSignal()"
    >
      <input
        #searchInput
        class="dp-search-input"
        type="text"
        [value]="valueSignal()"
        [placeholder]="placeholderSignal()"
        [disabled]="disabledSignal()"
        (input)="onInput($event)"
        (keydown)="onKeyDown($event)"
      />
      @if (!hasText()) {
        <div class="dp-search-icon-wrap">
          <dp-icon name="las la-search" [size]="14" />
        </div>
      } @else {
        <div class="dp-btn dp-search-clear-btn" (tap)="clear()">
          <dp-icon name="las la-times" [size]="14" />
        </div>
      }
    </div>
  `,
})
export class DpSearchBoxComponent {
  @ViewChild('searchInput') searchInputRef?: ElementRef<any>;

  readonly valueSignal = signal<string>('');
  readonly placeholderSignal = signal<string>('Search...');
  readonly disabledSignal = signal<boolean>(false);

  @Input()
  set value(v: string) {
    this.valueSignal.set(v ?? '');
  }
  get value(): string {
    return this.valueSignal();
  }

  @Input()
  set placeholder(v: string) {
    this.placeholderSignal.set(v ?? '');
  }

  @Input()
  set disabled(v: boolean) {
    this.disabledSignal.set(Boolean(v));
  }

  @Output() readonly valueChange = new EventEmitter<string>();
  @Output() readonly cleared = new EventEmitter<void>();
  @Output() readonly submitted = new EventEmitter<string>();

  readonly hasText = computed<boolean>(() => this.valueSignal().length > 0);

  onInput(event: any): void {
    const nextValue =
      typeof event?.target?.value === 'string'
        ? event.target.value
        : typeof event?.object?.value === 'string'
          ? event.object.value
          : typeof event?.value === 'string'
            ? event.value
            : '';

    this.valueSignal.set(nextValue);
    this.valueChange.emit(nextValue);
  }

  onKeyDown(event: any): void {
    const key = event?.key;
    if (key === 'Escape') {
      event?.preventDefault?.();
      this.clear();
      this.blur();
    } else if (key === 'Enter') {
      this.submitted.emit(this.valueSignal());
    }
  }

  clear(): void {
    if (this.valueSignal().length === 0) {
      return;
    }
    this.valueSignal.set('');
    const el = this.searchInputRef?.nativeElement;
    if (el && 'value' in el) {
      el.value = '';
    }
    this.valueChange.emit('');
    this.cleared.emit();
  }

  focus(): void {
    const el = this.searchInputRef?.nativeElement;
    if (!el) {
      return;
    }
    if (typeof el.focus === 'function') {
      el.focus();
    }
    if (typeof el.select === 'function') {
      el.select();
    }
  }

  blur(): void {
    const el = this.searchInputRef?.nativeElement;
    if (el && typeof el.blur === 'function') {
      el.blur();
    }
  }
}
