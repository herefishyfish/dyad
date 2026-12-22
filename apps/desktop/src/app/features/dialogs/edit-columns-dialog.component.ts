import { ChangeDetectionStrategy, Component, Input, NO_ERRORS_SCHEMA, inject, signal } from '@angular/core';
import { SettingsService, TrackColumnKey } from '@dyad/core';
import {
  DpAccentButtonComponent,
  DpIconButtonComponent,
  DpToggleSwitchComponent,
  DpTransparentButtonComponent,
} from '@dyad/ui';

export interface TrackColumnConfigItem {
  key: TrackColumnKey;
  label: string;
  visible: boolean;
}

const ALL_TRACK_COLUMNS: ReadonlyArray<{ key: TrackColumnKey; label: string }> = [
  { key: 'rating', label: 'Rating' },
  { key: 'love', label: 'Love' },
  { key: 'artists', label: 'Artists' },
  { key: 'album', label: 'Album' },
  { key: 'genres', label: 'Genres' },
  { key: 'duration', label: 'Duration' },
  { key: 'number', label: 'Track number' },
  { key: 'year', label: 'Year' },
  { key: 'playCount', label: 'Plays' },
  { key: 'skipCount', label: 'Skips' },
  { key: 'dateLastPlayed', label: 'Date last played' },
  { key: 'dateAdded', label: 'Date added' },
];

/**
 * Dialog to toggle visibility and reorder the Tracks page table columns.
 */
@Component({
  selector: 'dp-edit-columns-dialog',
  standalone: true,
  imports: [DpToggleSwitchComponent, DpIconButtonComponent, DpAccentButtonComponent, DpTransparentButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="display: flex; flex-direction: column; gap: 14;">
      <scroll style="height: 300;">
        <div style="display: flex; flex-direction: column; gap: 4;">
          @for (col of columns(); track col.key; let i = $index) {
            <div
              style="display: flex; flex-direction: row; align-items: center; justify-content: space-between; padding: 6 10; border-radius: 4; background-color: var(--theme-main-background);"
            >
              <dp-toggle-switch
                [label]="col.label"
                [checked]="col.visible"
                [thick]="settings.settings().useThickSliders"
                (checkedChange)="toggleColumn(i, $event)"
              />
              <div style="display: flex; flex-direction: row; gap: 4; flex-shrink: 0;">
                <dp-icon-button
                  icon="las la-angle-up"
                  [size]="14"
                  [buttonSize]="26"
                  [disabled]="i === 0"
                  (pressed)="moveColumn(i, -1)"
                />
                <dp-icon-button
                  icon="las la-angle-down"
                  [size]="14"
                  [buttonSize]="26"
                  [disabled]="i === columns().length - 1"
                  (pressed)="moveColumn(i, 1)"
                />
              </div>
            </div>
          }
        </div>
      </scroll>

      <div style="display: flex; flex-direction: row; justify-content: flex-end; gap: 10;">
        <dp-transparent-button (pressed)="onClose?.(false)">Cancel</dp-transparent-button>
        <dp-accent-button (pressed)="save()">Save</dp-accent-button>
      </div>
    </div>
  `,
})
export class EditColumnsDialogComponent {
  readonly settings = inject(SettingsService);
  readonly columns = signal<TrackColumnConfigItem[]>(this.loadColumns());

  @Input() onClose?: (saved: boolean) => void;

  private loadColumns(): TrackColumnConfigItem[] {
    const visibleRaw = (this.settings.get('tracksPageVisibleColumns') || '')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    const visibleSet = new Set<string>(visibleRaw);

    const orderRaw = (this.settings.get('tracksPageColumnsOrder') || '')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);

    const ordered: TrackColumnConfigItem[] = [];
    const seen = new Set<string>();

    for (const key of orderRaw) {
      const def = ALL_TRACK_COLUMNS.find((c) => c.key === key);
      if (def && !seen.has(def.key)) {
        seen.add(def.key);
        ordered.push({ key: def.key, label: def.label, visible: visibleSet.has(def.key) });
      }
    }

    for (const def of ALL_TRACK_COLUMNS) {
      if (!seen.has(def.key)) {
        seen.add(def.key);
        ordered.push({ key: def.key, label: def.label, visible: visibleSet.has(def.key) });
      }
    }

    return ordered;
  }

  toggleColumn(index: number, visible: boolean): void {
    this.columns.update((list) =>
      list.map((item, idx) => (idx === index ? { ...item, visible } : item)),
    );
  }

  moveColumn(index: number, delta: number): void {
    const target = index + delta;
    const list = [...this.columns()];
    if (target < 0 || target >= list.length) {
      return;
    }
    const [item] = list.splice(index, 1);
    list.splice(target, 0, item);
    this.columns.set(list);
  }

  save(): void {
    const list = this.columns();
    const visibleKeys = list.filter((c) => c.visible).map((c) => c.key);
    const orderKeys = list.map((c) => c.key);
    this.settings.set('tracksPageVisibleColumns', visibleKeys.join(';'));
    this.settings.set('tracksPageColumnsOrder', orderKeys.join(';'));
    this.onClose?.(true);
  }
}
