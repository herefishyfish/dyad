import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  NO_ERRORS_SCHEMA,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import {
  NsCollectionItemActionEventData,
  NsCollectionItemTapEventData,
} from '@nativescript/core';
import { Playlist, TrackModel } from '@dyad/core';
import {
  DYAD_MOTION_DURATION,
  DpAccentButtonComponent,
  DpIconComponent,
} from '@dyad/ui';
import { MobileAppStateService } from './mobile-app-state.service';
import {
  EntityRowCollectionItem,
  TrackRowCollectionItem,
  buildEntityRowTemplates,
  buildTrackRowTemplates,
  toCollectionHexColor,
} from './mobile-collection-templates';
import { animateRowTap, animateSlideFadeIn, animateTapBounce } from './mobile-motion';

@Component({
  selector: 'dp-mobile-playlists',
  standalone: true,
  imports: [DpIconComponent, DpAccentButtonComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="m-page">
      @if (selectedPlaylist(); as playlist) {
        <div
          class="m-drill-hero"
          [style.backgroundColor]="state.surface1()"
          [style.borderBottomColor]="state.borderColor()"
        >
          <div class="m-drill-hero-top">
            <div class="dp-btn m-icon-touch" (tap)="tapBackToList($event)">
              <dp-icon name="las la-arrow-left" [size]="20" [color]="state.primaryText()" />
            </div>
            <div
              class="m-genre-badge"
              [style.backgroundColor]="state.colorForKey(playlist.name)"
              [style.borderColor]="state.borderDefault()"
            >
              <dp-icon [name]="playlist.isSmartPlaylist ? 'las la-certificate' : 'las la-list'" [size]="20" color="#ffffff" />
            </div>
            <div class="m-drill-meta">
              <span class="m-drill-title" [style.color]="state.primaryText()">{{ playlist.name }}</span>
              <span class="m-drill-sub" [style.color]="state.secondaryText()">
                {{ playlistTracks().length }} tracks · {{ state.formatTotalDuration(playlistTracks()) }}
              </span>
            </div>
          </div>

          <div class="m-drill-actions">
            <M3Button
              class="m-drill-m3-btn"
              variant="flat"
              text="Play"
              textTransform="none"
              [backgroundColor]="state.accentColor()"
              [color]="state.primaryButtonText()"
              (tap)="playAll($event)"
            />
            <M3Button
              class="m-drill-m3-btn"
              variant="outline"
              text="Shuffle"
              textTransform="none"
              [backgroundColor]="state.secondaryButtonBg()"
              [borderColor]="state.borderDefault()"
              borderWidth="1"
              [color]="state.primaryText()"
              (tap)="shuffleAll($event)"
            />
          </div>
        </div>

        <div class="m-list-fill" #playlistTrackList>
          <NsCollectionView
            class="m-collection-fill"
            [templates]="trackTemplates()"
            [items]="playlistTrackItems()"
            [rowHeight]="62"
            [spanCount]="1"
            [itemSpacing]="0"
            [contentInsetBottom]="12"
            [backgroundColor]="'#00000000'"
            (itemTap)="onPlaylistTrackTap($event)"
            (itemAction)="onPlaylistTrackAction($event)"
          />
        </div>
      } @else {
        <div class="m-playlist-toolbar" [style.borderBottomColor]="state.borderColor()">
          <input
            class="m-text-input"
            type="text"
            placeholder="New playlist name..."
            [style.backgroundColor]="state.searchBoxBg()"
            [style.color]="state.primaryText()"
            [style.borderColor]="state.borderDefault()"
            [value]="newPlaylistName()"
            (input)="onNameInput($event)"
          />
          <dp-accent-button (pressed)="createPlaylist()">Create</dp-accent-button>
        </div>

        @if (state.playlists().length === 0) {
          <div class="m-empty-state">
            <div
              class="m-empty-circle"
              [style.backgroundColor]="state.surface2()"
              [style.borderColor]="state.borderColor()"
            >
              <dp-icon name="las la-list" [size]="36" [color]="state.accentColor()" />
            </div>
            <span class="m-empty-title" [style.color]="state.primaryText()">No Playlists Yet</span>
            <span class="m-empty-sub" [style.color]="state.secondaryText()">
              Create a playlist above or place .m3u / .m3u8 / .dspl files in Dyad/Playlists.
            </span>
          </div>
        } @else {
          <div class="m-list-fill">
            <NsCollectionView
              class="m-collection-fill"
              [templates]="playlistTemplates()"
              [items]="playlistItems()"
              [rowHeight]="66"
              [spanCount]="1"
              [itemSpacing]="0"
              [contentInsetBottom]="12"
              [backgroundColor]="'#00000000'"
              (itemTap)="onPlaylistItemTap($event)"
            />
          </div>
        }
      }
    </div>
  `,
})
export class MobilePlaylistsComponent implements OnInit, OnDestroy {
  readonly state = inject(MobileAppStateService);

  private readonly playlistTrackListRef = viewChild<ElementRef>('playlistTrackList');
  private lastOpenedPlaylistPath = '';

  readonly trackByPath = (_index: number, item: TrackModel): string => item.path;
  readonly trackByPlaylistPath = (_index: number, item: Playlist): string => item.path;

  readonly newPlaylistName = signal<string>('');
  readonly selectedPlaylist = signal<Playlist | null>(null);
  readonly playlistTracks = signal<TrackModel[]>([]);
  readonly currentTrackPath = computed(() => this.state.playback.state().currentTrack?.path ?? '');

  readonly playlistTemplates = computed(() =>
    buildEntityRowTemplates(this.state.collectionThemeColors(), {
      rowHeight: 66,
      badgeSize: 42,
      badgeRadius: 10,
      badgeFontSize: 18,
    })
  );
  readonly trackTemplates = computed(() =>
    buildTrackRowTemplates(this.state.collectionThemeColors(), 62)
  );

  readonly playlistItems = computed<readonly EntityRowCollectionItem[]>(() =>
    this.state.playlists().map((pl) => ({
      key: pl.path,
      title: pl.name,
      subtitle: `${pl.folderName} · ${pl.isSmartPlaylist ? 'Smart Playlist' : 'Playlist'}`,
      badgeText: pl.isSmartPlaylist ? '★' : '≡',
      badgeColor: this.state.colorForKey(pl.name),
    }))
  );

  readonly playlistTrackItems = computed<readonly TrackRowCollectionItem[]>(() => {
    const activePath = this.currentTrackPath();
    const selectedBg = toCollectionHexColor(this.state.selectedBg(), '#267c3aed');
    const accentColor = toCollectionHexColor(this.state.accentColor(), '#7c3aed');
    const primaryText = toCollectionHexColor(this.state.primaryText(), '#f4f6fb');
    return this.playlistTracks().map((track) => {
      const isCurrent = activePath === track.path;
      const hasArtwork = Boolean(track.artworkId);
      return {
        path: track.path,
        title: track.title,
        subtitle: track.artists.join(', '),
        duration: this.state.formatDuration(track.durationInSeconds),
        artworkSrc: track.artworkId || '',
        hasArtwork,
        noArtwork: !hasArtwork,
        fallbackColor: toCollectionHexColor(this.state.colorForKey(track.albumKey || track.title), '#7c3aed'),
        rowBg: isCurrent ? selectedBg : '#00000000',
        titleColor: isCurrent ? accentColor : primaryText,
        isCurrent,
        thumbGlyph: isCurrent ? '▶' : '♪',
      };
    });
  });

  constructor() {
    effect(() => {
      const pl = this.selectedPlaylist();
      const listEl = this.playlistTrackListRef();
      if (pl && pl.path !== this.lastOpenedPlaylistPath && listEl) {
        this.lastOpenedPlaylistPath = pl.path;
        animateSlideFadeIn(listEl, 14, DYAD_MOTION_DURATION.normal);
      } else if (!pl) {
        this.lastOpenedPlaylistPath = '';
      }
    });
  }

  ngOnInit(): void {
    this.state.registerPlaylistBackHandler(() => {
      if (this.selectedPlaylist()) {
        this.backToList();
        return true;
      }
      return false;
    });
  }

  ngOnDestroy(): void {
    this.state.registerPlaylistBackHandler(null);
  }

  isCurrentTrack(track: TrackModel): boolean {
    return this.currentTrackPath() === track.path;
  }

  onNameInput(event: any): void {
    const val = event?.target?.value ?? event?.object?.value ?? event?.value ?? '';
    this.newPlaylistName.set(String(val));
  }

  async createPlaylist(): Promise<void> {
    const name = this.newPlaylistName().trim();
    if (!name) return;
    await this.state.createQuickPlaylistAsync(name);
    this.newPlaylistName.set('');
  }

  async openPlaylist(playlist: Playlist, event?: unknown): Promise<void> {
    if (event) {
      animateRowTap(event);
    }
    this.selectedPlaylist.set(playlist);
    const tracks = await this.state.getTracksForPlaylistAsync(playlist);
    this.playlistTracks.set(tracks);
  }

  tapBackToList(event?: unknown): void {
    animateTapBounce(event);
    this.backToList();
  }

  backToList(): void {
    this.selectedPlaylist.set(null);
    this.playlistTracks.set([]);
  }

  playAll(event?: unknown): void {
    animateTapBounce(event);
    const list = this.playlistTracks();
    if (list.length > 0) {
      void this.state.playTrackFromListAsync(list, list[0]);
    }
  }

  shuffleAll(event?: unknown): void {
    animateTapBounce(event);
    void this.state.shuffleTracksAsync(this.playlistTracks());
  }

  playTrack(track: TrackModel, event?: unknown): void {
    if (event) {
      animateRowTap(event);
    }
    this.state.handleTrackTap(this.playlistTracks(), track, event);
  }

  onPlaylistItemTap(event: NsCollectionItemTapEventData<EntityRowCollectionItem>): void {
    const pl = this.state.playlists()[event?.index ?? -1];
    if (pl) {
      void this.openPlaylist(pl);
    }
  }

  onPlaylistTrackTap(event: NsCollectionItemTapEventData<TrackRowCollectionItem>): void {
    const track = this.playlistTracks()[event?.index ?? -1];
    if (track) {
      this.playTrack(track);
    }
  }

  onPlaylistTrackAction(event: NsCollectionItemActionEventData<TrackRowCollectionItem>): void {
    if (event?.action !== 'more') return;
    const track = this.playlistTracks()[event?.index ?? -1];
    if (track) {
      this.openTrackMenu(track);
    }
  }

  openTrackMenu(track: TrackModel, event?: any): void {
    event?.stopPropagation?.();
    animateTapBounce(event);
    this.state.openTrackMenu(track);
  }
}
