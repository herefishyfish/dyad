import {
  ChangeDetectionStrategy,
  Component,
  Inject,
  NO_ERRORS_SCHEMA,
  OnDestroy,
  Optional,
  ViewChild,
  computed,
  signal,
} from '@angular/core';
import { Subscription } from 'rxjs';
import {
  CollectionTab,
  DYAD_SYSTEM_INTEGRATION,
  ISystemIntegration,
  SearchService,
  SettingsService,
  TranslatorService,
} from '@dyad/core';
import {
  DpAccentButtonComponent,
  DpIconComponent,
  DpSearchBoxComponent,
} from '@dyad/ui';
import { CollectionActionsService } from './collection-actions.service';
import { CollectionDataService } from './collection-data.service';
import { CollectionTotals } from './collection-selection.helper';
import { COLLECTION_STYLES } from './collection.styles';
import { CollectionAlbumsComponent } from './components/collection-albums.component';
import { CollectionArtistsComponent } from './components/collection-artists.component';
import { CollectionFoldersComponent } from './components/collection-folders.component';
import { CollectionGenresComponent } from './components/collection-genres.component';
import { CollectionPlaylistsComponent } from './components/collection-playlists.component';
import { CollectionTracksComponent } from './components/collection-tracks.component';
import { DpTotalsBarComponent } from './components/dp-totals-bar.component';

export interface CollectionTabDefinition {
  readonly index: number;
  readonly id: CollectionTab;
  readonly labelKey: string;
  readonly icon: string;
  readonly settingKey:
    | 'showArtistsPage'
    | 'showGenresPage'
    | 'showAlbumsPage'
    | 'showTracksPage'
    | 'showPlaylistsPage'
    | 'showFoldersPage';
}

const COLLECTION_TABS: readonly CollectionTabDefinition[] = [
  { index: 0, id: 'artists', labelKey: 'artists', icon: 'las la-microphone', settingKey: 'showArtistsPage' },
  { index: 1, id: 'genres', labelKey: 'genres', icon: 'las la-guitar', settingKey: 'showGenresPage' },
  { index: 2, id: 'albums', labelKey: 'albums', icon: 'las la-compact-disc', settingKey: 'showAlbumsPage' },
  { index: 3, id: 'tracks', labelKey: 'tracks', icon: 'las la-music', settingKey: 'showTracksPage' },
  { index: 4, id: 'playlists', labelKey: 'playlists', icon: 'las la-list', settingKey: 'showPlaylistsPage' },
  { index: 5, id: 'folders', labelKey: 'folders', icon: 'las la-folder', settingKey: 'showFoldersPage' },
];

/**
 * Main Dyad Collection workspace:
 * - Sub-menu tab bar showing all enabled tabs from SettingsService
 * - Live SearchBox bound to SearchService (+ Ctrl+F shortcut focus)
 * - Empty-library CTA ("Add music folders") when no folders/tracks are indexed
 * - Hosts the active tab component + `<dp-totals-bar>`
 * - Optional projected header controls (`[dpCollectionHeaderControls]`) & bottom playback pane (`[dpCollectionPlaybackPane]`)
 */
@Component({
  selector: 'dp-collection',
  standalone: true,
  imports: [
    DpIconComponent,
    DpSearchBoxComponent,
    DpAccentButtonComponent,
    DpTotalsBarComponent,
    CollectionArtistsComponent,
    CollectionGenresComponent,
    CollectionAlbumsComponent,
    CollectionTracksComponent,
    CollectionPlaylistsComponent,
    CollectionFoldersComponent,
  ],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [COLLECTION_STYLES],
  template: `
    <div class="dp-collection-host">
      <!-- Top Sub-Menu Tab Bar & Search -->
      <div class="dp-collection-topbar">
        <div class="dp-collection-tabs">
          @for (tab of enabledTabs(); track tab.id) {
            <div
              class="dp-btn dp-collection-tab"
              [class.dp-collection-tab-active]="activeTabIndex() === tab.index"
              (tap)="selectTab(tab.index)"
            >
              <dp-icon
                [name]="tab.icon"
                [size]="15"
                [color]="activeTabIndex() === tab.index ? 'var(--theme-accent-color)' : ''"
              />
              <span
                class="dp-collection-tab-label"
                [class.dp-collection-tab-label-active]="activeTabIndex() === tab.index"
              >{{ tabLabel(tab) }}</span>
            </div>
          }
        </div>

        <div class="dp-collection-topbar-right">
          <dp-search-box
            #searchBox
            [value]="searchService.searchText()"
            [placeholder]="searchPlaceholder()"
            (valueChange)="onSearchChange($event)"
            (cleared)="onSearchCleared()"
          />
          <ng-content select="[dpCollectionHeaderControls]" />
        </div>
      </div>

      <!-- Main Collection Workspace -->
      <div class="dp-collection-body">
        @if (!data.hasMusic()) {
          <div class="dp-collection-empty">
            <dp-icon name="las la-music" [size]="48" [color]="'var(--theme-accent-color)'" />
            <span class="dp-collection-empty-title">{{ emptyLibraryTitle() }}</span>
            <span class="dp-collection-empty-subtitle">{{ emptyLibrarySubtitle() }}</span>
            <dp-accent-button (pressed)="onAddFolders()">
              {{ addFoldersCtaLabel() }}
            </dp-accent-button>
          </div>
        } @else {
          @switch (activeTabIndex()) {
            @case (0) {
              <dp-collection-artists (totalsChange)="onTotalsChange($event)" />
            }
            @case (1) {
              <dp-collection-genres (totalsChange)="onTotalsChange($event)" />
            }
            @case (2) {
              <dp-collection-albums (totalsChange)="onTotalsChange($event)" />
            }
            @case (3) {
              <dp-collection-tracks (totalsChange)="onTotalsChange($event)" />
            }
            @case (4) {
              <dp-collection-playlists (totalsChange)="onTotalsChange($event)" />
            }
            @case (5) {
              <dp-collection-folders (totalsChange)="onTotalsChange($event)" />
            }
          }
        }
      </div>

      <!-- Totals Bar + Optional Hosted Playback Pane -->
      <div class="dp-collection-footer">
        @if (data.hasMusic()) {
          <dp-totals-bar
            [trackCount]="totals().trackCount"
            [totalFileSizeInBytes]="totals().totalFileSizeBytes"
            [totalDurationInMilliseconds]="totals().totalDurationMs"
          />
        }
        <ng-content select="[dpCollectionPlaybackPane]" />
      </div>
    </div>
  `,
})
export class CollectionComponent implements OnDestroy {
  @ViewChild('searchBox') searchBoxRef?: DpSearchBoxComponent;

  private readonly subs = new Subscription();

  readonly totals = signal<CollectionTotals>({
    trackCount: 0,
    totalDurationMs: 0,
    totalFileSizeBytes: 0,
  });

  readonly enabledTabs = computed<CollectionTabDefinition[]>(() => {
    const s = this.settings.settings();
    return COLLECTION_TABS.filter((tab) => s[tab.settingKey]);
  });

  readonly activeTabIndex = computed<number>(() => {
    const enabled = this.enabledTabs();
    if (enabled.length === 0) return -1;
    const saved = this.settings.settings().selectedCollectionPage;
    const match = enabled.find((t) => t.index === saved);
    return match ? match.index : enabled[0].index;
  });

  readonly searchPlaceholder = computed(() => `${this.translator.get('shortcut-search')}...`);
  readonly emptyLibraryTitle = computed(() => this.translator.get('no-folders-in-collection'));
  readonly emptyLibrarySubtitle = computed(() => this.translator.get('add-folders-with-your-music'));
  readonly addFoldersCtaLabel = computed(() => this.translator.get('add-folder'));

  constructor(
    readonly data: CollectionDataService,
    readonly searchService: SearchService,
    private readonly settings: SettingsService,
    private readonly translator: TranslatorService,
    private readonly actions: CollectionActionsService,
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) system?: ISystemIntegration,
  ) {
    if (system) {
      this.subs.add(
        system.keyboardShortcut$.subscribe((shortcut) => {
          const configuredSearch = this.settings.get('searchShortcut') || 'Ctrl+KeyF';
          if (shortcut === configuredSearch) {
            this.searchBoxRef?.focus();
          } else if (shortcut === 'Escape' && this.searchService.hasSearchText) {
            this.searchService.clear();
            this.searchBoxRef?.blur();
          }
        }),
      );
    }
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  tabLabel(tab: CollectionTabDefinition): string {
    return this.translator.get(tab.labelKey);
  }

  selectTab(index: number): void {
    this.settings.set('selectedCollectionPage', index);
  }

  onSearchChange(value: string): void {
    this.searchService.setSearchText(value);
  }

  onSearchCleared(): void {
    this.searchService.clear();
  }

  onTotalsChange(next: CollectionTotals): void {
    this.totals.set(next);
  }

  onAddFolders(): void {
    void this.actions.requestAddFoldersAsync();
  }
}
