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
import { RemoteAlbum, RemoteServerType, RemoteTrack } from '@dyad/core';
import { DYAD_MOTION_DURATION, DpIconComponent } from '@dyad/ui';
import { MobileAppStateService } from './mobile-app-state.service';
import { animateRowTap, animateSlideFadeIn, animateSlideFadeOut, animateTapBounce } from './mobile-motion';

@Component({
  selector: 'dp-mobile-remote-sheet',
  standalone: true,
  imports: [DpIconComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (state.remoteOpen()) {
      <div class="m-remote-overlay" #remoteOverlay [style.backgroundColor]="state.surface0()">
        <!-- Sheet Header -->
        <div
          class="m-top-bar"
          [style.backgroundColor]="state.surface2()"
          [style.borderBottomColor]="state.borderColor()"
        >
          <div class="m-remote-header-left">
            <div class="dp-btn m-icon-touch" (tap)="onHeaderBack($event)">
              <dp-icon
                [name]="selectedAlbum() ? 'las la-arrow-left' : 'las la-times'"
                [size]="20"
                [color]="state.primaryText()"
              />
            </div>
            <div class="m-track-info">
              <span class="m-remote-title" [style.color]="state.primaryText()">
                {{ selectedAlbum()?.albumTitle || 'Remote Library & Wi-Fi Sync' }}
              </span>
              @if (state.remoteLibrary.connectionStatus() === 'connected' && state.remoteLibrary.serverInfo(); as info) {
                <span class="m-row-sub" [style.color]="state.accentColor()">
                  {{ info.name }} · {{ info.albumCount }} albums · {{ info.trackCount }} tracks
                </span>
              }
            </div>
          </div>

          @if (state.remoteLibrary.connectionStatus() === 'connected' && !selectedAlbum()) {
            <M3Button
              variant="text"
              text="Disconnect"
              textTransform="none"
              [color]="state.secondaryText()"
              (tap)="disconnect()"
            />
          }
        </div>

        <!-- Active Sync Progress Banner -->
        @if (syncProgress().active) {
          <div
            class="m-remote-sync-banner"
            [style.backgroundColor]="state.surface1()"
            [style.borderBottomColor]="state.borderColor()"
          >
            <dp-icon name="las la-download" [size]="18" [color]="state.accentColor()" />
            <div class="m-track-info">
              <span class="m-row-title" [style.color]="state.primaryText()">
                Syncing {{ syncProgress().completedFiles }}/{{ syncProgress().totalFiles }}: {{ syncProgress().currentTrackTitle || syncProgress().albumTitle }}...
              </span>
              <div class="m-remote-progress-track" [style.backgroundColor]="state.sliderTrackBg()">
                <div
                  class="m-remote-progress-fill"
                  [style.width.%]="syncPercent()"
                  [style.backgroundColor]="state.accentColor()"
                ></div>
              </div>
            </div>
          </div>
        }

        @if (selectedAlbum(); as album) {
          <!-- Selected Remote Album View -->
          <div
            class="m-drill-hero"
            [style.backgroundColor]="state.surface1()"
            [style.borderBottomColor]="state.borderColor()"
          >
            <div class="m-drill-hero-top">
              <div
                class="m-drill-art"
                [style.backgroundColor]="state.colorForKey(album.albumKey || album.albumTitle)"
                [style.borderColor]="state.borderDefault()"
              >
                @if (album.artworkUrl) {
                  <img class="m-album-img" [src]="album.artworkUrl" />
                } @else {
                  <dp-icon name="las la-compact-disc" [size]="30" color="#ffffff" />
                }
              </div>

              <div class="m-drill-meta">
                <span class="m-drill-title" [style.color]="state.primaryText()">{{ album.albumTitle }}</span>
                <span class="m-drill-sub" [style.color]="state.secondaryText()">
                  {{ album.albumArtists.join(', ') }}{{ album.year ? ' · ' + album.year : '' }}
                </span>
                <span class="m-drill-sub" [style.color]="state.mutedText()">
                  {{ albumTracks().length || album.trackCount }} tracks
                </span>
              </div>
            </div>

            <div class="m-drill-actions">
              <M3Button
                class="m-drill-m3-btn"
                variant="flat"
                textTransform="none"
                [text]="syncProgress().active ? 'Syncing...' : 'Sync Album to Phone'"
                [isEnabled]="!syncProgress().active"
                [backgroundColor]="state.accentColor()"
                [color]="state.primaryButtonText()"
                (tap)="syncAlbum(album)"
              />
            </div>
          </div>

          <scroll class="m-scroll-fill">
            <div class="m-scroll-inner">
              @if (loadingAlbumTracks()) {
                <div class="m-empty-state">
                  <dp-icon name="las la-sync" [size]="32" [color]="state.accentColor()" />
                  <span class="m-empty-sub" [style.color]="state.secondaryText()">Loading album tracks...</span>
                </div>
              } @else if (albumTracks().length === 0) {
                <div class="m-empty-state">
                  <dp-icon name="las la-music" [size]="32" [color]="state.secondaryText()" />
                  <span class="m-empty-sub" [style.color]="state.secondaryText()">No tracks found in this remote album.</span>
                </div>
              } @else {
                @for (track of albumTracks(); track track.id) {
                  <div class="m-track-row">
                    <div class="dp-btn m-track-row-main" (tap)="streamTrack(track, $event)">
                      <span class="m-track-num" [style.color]="state.mutedText()">
                        {{ track.trackNumber || '•' }}
                      </span>
                      <div class="m-track-info">
                        <span class="m-row-title" [style.color]="streamingTrackId() === track.id ? state.accentColor() : state.primaryText()">
                          {{ track.title }}
                        </span>
                        <span class="m-row-sub" [style.color]="state.secondaryText()">
                          {{ track.artists.join(', ') }}{{ streamingTrackId() === track.id ? ' · Buffering...' : '' }}
                        </span>
                      </div>
                      <span class="m-row-dur" [style.color]="state.secondaryText()">
                        {{ state.formatDuration(track.durationInSeconds) }}
                      </span>
                    </div>
                    <div class="dp-btn m-remote-stream-btn" (tap)="streamTrack(track, $event)">
                      <dp-icon
                        [name]="streamingTrackId() === track.id ? 'las la-sync' : 'las la-play'"
                        [size]="16"
                        [color]="state.accentColor()"
                      />
                    </div>
                  </div>
                }
              }
            </div>
          </scroll>
        } @else {
          <!-- Connection Form OR Connected Remote Album Catalog -->
          <scroll class="m-scroll-fill">
            <div class="m-settings-inner">
              @if (state.remoteLibrary.connectionStatus() !== 'connected') {
                <span class="m-settings-section-label" [style.color]="state.mutedText()">SERVER TYPE</span>
                <div class="m-remote-mode-row">
                  <div
                    class="dp-btn m-remote-mode-pill"
                    [style.backgroundColor]="serverType() === 'dyad' ? state.accentColor() : state.surface2()"
                    [style.borderColor]="serverType() === 'dyad' ? state.accentColor() : state.borderDefault()"
                    (tap)="selectServerType('dyad', $event)"
                  >
                    <span
                      class="m-remote-mode-text"
                      [style.color]="serverType() === 'dyad' ? state.primaryButtonText() : state.primaryText()"
                    >Dyad Desktop (Wi-Fi / Tailscale)</span>
                  </div>
                  <div
                    class="dp-btn m-remote-mode-pill"
                    [style.backgroundColor]="serverType() === 'subsonic' ? state.accentColor() : state.surface2()"
                    [style.borderColor]="serverType() === 'subsonic' ? state.accentColor() : state.borderDefault()"
                    (tap)="selectServerType('subsonic', $event)"
                  >
                    <span
                      class="m-remote-mode-text"
                      [style.color]="serverType() === 'subsonic' ? state.primaryButtonText() : state.primaryText()"
                    >Subsonic / Navidrome</span>
                  </div>
                </div>

                <span class="m-settings-section-label" [style.color]="state.mutedText()">CONNECTION</span>
                <div
                  class="m-card"
                  [style.backgroundColor]="state.surface2()"
                  [style.borderColor]="state.borderColor()"
                >
                  <span class="m-row-sub" [style.color]="state.secondaryText()">Server URL</span>
                  <input
                    class="m-text-input"
                    type="text"
                    placeholder="http://192.168.1.x:41820"
                    [style.backgroundColor]="state.searchBoxBg()"
                    [style.color]="state.primaryText()"
                    [style.borderColor]="state.borderDefault()"
                    [value]="serverUrl()"
                    (input)="onUrlInput($event)"
                  />

                  @if (serverType() === 'dyad') {
                    <span class="m-row-sub" [style.color]="state.secondaryText()">PIN (Optional)</span>
                    <input
                      class="m-text-input"
                      type="text"
                      placeholder="Leave blank if no PIN is set"
                      [style.backgroundColor]="state.searchBoxBg()"
                      [style.color]="state.primaryText()"
                      [style.borderColor]="state.borderDefault()"
                      [value]="pin()"
                      (input)="onPinInput($event)"
                    />
                  } @else {
                    <span class="m-row-sub" [style.color]="state.secondaryText()">Username</span>
                    <input
                      class="m-text-input"
                      type="text"
                      placeholder="Username"
                      [style.backgroundColor]="state.searchBoxBg()"
                      [style.color]="state.primaryText()"
                      [style.borderColor]="state.borderDefault()"
                      [value]="username()"
                      (input)="onUsernameInput($event)"
                    />
                    <span class="m-row-sub" [style.color]="state.secondaryText()">Password</span>
                    <input
                      class="m-text-input"
                      type="password"
                      placeholder="Password"
                      [style.backgroundColor]="state.searchBoxBg()"
                      [style.color]="state.primaryText()"
                      [style.borderColor]="state.borderDefault()"
                      [value]="password()"
                      (input)="onPasswordInput($event)"
                    />
                  }

                  @if (state.remoteLibrary.lastError()) {
                    <span class="m-remote-error" [style.color]="state.dangerColor()">{{ state.remoteLibrary.lastError() }}</span>
                  }

                  <M3Button
                    class="m-scan-m3-btn"
                    variant="flat"
                    textTransform="none"
                    [text]="state.remoteLibrary.connectionStatus() === 'connecting' ? 'Connecting...' : 'Connect'"
                    [isEnabled]="state.remoteLibrary.connectionStatus() !== 'connecting'"
                    [backgroundColor]="state.accentColor()"
                    [color]="state.primaryButtonText()"
                    (tap)="connect()"
                  />
                </div>
              } @else {
                <!-- Connected Catalog Search & Album List -->
                <M3SearchBar
                  class="m-search-bar"
                  variant="filled"
                  hint="Search remote albums or artists..."
                  [text]="searchQuery()"
                  [backgroundColor]="state.searchBoxBg()"
                  [color]="state.primaryText()"
                  [textFieldHintColor]="state.secondaryText()"
                  (textChange)="onSearchChange($event)"
                  (clear)="searchQuery.set('')"
                />

                <span class="m-settings-section-label" [style.color]="state.mutedText()">
                  REMOTE ALBUMS ({{ filteredAlbums().length }})
                </span>

                @if (filteredAlbums().length === 0) {
                  <div class="m-empty-state">
                    <div
                      class="m-empty-circle"
                      [style.backgroundColor]="state.surface2()"
                      [style.borderColor]="state.borderColor()"
                    >
                      <dp-icon name="las la-compact-disc" [size]="36" [color]="state.secondaryText()" />
                    </div>
                    <span class="m-empty-sub" [style.color]="state.secondaryText()">No matching remote albums.</span>
                  </div>
                } @else {
                  @for (album of filteredAlbums(); track album.albumKey) {
                    <div class="dp-btn m-entity-row" (tap)="openRemoteAlbum(album, $event)">
                      <div
                        class="m-track-thumb"
                        [style.backgroundColor]="state.colorForKey(album.albumKey || album.albumTitle)"
                        [style.borderColor]="state.borderColor()"
                      >
                        @if (album.artworkUrl) {
                          <img class="m-mini-img" [src]="album.artworkUrl" />
                        } @else {
                          <dp-icon name="las la-compact-disc" [size]="20" color="#ffffff" />
                        }
                      </div>
                      <div class="m-track-info">
                        <span class="m-row-title" [style.color]="state.primaryText()">{{ album.albumTitle }}</span>
                        <span class="m-row-sub" [style.color]="state.secondaryText()">
                          {{ album.albumArtists.join(', ') }} · {{ album.trackCount }} tracks
                        </span>
                      </div>
                      <dp-icon name="las la-angle-right" [size]="16" [color]="state.mutedText()" />
                    </div>
                  }
                }
              }
            </div>
          </scroll>
        }
      </div>
    }
  `,
})
export class MobileRemoteSheetComponent implements OnInit, OnDestroy {
  readonly state = inject(MobileAppStateService);

  private readonly remoteOverlayRef = viewChild<ElementRef>('remoteOverlay');
  private wasOpen = false;
  private isClosing = false;

  readonly serverType = signal<RemoteServerType>('dyad');
  readonly serverUrl = signal<string>('');
  readonly pin = signal<string>('');
  readonly username = signal<string>('');
  readonly password = signal<string>('');

  readonly searchQuery = signal<string>('');
  readonly selectedAlbum = signal<RemoteAlbum | null>(null);
  readonly albumTracks = signal<RemoteTrack[]>([]);
  readonly loadingAlbumTracks = signal<boolean>(false);
  readonly streamingTrackId = signal<string>('');

  readonly syncProgress = computed(() => this.state.remoteLibrary.syncProgress());
  readonly syncPercent = computed(() => {
    const p = this.syncProgress();
    if (!p.totalFiles || p.totalFiles <= 0) return 0;
    return Math.min(100, Math.round((p.completedFiles / p.totalFiles) * 100));
  });

  readonly filteredAlbums = computed<RemoteAlbum[]>(() =>
    this.state.remoteLibrary.searchRemoteAlbums(this.searchQuery())
  );

  private formHydrated = false;

  constructor() {
    effect(() => {
      const open = this.state.remoteOpen();
      const overlayEl = this.remoteOverlayRef();
      if (open && !this.formHydrated) {
        const cfg = this.state.remoteLibrary.config();
        this.serverType.set(cfg.type);
        this.serverUrl.set(cfg.url || '');
        this.pin.set(cfg.pin || '');
        this.username.set(cfg.username || '');
        this.password.set(cfg.password || '');
        this.formHydrated = true;
      } else if (!open) {
        this.formHydrated = false;
      }

      if (open && overlayEl && !this.wasOpen) {
        this.wasOpen = true;
        this.isClosing = false;
        animateSlideFadeIn(overlayEl, 20, DYAD_MOTION_DURATION.screen);
      } else if (!open) {
        this.wasOpen = false;
        this.isClosing = false;
      }
    });
  }

  ngOnInit(): void {
    this.state.registerRemoteBackHandler(() => {
      if (this.selectedAlbum()) {
        this.selectedAlbum.set(null);
        this.albumTracks.set([]);
        return true;
      }
      return false;
    });
  }

  ngOnDestroy(): void {
    this.state.registerRemoteBackHandler(null);
  }

  selectServerType(type: RemoteServerType, event?: unknown): void {
    animateTapBounce(event);
    this.serverType.set(type);
  }

  onUrlInput(event: any): void {
    this.serverUrl.set(String(event?.target?.value ?? event?.object?.value ?? event?.value ?? ''));
  }

  onPinInput(event: any): void {
    this.pin.set(String(event?.target?.value ?? event?.object?.value ?? event?.value ?? ''));
  }

  onUsernameInput(event: any): void {
    this.username.set(String(event?.target?.value ?? event?.object?.value ?? event?.value ?? ''));
  }

  onPasswordInput(event: any): void {
    this.password.set(String(event?.target?.value ?? event?.object?.value ?? event?.value ?? ''));
  }

  onSearchChange(args: any): void {
    const next = String(args?.value ?? args?.object?.text ?? '');
    if (next !== this.searchQuery()) {
      this.searchQuery.set(next);
    }
  }

  onHeaderBack(event?: unknown): void {
    animateTapBounce(event);
    if (this.selectedAlbum()) {
      this.selectedAlbum.set(null);
      this.albumTracks.set([]);
      return;
    }
    if (this.isClosing) return;
    this.isClosing = true;
    animateSlideFadeOut(this.remoteOverlayRef(), 24, DYAD_MOTION_DURATION.fast, () => {
      this.isClosing = false;
      this.state.remoteOpen.set(false);
    });
  }

  async connect(): Promise<void> {
    const ok = await this.state.remoteLibrary.connectAndLoadCatalogAsync({
      type: this.serverType(),
      url: this.serverUrl().trim(),
      pin: this.pin().trim(),
      username: this.username().trim(),
      password: this.password(),
    });
    if (ok) {
      const info = this.state.remoteLibrary.serverInfo();
      await this.state.showToastAsync(
        `Connected to ${info?.name ?? 'remote server'} (${info?.albumCount ?? 0} albums)`,
        { icon: 'las la-cloud', severity: 'success', autoDismissMs: 2500 }
      );
    }
  }

  disconnect(): void {
    this.selectedAlbum.set(null);
    this.albumTracks.set([]);
    this.searchQuery.set('');
    this.state.remoteLibrary.disconnect();
  }

  async openRemoteAlbum(album: RemoteAlbum, event?: unknown): Promise<void> {
    animateRowTap(event);
    this.selectedAlbum.set(album);
    if (album.tracks.length > 0) {
      this.albumTracks.set(album.tracks);
      return;
    }
    this.albumTracks.set([]);
    this.loadingAlbumTracks.set(true);
    try {
      const tracks = await this.state.remoteLibrary.getTracksForRemoteAlbumAsync(album);
      if (this.selectedAlbum()?.albumKey === album.albumKey) {
        this.albumTracks.set(tracks);
      }
    } catch (err) {
      await this.state.showToastAsync(
        `Failed loading album tracks: ${err instanceof Error ? err.message : String(err)}`,
        { icon: 'las la-exclamation-triangle', severity: 'error', autoDismissMs: 3500 }
      );
    } finally {
      this.loadingAlbumTracks.set(false);
    }
  }

  async streamTrack(track: RemoteTrack, event?: unknown): Promise<void> {
    animateRowTap(event);
    if (this.streamingTrackId()) return;
    this.streamingTrackId.set(track.id);
    try {
      const localTrack = await this.state.remoteLibrary.prepareRemoteTrackForPlaybackAsync(track);
      await this.state.playback.enqueueAndPlayTracksAsync([localTrack], localTrack);
    } catch (err) {
      await this.state.showToastAsync(
        `Stream failed: ${err instanceof Error ? err.message : String(err)}`,
        { icon: 'las la-exclamation-triangle', severity: 'error', autoDismissMs: 3500 }
      );
    } finally {
      this.streamingTrackId.set('');
    }
  }

  async syncAlbum(album: RemoteAlbum): Promise<void> {
    if (this.syncProgress().active) return;
    try {
      const targetDir = this.state.system.getMusicDirectory();
      const result = await this.state.remoteLibrary.syncAlbumToDeviceAsync(album, targetDir);
      this.state.reloadLibraryFromDb();
      const parts: string[] = [];
      if (result.downloaded > 0) parts.push(`${result.downloaded} downloaded`);
      if (result.skipped > 0) parts.push(`${result.skipped} already synced`);
      if (result.failed > 0) parts.push(`${result.failed} failed`);
      const summary = parts.length > 0 ? parts.join(', ') : 'No tracks synced';
      await this.state.showToastAsync(`Synced "${album.albumTitle}": ${summary}`, {
        icon: result.failed > 0 ? 'las la-exclamation-triangle' : 'las la-check',
        severity: result.failed > 0 ? 'warning' : 'success',
        autoDismissMs: 3500,
      });
    } catch (err) {
      await this.state.showToastAsync(
        `Sync failed: ${err instanceof Error ? err.message : String(err)}`,
        { icon: 'las la-exclamation-triangle', severity: 'error', autoDismissMs: 3500 }
      );
    }
  }
}
