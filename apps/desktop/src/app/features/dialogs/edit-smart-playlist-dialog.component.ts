import {
  ChangeDetectionStrategy,
  Component,
  Inject,
  Input,
  NO_ERRORS_SCHEMA,
  OnInit,
  Optional,
  inject,
  signal,
} from '@angular/core';
import {
  DYAD_FILE_SYSTEM,
  IFileSystem,
  Playlist,
  PlaylistFolder,
  PlaylistService,
  SmartPlaylistDefinition,
  SmartPlaylistField,
  SmartPlaylistOperator,
  SmartPlaylistParser,
  SmartPlaylistRule,
} from '@dyad/core';
import {
  DpAccentButtonComponent,
  DpIconButtonComponent,
  DpIconTextButtonComponent,
  DpTransparentButtonComponent,
} from '@dyad/ui';

const SMART_FIELDS: readonly SmartPlaylistField[] = [
  'artist',
  'albumartist',
  'genre',
  'title',
  'albumtitle',
  'year',
  'rating',
  'love',
  'playcount',
  'skipcount',
  'bpm',
  'bitrate',
  'tracknumber',
  'discnumber',
];

const SMART_OPERATORS: readonly { id: SmartPlaylistOperator; label: string }[] = [
  { id: 'is', label: 'is' },
  { id: 'isnot', label: 'is not' },
  { id: 'contains', label: 'contains' },
  { id: 'doesnotcontain', label: 'does not contain' },
  { id: 'greaterthan', label: '>' },
  { id: 'lessthan', label: '<' },
];

/**
 * Visual `.dspl` XML smart playlist builder dialog:
 * name, folder selector, match all/any, add/remove rules (field/operator/value), limit songs count.
 */
@Component({
  selector: 'dp-edit-smart-playlist-dialog',
  standalone: true,
  imports: [DpAccentButtonComponent, DpTransparentButtonComponent, DpIconButtonComponent, DpIconTextButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="display: flex; flex-direction: column; gap: 12;">
      <div style="display: flex; flex-direction: row; gap: 10;">
        <div style="display: flex; flex-direction: column; gap: 4; flex-grow: 1;">
          <span style="font-size: 11; color: var(--theme-secondary-text);">Smart playlist name</span>
          <input
            type="text"
            [value]="name()"
            placeholder="Top Rated Tracks"
            (input)="onNameInput($event)"
            style="height: 32; padding: 0 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text);"
          />
        </div>
        <div style="display: flex; flex-direction: column; gap: 4; width: 110; flex-shrink: 0;">
          <span style="font-size: 11; color: var(--theme-secondary-text);">Limit songs</span>
          <input
            type="text"
            [value]="limitValue()"
            placeholder="No limit"
            (input)="onLimitInput($event)"
            style="height: 32; padding: 0 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text);"
          />
        </div>
      </div>

      <!-- Folder & match mode -->
      <div style="display: flex; flex-direction: row; align-items: center; justify-content: space-between; gap: 10;">
        <div style="display: flex; flex-direction: row; align-items: center; gap: 6; flex-wrap: wrap;">
          <span style="font-size: 12; color: var(--theme-secondary-text);">Folder:</span>
          @for (folder of folders(); track folder.path) {
            <div
              class="dp-btn"
              style="padding: 3 8; border-radius: 4; border-width: 1; background-color: transparent;"
              [style.borderColor]="selectedFolderPath() === folder.path ? 'var(--theme-accent-color)' : 'var(--theme-button-border)'"
              (tap)="selectedFolderPath.set(folder.path)"
            >
              <span style="font-size: 11; color: var(--theme-primary-text);">{{ folder.name }}</span>
            </div>
          }
        </div>

        <div style="display: flex; flex-direction: row; align-items: center; gap: 6; flex-shrink: 0;">
          <span style="font-size: 12; color: var(--theme-secondary-text);">Match:</span>
          <div
            class="dp-btn"
            style="padding: 3 10; border-radius: 4; border-width: 1;"
            [style.borderColor]="matchMode() === 'all' ? 'var(--theme-accent-color)' : 'var(--theme-button-border)'"
            [style.backgroundColor]="matchMode() === 'all' ? 'var(--theme-accent-color)' : 'transparent'"
            (tap)="matchMode.set('all')"
          >
            <span style="font-size: 11; color: var(--theme-primary-text);">All</span>
          </div>
          <div
            class="dp-btn"
            style="padding: 3 10; border-radius: 4; border-width: 1;"
            [style.borderColor]="matchMode() === 'any' ? 'var(--theme-accent-color)' : 'var(--theme-button-border)'"
            [style.backgroundColor]="matchMode() === 'any' ? 'var(--theme-accent-color)' : 'transparent'"
            (tap)="matchMode.set('any')"
          >
            <span style="font-size: 11; color: var(--theme-primary-text);">Any</span>
          </div>
        </div>
      </div>

      <!-- Rules list -->
      <scroll style="height: 220;">
        <div style="display: flex; flex-direction: column; gap: 8;">
          @for (rule of rules(); track $index; let i = $index) {
            <div style="display: flex; flex-direction: row; align-items: center; gap: 6; padding: 6 8; border-radius: 4; background-color: var(--theme-main-background);">
              <div
                class="dp-btn"
                style="padding: 4 8; border-radius: 4; border-width: 1; border-color: var(--theme-button-border); width: 105;"
                (tap)="cycleField(i)"
              >
                <span style="font-size: 11; color: var(--theme-primary-text);">{{ rule.field }}</span>
              </div>

              <div
                class="dp-btn"
                style="padding: 4 8; border-radius: 4; border-width: 1; border-color: var(--theme-button-border); width: 110;"
                (tap)="cycleOperator(i)"
              >
                <span style="font-size: 11; color: var(--theme-primary-text);">{{ operatorLabel(rule.operator) }}</span>
              </div>

              <input
                type="text"
                [value]="rule.value"
                placeholder="Value"
                (input)="updateRuleValue(i, $event)"
                style="flex-grow: 1; height: 28; padding: 0 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text); font-size: 12;"
              />

              <dp-icon-button
                icon="las la-times"
                [size]="14"
                [buttonSize]="26"
                [disabled]="rules().length <= 1"
                (pressed)="removeRule(i)"
              />
            </div>
          }
        </div>
      </scroll>

      <div>
        <dp-icon-text-button icon="las la-plus" (pressed)="addRule()">Add rule</dp-icon-text-button>
      </div>

      <div style="display: flex; flex-direction: row; justify-content: flex-end; gap: 10;">
        <dp-transparent-button (pressed)="onClose?.(undefined)">Cancel</dp-transparent-button>
        <dp-accent-button [disabled]="!name().trim() || saving()" (pressed)="saveAsync()">
          {{ saving() ? 'Saving...' : 'Save' }}
        </dp-accent-button>
      </div>
    </div>
  `,
})
export class EditSmartPlaylistDialogComponent implements OnInit {
  private readonly playlistService = inject(PlaylistService, { optional: true });

  readonly playlistSignal = signal<Playlist | undefined>(undefined);
  readonly folders = signal<PlaylistFolder[]>([]);
  readonly selectedFolderPath = signal<string>('');
  readonly name = signal<string>('');
  readonly matchMode = signal<'all' | 'any'>('all');
  readonly limitValue = signal<string>('');
  readonly rules = signal<SmartPlaylistRule[]>([{ field: 'artist', operator: 'contains', value: '' }]);
  readonly saving = signal<boolean>(false);

  constructor(@Optional() @Inject(DYAD_FILE_SYSTEM) private readonly fs?: IFileSystem) {}

  @Input() set playlist(v: Playlist | undefined) {
    this.playlistSignal.set(v);
    if (v && v.isSmartPlaylist && this.fs?.exists(v.path)) {
      const parsed = SmartPlaylistParser.parseXml(this.fs.readText(v.path));
      this.name.set(parsed.name || v.name);
      this.matchMode.set(parsed.match);
      this.limitValue.set(parsed.limitValue ? String(parsed.limitValue) : '');
      this.rules.set(parsed.rules.length > 0 ? [...parsed.rules] : [{ field: 'artist', operator: 'contains', value: '' }]);
    } else if (v) {
      this.name.set(v.name);
    }
  }
  @Input() set initialFolderPath(v: string) {
    if (v) this.selectedFolderPath.set(v);
  }
  @Input() onClose?: (saved: Playlist | undefined) => void;

  async ngOnInit(): Promise<void> {
    if (!this.playlistService) return;
    const list = await this.playlistService.getPlaylistFoldersAsync();
    this.folders.set(list);
    if (!this.selectedFolderPath() && list.length > 0) {
      const existing = this.playlistSignal();
      const matched = existing ? list.find((f) => f.name === existing.folderName) : list[0];
      this.selectedFolderPath.set((matched ?? list[0]).path);
    }
  }

  onNameInput(event: any): void {
    this.name.set(String(event?.target?.value ?? event?.object?.value ?? ''));
  }

  onLimitInput(event: any): void {
    this.limitValue.set(String(event?.target?.value ?? event?.object?.value ?? ''));
  }

  operatorLabel(op: string): string {
    return SMART_OPERATORS.find((o) => o.id === op)?.label ?? op;
  }

  cycleField(index: number): void {
    this.rules.update((list) =>
      list.map((r, i) => {
        if (i !== index) return r;
        const idx = SMART_FIELDS.indexOf(r.field as SmartPlaylistField);
        const nextField = SMART_FIELDS[(idx + 1) % SMART_FIELDS.length];
        return { ...r, field: nextField };
      }),
    );
  }

  cycleOperator(index: number): void {
    this.rules.update((list) =>
      list.map((r, i) => {
        if (i !== index) return r;
        const idx = SMART_OPERATORS.findIndex((o) => o.id === r.operator);
        const nextOp = SMART_OPERATORS[(idx + 1) % SMART_OPERATORS.length].id;
        return { ...r, operator: nextOp };
      }),
    );
  }

  updateRuleValue(index: number, event: any): void {
    const val = String(event?.target?.value ?? event?.object?.value ?? '');
    this.rules.update((list) => list.map((r, i) => (i === index ? { ...r, value: val } : r)));
  }

  addRule(): void {
    this.rules.update((list) => [...list, { field: 'genre', operator: 'contains', value: '' }]);
  }

  removeRule(index: number): void {
    if (this.rules().length <= 1) return;
    this.rules.update((list) => list.filter((_, i) => i !== index));
  }

  async saveAsync(): Promise<void> {
    const trimmedName = this.name().trim();
    if (!trimmedName || !this.playlistService) {
      this.onClose?.(undefined);
      return;
    }

    this.saving.set(true);
    try {
      const parsedLimit = parseInt(this.limitValue().trim(), 10);
      const definition: SmartPlaylistDefinition = {
        name: trimmedName,
        match: this.matchMode(),
        limitType: Number.isFinite(parsedLimit) && parsedLimit > 0 ? 'songs' : undefined,
        limitValue: Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : undefined,
        rules: this.rules().filter((r) => r.value.trim().length > 0 || r.operator === 'is' || r.operator === 'isnot'),
      };

      const folderPath = this.selectedFolderPath() || this.playlistService.getPlaylistsParentFolderPath();
      const saved = await this.playlistService.createOrUpdateSmartPlaylistAsync(folderPath, definition);
      const existing = this.playlistSignal();
      if (existing && existing.path !== saved.path) {
        await this.playlistService.deletePlaylistAsync(existing);
      }
      this.onClose?.(saved);
    } finally {
      this.saving.set(false);
    }
  }
}
