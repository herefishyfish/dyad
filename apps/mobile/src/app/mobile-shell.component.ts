import { ChangeDetectionStrategy, Component, NO_ERRORS_SCHEMA, OnInit, computed, effect, inject } from '@angular/core';
import { Application } from '@nativescript/core';
import {
  DpIconComponent,
  DpModalHostComponent,
  DpNotificationBarComponent,
  StyleTargetLike,
  applyDpThemeTokens,
} from '@dyad/ui';
import { MobileAppStateService, MobileNavTab } from './mobile-app-state.service';
import { MobileEqualizerSheetComponent } from './mobile-equalizer-sheet.component';
import { MobileLibraryComponent } from './mobile-library.component';
import { MobileNowPlayingSheetComponent } from './mobile-now-playing-sheet.component';
import { MobilePlaylistsComponent } from './mobile-playlists.component';
import { MobileSearchComponent } from './mobile-search.component';
import { MobileSettingsComponent } from './mobile-settings.component';

@Component({
  selector: 'dp-mobile-shell',
  standalone: true,
  imports: [
    DpIconComponent,
    DpModalHostComponent,
    DpNotificationBarComponent,
    MobileLibraryComponent,
    MobileSearchComponent,
    MobilePlaylistsComponent,
    MobileSettingsComponent,
    MobileNowPlayingSheetComponent,
    MobileEqualizerSheetComponent,
  ],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="m-shell" [style.backgroundColor]="state.mainBg()" [style.color]="state.primaryText()">
      <!-- Top App Bar -->
      <header class="m-top-bar" [style.backgroundColor]="state.headerBg()" [style.borderBottomColor]="state.borderColor()">
        <div class="m-top-brand">
          <img [src]="brandMarkSrc" style="width: 26; height: 26; flex-shrink: 0;" />
          <span class="m-top-title dp-font-brand" [style.color]="state.primaryText()">{{ headerTitle() }}</span>
        </div>

        <div class="m-top-actions">
          <div class="dp-btn m-icon-touch" (tap)="state.equalizerOpen.set(true)">
            <dp-icon name="las la-sliders-h" [size]="20" [color]="state.equalizer.isEnabled() ? state.accentColor() : state.secondaryText()" />
          </div>
          <div class="dp-btn m-icon-touch" (tap)="state.scanLibraryAsync(false)">
            <dp-icon name="las la-sync" [size]="20" [color]="state.indexer.isIndexing() ? state.accentColor() : state.secondaryText()" />
          </div>
        </div>
      </header>

      <!-- In-App Notification Banner -->
      @if (state.notificationService.activeNotification(); as notif) {
        <dp-notification-bar
          [message]="notif.message"
          [icon]="notif.icon"
          [severity]="notif.severity"
          [animateIcon]="notif.animateIcon"
          [dismissible]="notif.dismissible"
          (dismissed)="state.notificationService.dismiss()"
        />
      }

      <!-- Main Active Tab Content -->
      <main class="m-content">
        @switch (state.activeTab()) {
          @case ('library') {
            <dp-mobile-library />
          }
          @case ('search') {
            <dp-mobile-search />
          }
          @case ('playlists') {
            <dp-mobile-playlists />
          }
          @case ('settings') {
            <dp-mobile-settings />
          }
        }
      </main>

      <!-- Sticky Compact Mini-Player Bar -->
      @if (currentTrack(); as track) {
        <div class="m-mini-player" [style.backgroundColor]="state.footerBg()" [style.borderTopColor]="state.borderColor()">
          <div class="m-mini-progress-track">
            <div
              class="m-mini-progress-fill"
              [style.width.%]="playbackState().progress.progressPercent"
              [style.backgroundColor]="state.accentColor()"
            ></div>
          </div>

          <div class="m-mini-body">
            <div class="dp-btn m-mini-tap-area" (tap)="state.nowPlayingOpen.set(true)">
              <div class="m-mini-thumb" [style.backgroundColor]="state.colorForKey(track.albumKey || track.title)">
                @if (track.artworkId) {
                  <img class="m-mini-img" [src]="track.artworkId" />
                } @else {
                  <dp-icon name="las la-music" [size]="18" color="#ffffff" />
                }
              </div>
              <div class="m-track-info">
                <span class="m-mini-title" [style.color]="state.primaryText()">{{ track.title }}</span>
                <span class="m-mini-artist" [style.color]="state.secondaryText()">{{ track.artists.join(', ') }}</span>
              </div>
            </div>

            <div class="m-mini-controls">
              <div class="dp-btn m-icon-touch" (tap)="state.playback.togglePlaybackAsync()">
                <dp-icon [name]="playbackState().canPause ? 'las la-pause' : 'las la-play'" [size]="22" [color]="state.primaryText()" />
              </div>
              <div class="dp-btn m-icon-touch" (tap)="state.playback.playNextAsync()">
                <dp-icon name="las la-step-forward" [size]="22" [color]="state.primaryText()" />
              </div>
            </div>
          </div>
        </div>
      }

      <!-- Bottom 4-Tab Navigation Bar -->
      <nav class="m-bottom-nav" [style.backgroundColor]="state.headerBg()" [style.borderTopColor]="state.borderColor()">
        @for (tab of navTabs; track tab.id) {
          <div class="dp-btn m-nav-item" (tap)="state.activeTab.set(tab.id)">
            <dp-icon
              [name]="tab.icon"
              [size]="22"
              [color]="state.activeTab() === tab.id ? state.accentColor() : state.secondaryText()"
            />
            <span
              class="m-nav-label"
              [style.color]="state.activeTab() === tab.id ? state.accentColor() : state.secondaryText()"
            >{{ tab.label }}</span>
          </div>
        }
      </nav>

      <!-- Full-Screen Now Playing Touch Sheet & Equalizer Sheet -->
      <dp-mobile-now-playing-sheet />
      <dp-mobile-equalizer-sheet />
      <dp-modal-host />
    </div>
  `,
})
export class MobileShellComponent implements OnInit {
  readonly state = inject(MobileAppStateService);
  readonly brandMarkSrc: string;

  readonly navTabs: ReadonlyArray<{ id: MobileNavTab; label: string; icon: string }> = [
    { id: 'library', label: 'Library', icon: 'las la-music' },
    { id: 'search', label: 'Search', icon: 'las la-search' },
    { id: 'playlists', label: 'Playlists', icon: 'las la-list' },
    { id: 'settings', label: 'Settings', icon: 'las la-cog' },
  ];

  readonly playbackState = computed(() => this.state.playback.state());
  readonly currentTrack = computed(() => this.playbackState().currentTrack);

  readonly headerTitle = computed(() => {
    switch (this.state.activeTab()) {
      case 'library':
        return 'Dyad';
      case 'search':
        return 'Search';
      case 'playlists':
        return 'Playlists';
      case 'settings':
        return 'Settings';
    }
  });

  constructor() {
    const base = this.state.system.getBundledAssetsDirectory() || 'assets';
    const sep = base.includes('\\') ? '\\' : '/';
    this.brandMarkSrc = `${base.replace(/[\\/]+$/, '')}${sep}images${sep}mark-64.png`;
    effect(() => {
      const tokens = this.state.appearance.tokens();
      const rootView = Application.getRootView() as unknown as StyleTargetLike | undefined;
      if (rootView) {
        applyDpThemeTokens(rootView, tokens);
      }
    });
  }

  ngOnInit(): void {
    void this.state.initializeAsync();
  }
}
