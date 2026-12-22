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
  CollectionIndexer,
  DYAD_FILE_SYSTEM,
  DYAD_METADATA_SERVICE,
  DYAD_SYSTEM_INTEGRATION,
  IFileSystem,
  IMetadataService,
  ISystemIntegration,
  TrackMetadata,
  TrackMetadataPatch,
  TrackModel,
  TrackRepository,
} from '@dyad/core';
import {
  DpAccentButtonComponent,
  DpIconComponent,
  DpTransparentButtonComponent,
} from '@dyad/ui';

/**
 * Single-track or multi-track metadata editor dialog.
 * Reads tags via `IMetadataService`, supports embedded cover art pick/clear,
 * writes patched tags back to audio files, and triggers collection re-indexing.
 */
@Component({
  selector: 'dp-edit-tracks-dialog',
  standalone: true,
  imports: [DpIconComponent, DpAccentButtonComponent, DpTransparentButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="display: flex; flex-direction: column; gap: 12;">
      <span style="font-size: 12; color: var(--theme-secondary-text);">
        {{ tracksSignal().length === 1 ? tracksSignal()[0].path : tracksSignal().length + ' tracks selected (leave blank to keep existing values)' }}
      </span>

      @if (loading()) {
        <span style="font-size: 13; color: var(--theme-secondary-text);">Reading metadata...</span>
      } @else {
        <scroll style="height: 330;">
          <div style="display: flex; flex-direction: column; gap: 10; padding-right: 6;">
            <!-- Artwork actions -->
            <div style="display: flex; flex-direction: row; align-items: center; justify-content: space-between; padding: 8 10; border-radius: 4; background-color: var(--theme-main-background);">
              <div style="display: flex; flex-direction: row; align-items: center; gap: 8;">
                <dp-icon name="las la-image" [size]="18" />
                <span style="font-size: 12; color: var(--theme-primary-text);">{{ coverStatusText() }}</span>
              </div>
              <div style="display: flex; flex-direction: row; gap: 8;">
                <dp-transparent-button (pressed)="pickCoverImageAsync()">Choose image</dp-transparent-button>
                <dp-transparent-button (pressed)="clearCoverImage()">Remove</dp-transparent-button>
              </div>
            </div>

            <div style="display: flex; flex-direction: column; gap: 4;">
              <span style="font-size: 11; color: var(--theme-secondary-text);">Title</span>
              <input type="text" [value]="title()" (input)="setField('title', $event)" style="height: 32; padding: 0 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text);" />
            </div>

            <div style="display: flex; flex-direction: column; gap: 4;">
              <span style="font-size: 11; color: var(--theme-secondary-text);">Artists (semicolon-separated)</span>
              <input type="text" [value]="artists()" (input)="setField('artists', $event)" style="height: 32; padding: 0 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text);" />
            </div>

            <div style="display: flex; flex-direction: column; gap: 4;">
              <span style="font-size: 11; color: var(--theme-secondary-text);">Album</span>
              <input type="text" [value]="album()" (input)="setField('album', $event)" style="height: 32; padding: 0 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text);" />
            </div>

            <div style="display: flex; flex-direction: column; gap: 4;">
              <span style="font-size: 11; color: var(--theme-secondary-text);">Album artists (semicolon-separated)</span>
              <input type="text" [value]="albumArtists()" (input)="setField('albumArtists', $event)" style="height: 32; padding: 0 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text);" />
            </div>

            <div style="display: flex; flex-direction: column; gap: 4;">
              <span style="font-size: 11; color: var(--theme-secondary-text);">Genres (semicolon-separated)</span>
              <input type="text" [value]="genres()" (input)="setField('genres', $event)" style="height: 32; padding: 0 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text);" />
            </div>

            <div style="display: flex; flex-direction: row; gap: 8;">
              <div style="display: flex; flex-direction: column; gap: 4; flex-grow: 1;">
                <span style="font-size: 11; color: var(--theme-secondary-text);">Year</span>
                <input type="text" [value]="year()" (input)="setField('year', $event)" style="height: 32; padding: 0 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text);" />
              </div>
              <div style="display: flex; flex-direction: column; gap: 4; flex-grow: 1;">
                <span style="font-size: 11; color: var(--theme-secondary-text);">Track #</span>
                <input type="text" [value]="trackNumber()" (input)="setField('trackNumber', $event)" style="height: 32; padding: 0 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text);" />
              </div>
              <div style="display: flex; flex-direction: column; gap: 4; flex-grow: 1;">
                <span style="font-size: 11; color: var(--theme-secondary-text);">Track count</span>
                <input type="text" [value]="trackCount()" (input)="setField('trackCount', $event)" style="height: 32; padding: 0 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text);" />
              </div>
            </div>

            <div style="display: flex; flex-direction: row; gap: 8;">
              <div style="display: flex; flex-direction: column; gap: 4; flex-grow: 1;">
                <span style="font-size: 11; color: var(--theme-secondary-text);">Disc #</span>
                <input type="text" [value]="discNumber()" (input)="setField('discNumber', $event)" style="height: 32; padding: 0 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text);" />
              </div>
              <div style="display: flex; flex-direction: column; gap: 4; flex-grow: 1;">
                <span style="font-size: 11; color: var(--theme-secondary-text);">Disc count</span>
                <input type="text" [value]="discCount()" (input)="setField('discCount', $event)" style="height: 32; padding: 0 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text);" />
              </div>
              <div style="display: flex; flex-direction: column; gap: 4; flex-grow: 1;">
                <span style="font-size: 11; color: var(--theme-secondary-text);">BPM</span>
                <input type="text" [value]="bpm()" (input)="setField('bpm', $event)" style="height: 32; padding: 0 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text);" />
              </div>
            </div>

            <div style="display: flex; flex-direction: row; gap: 8;">
              <div style="display: flex; flex-direction: column; gap: 4; flex-grow: 1;">
                <span style="font-size: 11; color: var(--theme-secondary-text);">Composers</span>
                <input type="text" [value]="composers()" (input)="setField('composers', $event)" style="height: 32; padding: 0 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text);" />
              </div>
              <div style="display: flex; flex-direction: column; gap: 4; flex-grow: 1;">
                <span style="font-size: 11; color: var(--theme-secondary-text);">Conductor</span>
                <input type="text" [value]="conductor()" (input)="setField('conductor', $event)" style="height: 32; padding: 0 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text);" />
              </div>
            </div>

            <div style="display: flex; flex-direction: column; gap: 4;">
              <span style="font-size: 11; color: var(--theme-secondary-text);">Grouping</span>
              <input type="text" [value]="grouping()" (input)="setField('grouping', $event)" style="height: 32; padding: 0 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text);" />
            </div>

            <div style="display: flex; flex-direction: column; gap: 4;">
              <span style="font-size: 11; color: var(--theme-secondary-text);">Comment</span>
              <input type="text" [value]="comment()" (input)="setField('comment', $event)" style="height: 32; padding: 0 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text);" />
            </div>

            <div style="display: flex; flex-direction: column; gap: 4;">
              <span style="font-size: 11; color: var(--theme-secondary-text);">Lyrics</span>
              <textarea [value]="lyrics()" (input)="setField('lyrics', $event)" style="height: 80; padding: 6 8; border-radius: 4; background-color: var(--theme-search-box); color: var(--theme-primary-text);"></textarea>
            </div>
          </div>
        </scroll>
      }

      @if (errorMessage()) {
        <span style="font-size: 12; color: #f05252;">{{ errorMessage() }}</span>
      }

      <div style="display: flex; flex-direction: row; justify-content: flex-end; gap: 10;">
        <dp-transparent-button [disabled]="saving()" (pressed)="onClose?.(false)">Cancel</dp-transparent-button>
        <dp-accent-button [disabled]="saving() || loading()" (pressed)="saveAsync()">
          {{ saving() ? 'Saving...' : 'Save' }}
        </dp-accent-button>
      </div>
    </div>
  `,
})
export class EditTracksDialogComponent implements OnInit {
  private readonly trackRepository = inject(TrackRepository, { optional: true });
  private readonly indexer = inject(CollectionIndexer, { optional: true });

  readonly tracksSignal = signal<readonly TrackModel[]>([]);
  readonly loading = signal<boolean>(false);
  readonly saving = signal<boolean>(false);
  readonly errorMessage = signal<string>('');

  readonly title = signal<string>('');
  readonly artists = signal<string>('');
  readonly album = signal<string>('');
  readonly albumArtists = signal<string>('');
  readonly genres = signal<string>('');
  readonly year = signal<string>('');
  readonly trackNumber = signal<string>('');
  readonly trackCount = signal<string>('');
  readonly discNumber = signal<string>('');
  readonly discCount = signal<string>('');
  readonly bpm = signal<string>('');
  readonly composers = signal<string>('');
  readonly conductor = signal<string>('');
  readonly grouping = signal<string>('');
  readonly comment = signal<string>('');
  readonly lyrics = signal<string>('');

  readonly coverStatusText = signal<string>('Keep existing cover art');
  private pendingPicture: Uint8Array | null | undefined = undefined;
  private readonly dirtyFields = new Set<string>();

  constructor(
    @Optional() @Inject(DYAD_METADATA_SERVICE) private readonly metadataService?: IMetadataService,
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
    @Optional() @Inject(DYAD_FILE_SYSTEM) private readonly fs?: IFileSystem,
  ) {}

  @Input() set tracks(v: readonly TrackModel[]) {
    this.tracksSignal.set(v ?? []);
  }
  @Input() onClose?: (saved: boolean) => void;

  async ngOnInit(): Promise<void> {
    const tracks = this.tracksSignal();
    if (tracks.length === 0 || !this.metadataService) {
      return;
    }

    this.loading.set(true);
    try {
      const allMeta: TrackMetadata[] = [];
      for (const track of tracks) {
        allMeta.push(await this.metadataService.readMetadataAsync(track.path, { skipPicture: false }));
      }

      const common = <T>(getter: (m: TrackMetadata) => T, eq: (a: T, b: T) => boolean = (a, b) => a === b): T | undefined => {
        const first = getter(allMeta[0]);
        return allMeta.every((m) => eq(getter(m), first)) ? first : undefined;
      };

      this.title.set(common((m) => m.title) ?? '');
      this.artists.set(common((m) => m.artists.join('; ')) ?? '');
      this.album.set(common((m) => m.album) ?? '');
      this.albumArtists.set(common((m) => m.albumArtists.join('; ')) ?? '');
      this.genres.set(common((m) => m.genres.join('; ')) ?? '');
      const y = common((m) => m.year);
      this.year.set(y ? String(y) : '');
      const tn = common((m) => m.trackNumber);
      this.trackNumber.set(tn ? String(tn) : '');
      const tc = common((m) => m.trackCount);
      this.trackCount.set(tc ? String(tc) : '');
      const dn = common((m) => m.discNumber);
      this.discNumber.set(dn ? String(dn) : '');
      const dc = common((m) => m.discCount);
      this.discCount.set(dc ? String(dc) : '');
      const b = common((m) => m.beatsPerMinute);
      this.bpm.set(b ? String(b) : '');
      this.composers.set(common((m) => m.composers.join('; ')) ?? '');
      this.conductor.set(common((m) => m.conductor) ?? '');
      this.grouping.set(common((m) => m.grouping) ?? '');
      this.comment.set(common((m) => m.comment) ?? '');
      this.lyrics.set(common((m) => m.lyrics) ?? '');

      const hasAnyPicture = allMeta.some((m) => m.picture && m.picture.byteLength > 0);
      this.coverStatusText.set(hasAnyPicture ? 'Embedded artwork present' : 'No embedded artwork');
    } catch (err) {
      this.errorMessage.set(`Failed to read metadata: ${String(err)}`);
    } finally {
      this.loading.set(false);
    }
  }

  setField(name: string, event: any): void {
    const val = String(event?.target?.value ?? event?.object?.value ?? '');
    this.dirtyFields.add(name);
    switch (name) {
      case 'title': this.title.set(val); break;
      case 'artists': this.artists.set(val); break;
      case 'album': this.album.set(val); break;
      case 'albumArtists': this.albumArtists.set(val); break;
      case 'genres': this.genres.set(val); break;
      case 'year': this.year.set(val); break;
      case 'trackNumber': this.trackNumber.set(val); break;
      case 'trackCount': this.trackCount.set(val); break;
      case 'discNumber': this.discNumber.set(val); break;
      case 'discCount': this.discCount.set(val); break;
      case 'bpm': this.bpm.set(val); break;
      case 'composers': this.composers.set(val); break;
      case 'conductor': this.conductor.set(val); break;
      case 'grouping': this.grouping.set(val); break;
      case 'comment': this.comment.set(val); break;
      case 'lyrics': this.lyrics.set(val); break;
    }
  }

  async pickCoverImageAsync(): Promise<void> {
    if (!this.system || !this.fs) return;
    const picked = await this.system.showSelectFileDialogAsync('Select cover image', ['.png', '.jpg', '.jpeg', '.webp']);
    if (!picked) return;
    const bytes = await this.fs.readBytesAsync(picked);
    this.pendingPicture = bytes;
    this.coverStatusText.set(`New cover: ${this.fs.getFileName(picked)}`);
  }

  clearCoverImage(): void {
    this.pendingPicture = null;
    this.coverStatusText.set('Cover art will be removed');
  }

  async saveAsync(): Promise<void> {
    if (!this.metadataService) {
      this.onClose?.(false);
      return;
    }
    this.saving.set(true);
    this.errorMessage.set('');

    try {
      const patch: TrackMetadataPatch = {};
      const splitSemi = (s: string) => s.split(';').map((x) => x.trim()).filter(Boolean);
      const parseNum = (s: string) => {
        const n = parseInt(s.trim(), 10);
        return Number.isFinite(n) ? n : 0;
      };

      if (this.dirtyFields.has('title')) patch.title = this.title();
      if (this.dirtyFields.has('artists')) patch.artists = splitSemi(this.artists());
      if (this.dirtyFields.has('album')) patch.album = this.album();
      if (this.dirtyFields.has('albumArtists')) patch.albumArtists = splitSemi(this.albumArtists());
      if (this.dirtyFields.has('genres')) patch.genres = splitSemi(this.genres());
      if (this.dirtyFields.has('year')) patch.year = parseNum(this.year());
      if (this.dirtyFields.has('trackNumber')) patch.trackNumber = parseNum(this.trackNumber());
      if (this.dirtyFields.has('trackCount')) patch.trackCount = parseNum(this.trackCount());
      if (this.dirtyFields.has('discNumber')) patch.discNumber = parseNum(this.discNumber());
      if (this.dirtyFields.has('discCount')) patch.discCount = parseNum(this.discCount());
      if (this.dirtyFields.has('bpm')) patch.beatsPerMinute = parseNum(this.bpm());
      if (this.dirtyFields.has('composers')) patch.composers = splitSemi(this.composers());
      if (this.dirtyFields.has('conductor')) patch.conductor = this.conductor();
      if (this.dirtyFields.has('grouping')) patch.grouping = this.grouping();
      if (this.dirtyFields.has('comment')) patch.comment = this.comment();
      if (this.dirtyFields.has('lyrics')) patch.lyrics = this.lyrics();
      if (this.pendingPicture !== undefined) patch.picture = this.pendingPicture;

      for (const track of this.tracksSignal()) {
        await this.metadataService.writeMetadataAsync(track.path, patch);
        const entity = this.trackRepository?.getTrackByPath(track.path);
        if (entity && this.trackRepository) {
          this.trackRepository.updateTrack({
            ...entity,
            needsIndexing: 1,
            needsAlbumArtworkIndexing: this.pendingPicture !== undefined ? 1 : entity.needsAlbumArtworkIndexing,
          });
        }
      }

      if (this.indexer) {
        void this.indexer.indexCollectionAsync(false);
      }
      this.onClose?.(true);
    } catch (err) {
      this.errorMessage.set(`Failed to write metadata: ${String(err)}`);
    } finally {
      this.saving.set(false);
    }
  }
}
