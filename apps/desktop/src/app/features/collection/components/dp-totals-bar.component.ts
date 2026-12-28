import {
  ChangeDetectionStrategy,
  Component,
  Input,
  NO_ERRORS_SCHEMA,
  computed,
  signal,
} from '@angular/core';
import { FormatHelper, SettingsService, TranslatorService } from '@dyad/core';
import { COLLECTION_STYLES } from '../collection.styles';

/**
 * Displays collection totals (`N tracks · size · duration`), honoring `useCompactTotalDuration`.
 */
@Component({
  selector: 'dp-totals-bar',
  standalone: true,
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [COLLECTION_STYLES],
  template: `
    <div class="dp-totals-bar">
      <span class="dp-totals-item dp-timer">{{ trackCountLabel() }}</span>
      <span class="dp-totals-sep">·</span>
      <span class="dp-totals-item dp-timer">{{ formattedSize() }}</span>
      <span class="dp-totals-sep">·</span>
      <span class="dp-totals-item dp-timer">{{ formattedDuration() }}</span>
    </div>
  `,
})
export class DpTotalsBarComponent {
  private readonly trackCountSignal = signal<number>(0);
  private readonly totalSizeBytesSignal = signal<number>(0);
  private readonly totalDurationMsSignal = signal<number>(0);

  @Input()
  set trackCount(value: number) {
    this.trackCountSignal.set(Math.max(0, Math.floor(Number(value) || 0)));
  }

  @Input()
  set totalFileSizeInBytes(value: number) {
    this.totalSizeBytesSignal.set(Math.max(0, Number(value) || 0));
  }

  @Input()
  set totalDurationInMilliseconds(value: number) {
    this.totalDurationMsSignal.set(Math.max(0, Number(value) || 0));
  }

  readonly trackCountLabel = computed<string>(() => {
    const count = this.trackCountSignal();
    const unit = this.translator.get(count === 1 ? 'track' : 'tracks');
    return `${count} ${unit}`;
  });

  readonly formattedSize = computed<string>(() =>
    FormatHelper.formatFileSize(this.totalSizeBytesSignal()),
  );

  readonly formattedDuration = computed<string>(() =>
    FormatHelper.formatTotalDuration(
      this.totalDurationMsSignal(),
      this.settings.settings().useCompactTotalDuration,
    ),
  );

  constructor(
    private readonly settings: SettingsService,
    private readonly translator: TranslatorService,
  ) {}
}
