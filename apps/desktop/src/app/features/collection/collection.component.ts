import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Inject,
  NO_ERRORS_SCHEMA,
  OnDestroy,
  Optional,
  ViewChild,
  computed,
  effect,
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
  DYAD_MOTION_DURATION,
  DpAccentButtonComponent,
  DpIconComponent,
  DpSearchBoxComponent,
  animateDyadEntrance,
} from '@dyad/ui';
import { CollectionActionsService } from './collection-actions.service';
import { CollectionDataService } from './collection-data.service';
import { CollectionTotals } from './collection-selection.helper';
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
 * - Hosts visited tab panels persistently with compositor fade transitions + `<dp-totals-bar>`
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
  template: `
    <div class="dp-collection-host">
      <!-- Top Sub-Menu Tab Bar & Search -->
      <div class="dp-collection-topbar">
        <div class="dp-collection-tabs">
          @for (tab of enabledTabs(); track tab.id) {
            <div
              class="dp-btn dp-collection-tab"
              role="button"
              [attr.aria-label]="tabLabel(tab)"
              [attr.aria-pressed]="activeTabIndex() === tab.index"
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
      <div #collectionBody class="dp-collection-body">
        @if (!data.hasMusic()) {
          <div class="dp-collection-empty">
            <div class="dp-collection-empty-badge">
              <dp-icon name="las la-music" [size]="38" [color]="'var(--theme-accent-color)'" />
            </div>
            <span class="dp-collection-empty-title">{{ emptyLibraryTitle() }}</span>
            <span class="dp-collection-empty-subtitle">{{ emptyLibrarySubtitle() }}</span>
            <dp-accent-button (pressed)="onAddFolders()">
              {{ addFoldersCtaLabel() }}
            </dp-accent-button>
          </div>
        } @else {
          @if (hasVisitedTab(0)) {
            <div
              class="dp-collection-tab-panel"
              [class.dp-collection-tab-panel-active]="activeTabIndex() === 0"
              [class.dp-collection-tab-panel-hidden]="activeTabIndex() !== 0"
            >
              <dp-collection-artists
                [active]="activeTabIndex() === 0"
                (totalsChange)="onTotalsChange(0, $event)"
              />
            </div>
          }
          @if (hasVisitedTab(1)) {
            <div
              class="dp-collection-tab-panel"
              [class.dp-collection-tab-panel-active]="activeTabIndex() === 1"
              [class.dp-collection-tab-panel-hidden]="activeTabIndex() !== 1"
            >
              <dp-collection-genres
                [active]="activeTabIndex() === 1"
                (totalsChange)="onTotalsChange(1, $event)"
              />
            </div>
          }
          @if (hasVisitedTab(2)) {
            <div
              class="dp-collection-tab-panel"
              [class.dp-collection-tab-panel-active]="activeTabIndex() === 2"
              [class.dp-collection-tab-panel-hidden]="activeTabIndex() !== 2"
            >
              <dp-collection-albums
                [active]="activeTabIndex() === 2"
                (totalsChange)="onTotalsChange(2, $event)"
              />
            </div>
          }
          @if (hasVisitedTab(3)) {
            <div
              class="dp-collection-tab-panel"
              [class.dp-collection-tab-panel-active]="activeTabIndex() === 3"
              [class.dp-collection-tab-panel-hidden]="activeTabIndex() !== 3"
            >
              <dp-collection-tracks
                [active]="activeTabIndex() === 3"
                (totalsChange)="onTotalsChange(3, $event)"
              />
            </div>
          }
          @if (hasVisitedTab(4)) {
            <div
              class="dp-collection-tab-panel"
              [class.dp-collection-tab-panel-active]="activeTabIndex() === 4"
              [class.dp-collection-tab-panel-hidden]="activeTabIndex() !== 4"
            >
              <dp-collection-playlists
                [active]="activeTabIndex() === 4"
                (totalsChange)="onTotalsChange(4, $event)"
              />
            </div>
          }
          @if (hasVisitedTab(5)) {
            <div
              class="dp-collection-tab-panel"
              [class.dp-collection-tab-panel-active]="activeTabIndex() === 5"
              [class.dp-collection-tab-panel-hidden]="activeTabIndex() !== 5"
            >
              <dp-collection-folders
                [active]="activeTabIndex() === 5"
                (totalsChange)="onTotalsChange(5, $event)"
              />
            </div>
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
  @ViewChild('collectionBody') collectionBodyRef?: ElementRef<unknown>;

  private readonly subs = new Subscription();

  private readonly totalsByTab = signal<Record<number, CollectionTotals>>({});
  private readonly visitedTabs = signal<ReadonlySet<number>>(new Set());
  private lastAnimatedTab = -1;

  readonly totals = computed<CollectionTotals>(() => {
    const active = this.activeTabIndex();
    return (
      this.totalsByTab()[active] ?? {
        trackCount: 0,
        totalDurationMs: 0,
        totalFileSizeBytes: 0,
      }
    );
  });

  // Primitive bitmask so unrelated settings changes (like selectedCollectionPage) never reallocate enabledTabs
  private readonly enabledTabsMask = computed<number>(() => {
    const s = this.settings.settings();
    let mask = 0;
    for (let i = 0; i < COLLECTION_TABS.length; i++) {
      if (s[COLLECTION_TABS[i].settingKey]) {
        mask |= 1 << i;
      }
    }
    return mask;
  });

  readonly enabledTabs = computed<CollectionTabDefinition[]>(() => {
    const mask = this.enabledTabsMask();
    return COLLECTION_TABS.filter((_tab, i) => (mask & (1 << i)) !== 0);
  });

  private readonly selectedCollectionPage = computed<number>(
    () => this.settings.settings().selectedCollectionPage,
  );

  readonly activeTabIndex = computed<number>(() => {
    const enabled = this.enabledTabs();
    if (enabled.length === 0) return -1;
    const saved = this.selectedCollectionPage();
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
    effect(() => {
      const idx = this.activeTabIndex();
      if (idx >= 0 && !this.visitedTabs().has(idx)) {
        const next = new Set(this.visitedTabs());
        next.add(idx);
        this.visitedTabs.set(next);
      }
      if (idx >= 0 && this.lastAnimatedTab >= 0 && idx !== this.lastAnimatedTab) {
        // Compositor-only opacity glide (zero JS transform contention with virtualized lists)
        animateDyadEntrance(this.collectionBodyRef, 'crossfade', {
          duration: DYAD_MOTION_DURATION.fast,
          fromOpacity: 0.72,
          fromY: 0,
          deferFrame: true,
        });
      }
      this.lastAnimatedTab = idx;
    });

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

  hasVisitedTab(index: number): boolean {
    return this.visitedTabs().has(index) || this.activeTabIndex() === index;
  }

  onTotalsChange(tabIndex: number, next: CollectionTotals): void {
    const prev = this.totalsByTab()[tabIndex];
    if (
      prev &&
      prev.trackCount === next.trackCount &&
      prev.totalDurationMs === next.totalDurationMs &&
      prev.totalFileSizeBytes === next.totalFileSizeBytes
    ) {
      return;
    }
    this.totalsByTab.update((map) => ({ ...map, [tabIndex]: next }));
  }

  onAddFolders(): void {
    void this.actions.requestAddFoldersAsync();
  }
}
