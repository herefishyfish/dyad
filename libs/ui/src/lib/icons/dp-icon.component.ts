import {
  ChangeDetectionStrategy,
  Component,
  Input,
  NO_ERRORS_SCHEMA,
  OnDestroy,
  computed,
  signal,
} from '@angular/core';
import { DpIconDefinition, resolveDpIcon } from './icon-registry';

/**
 * Renders Dyad Line Awesome / Font Awesome icons as direct Unicode glyphs
 * inside a MasonKit `<span>` (NO `::before` pseudo-elements).
 */
@Component({
  selector: 'dp-icon',
  standalone: true,
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span
      class="dp-icon"
      aria-hidden="true"
      [class]="'dp-icon dp-icon-' + resolved().fontSet"
      [style.fontFamily]="useFallback() ? fallbackFontFamily : resolved().fontFamily"
      [style.fontWeight]="resolved().fontWeight"
      [style.fontSize.px]="sizeSignal()"
      [style.color]="colorSignal() || null"
      [style.transform]="spinTransform()"
    >{{ useFallback() ? resolved().fallback : resolved().glyph }}</span>
  `,
})
export class DpIconComponent implements OnDestroy {
  private readonly nameSignal = signal<string>('');
  readonly sizeSignal = signal<number>(16);
  readonly colorSignal = signal<string>('');
  readonly useFallback = signal<boolean>(false);
  private readonly spinSignal = signal<boolean>(false);
  private readonly rotationDeg = signal<number>(0);

  private spinTimer: ReturnType<typeof setInterval> | null = null;

  readonly fallbackFontFamily = "'Open Sans', 'Segoe UI Symbol', sans-serif";

  readonly resolved = computed<DpIconDefinition>(() => resolveDpIcon(this.nameSignal()));

  readonly spinTransform = computed<string | null>(() =>
    this.spinSignal() ? `rotate(${this.rotationDeg()}deg)` : null,
  );

  @Input()
  set name(value: string) {
    this.nameSignal.set(value ?? '');
  }
  get name(): string {
    return this.nameSignal();
  }

  @Input()
  set size(value: number) {
    const parsed = Number(value);
    this.sizeSignal.set(Number.isFinite(parsed) && parsed > 0 ? parsed : 16);
  }
  get size(): number {
    return this.sizeSignal();
  }

  @Input()
  set color(value: string) {
    this.colorSignal.set(value ?? '');
  }
  get color(): string {
    return this.colorSignal();
  }

  @Input()
  set fallback(value: boolean) {
    this.useFallback.set(Boolean(value));
  }
  get fallback(): boolean {
    return this.useFallback();
  }

  @Input()
  set spin(value: boolean) {
    const enabled = Boolean(value);
    this.spinSignal.set(enabled);
    this.syncSpinTimer(enabled);
  }
  get spin(): boolean {
    return this.spinSignal();
  }

  ngOnDestroy(): void {
    this.syncSpinTimer(false);
  }

  private syncSpinTimer(enabled: boolean): void {
    if (this.spinTimer !== null) {
      clearInterval(this.spinTimer);
      this.spinTimer = null;
    }
    if (!enabled) {
      this.rotationDeg.set(0);
      return;
    }
    this.spinTimer = setInterval(() => {
      this.rotationDeg.update((deg) => (deg + 15) % 360);
    }, 40);
  }
}
