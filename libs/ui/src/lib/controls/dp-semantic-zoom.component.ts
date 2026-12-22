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

export const DP_ALPHABETICAL_HEADERS: readonly string[] = [
  '#', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm',
  'n', 'o', 'p', 'q', 'r', 's', 't', 'u', 'v', 'w', 'x', 'y', 'z',
];

/**
 * A-Z semantic zoom jump overlay for Artists, Genres, Albums, and Tracks.
 * Groups headers into 4-column rows matching upstream Dyad `SemanticZoomComponent`.
 */
@Component({
  selector: 'dp-semantic-zoom',
  standalone: true,
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visibleSignal()) {
      <div class="dp-semantic-zoom-backdrop" (tap)="dismiss()">
        <div class="dp-semantic-zoom-grid" (tap)="stopPropagation($event)">
          @for (row of headerRows(); track $index) {
            <div class="dp-semantic-zoom-row">
              @for (header of row; track header) {
                <div
                  class="dp-btn dp-semantic-zoom-btn"
                  [class.dp-semantic-zoom-btn-available]="isHeaderAvailable(header)"
                  [class.dp-semantic-zoom-btn-disabled]="!isHeaderAvailable(header)"
                  (tap)="onHeaderTap(header)"
                >
                  <span
                    class="dp-semantic-zoom-btn-text"
                    [class.dp-semantic-zoom-btn-text-available]="isHeaderAvailable(header)"
                  >{{ header }}</span>
                </div>
              }
            </div>
          }
        </div>
      </div>
    }
  `,
})
export class DpSemanticZoomComponent {
  readonly visibleSignal = signal<boolean>(false);
  private readonly headersSignal = signal<readonly string[]>(DP_ALPHABETICAL_HEADERS);
  private readonly availableSetSignal = signal<ReadonlySet<string>>(new Set());

  @Input()
  set visible(value: boolean) {
    this.visibleSignal.set(Boolean(value));
  }
  get visible(): boolean {
    return this.visibleSignal();
  }

  @Input()
  set headers(value: readonly string[] | null | undefined) {
    this.headersSignal.set(value && value.length > 0 ? value : DP_ALPHABETICAL_HEADERS);
  }

  @Input()
  set availableHeaders(value: readonly string[] | ReadonlySet<string> | null | undefined) {
    if (!value) {
      this.availableSetSignal.set(new Set());
      return;
    }
    const normalized = new Set<string>();
    for (const h of value) {
      normalized.add(h.toLowerCase());
    }
    this.availableSetSignal.set(normalized);
  }

  @Output() readonly headerSelected = new EventEmitter<string>();
  @Output() readonly dismissed = new EventEmitter<void>();

  readonly headerRows = computed<string[][]>(() => {
    const all = this.headersSignal();
    const rows: string[][] = [];
    for (let i = 0; i < all.length; i += 4) {
      rows.push(all.slice(i, i + 4));
    }
    return rows;
  });

  isHeaderAvailable(header: string): boolean {
    const set = this.availableSetSignal();
    return set.has(header.toLowerCase());
  }

  onHeaderTap(header: string): void {
    if (!this.isHeaderAvailable(header)) {
      return;
    }
    this.visibleSignal.set(false);
    this.headerSelected.emit(header);
  }

  dismiss(): void {
    this.visibleSignal.set(false);
    this.dismissed.emit();
  }

  stopPropagation(event: any): void {
    event?.stopPropagation?.();
  }
}
