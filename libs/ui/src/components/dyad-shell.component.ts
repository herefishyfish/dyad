import { Component, Input, NO_ERRORS_SCHEMA, computed, signal } from '@angular/core';
import {
  DYAD_DARK_THEME,
  DYAD_PLACEHOLDER_ALBUMS,
  PlatformRuntimeInfo,
  formatDuration,
} from '@dyad/core';
import { DYAD_SHELL_NAV_ITEMS, ShellNavItem } from '../shell-nav';

@Component({
  selector: 'dyad-shell',
  standalone: true,
  schemas: [NO_ERRORS_SCHEMA],
  template: `
    <div class="dyad-root">
      <!-- Top Header Bar -->
      <header class="dyad-header">
        <div class="brand-group">
          <div class="brand-badge">
            <span class="brand-glyph">♪</span>
          </div>
          <span class="brand-title">Dyad</span>
          <span class="brand-pill">NativeScript + MasonKit</span>
        </div>

        <nav class="top-tabs">
          @for (item of navItems; track item.id) {
            <div
              class="nav-tab"
              [class.nav-tab-active]="activeTab() === item.id"
              (tap)="selectTab(item.id)"
            >
              <span
                class="nav-tab-text"
                [class.nav-tab-text-active]="activeTab() === item.id"
              >{{ item.label }}</span>
            </div>
          }
        </nav>

        <div class="status-chip">
          <span class="status-dot">●</span>
          <span class="status-text">{{ runtimeInfo.runtimeLabel }}</span>
        </div>
      </header>

      <!-- Main Workspace (Flex/Grid) -->
      <div class="dyad-body">
        <!-- Left Sidebar -->
        <aside class="dyad-sidebar">
          <span class="sidebar-heading">COLLECTION</span>
          @for (item of navItems; track item.id) {
            <div
              class="sidebar-item"
              [class.sidebar-item-active]="activeTab() === item.id"
              (tap)="selectTab(item.id)"
            >
              <span
                class="sidebar-item-label"
                [class.sidebar-item-label-active]="activeTab() === item.id"
              >{{ item.label }}</span>
            </div>
          }

          <div class="sidebar-divider"></div>
          <span class="sidebar-heading">ENGINE</span>
          <div class="engine-card">
            <span class="engine-line">Platform: {{ runtimeInfo.platform }}</span>
            <span class="engine-line">Native C#: {{ runtimeInfo.nativeBridgeReady ? 'Ready' : 'Fallback' }}</span>
            <span class="engine-line">Theme: {{ theme.name }} Dark</span>
          </div>
        </aside>

        <!-- Main Collection Grid -->
        <main class="dyad-main">
          <div class="main-toolbar">
            <div class="main-heading-group">
              <span class="main-heading">{{ activeTabLabel() }}</span>
              <span class="main-subtitle">{{ albums.length }} albums · MasonKit CSS Grid + Flex Shell</span>
            </div>
            <div class="accent-button" (tap)="togglePlay()">
              <span class="accent-button-text">{{ isPlaying() ? 'Pause Preview' : 'Play Preview' }}</span>
            </div>
          </div>

          <div class="album-grid">
            @for (album of albums; track album.id) {
              <div
                class="album-card"
                [class.album-card-selected]="selectedAlbumId() === album.id"
                (tap)="selectAlbum(album.id)"
              >
                <div class="album-art" [style.backgroundColor]="album.color">
                  <span class="album-art-glyph">♫</span>
                </div>
                <span class="album-title">{{ album.title }}</span>
                <span class="album-artist">{{ album.artist }}</span>
                <span class="album-meta">{{ album.year }} · {{ album.tracks }} tracks</span>
              </div>
            }
          </div>
        </main>
      </div>

      <!-- Bottom Playback Bar -->
      <footer class="dyad-player-bar">
        <div class="now-playing-info">
          <div class="now-playing-thumb" [style.backgroundColor]="selectedAlbum().color">
            <span class="thumb-glyph">♪</span>
          </div>
          <div class="now-playing-meta">
            <span class="now-playing-title">{{ selectedAlbum().title }}</span>
            <span class="now-playing-artist">{{ selectedAlbum().artist }}</span>
          </div>
        </div>

        <div class="transport-controls">
          <div class="transport-buttons">
            <div class="icon-btn" (tap)="prevAlbum()">
              <span class="icon-btn-text">⏮</span>
            </div>
            <div class="play-btn" (tap)="togglePlay()">
              <span class="play-btn-text">{{ isPlaying() ? '❚❚' : '▶' }}</span>
            </div>
            <div class="icon-btn" (tap)="nextAlbum()">
              <span class="icon-btn-text">⏭</span>
            </div>
          </div>
          <div class="progress-row">
            <span class="time-label">{{ elapsedFormatted() }}</span>
            <div class="progress-track">
              <div class="progress-fill"></div>
            </div>
            <span class="time-label">{{ totalFormatted() }}</span>
          </div>
        </div>

        <div class="volume-group">
          <span class="volume-label">{{ isPlaying() ? 'Playing' : 'Paused' }}</span>
          <div class="volume-track">
            <div class="volume-fill"></div>
          </div>
        </div>
      </footer>
    </div>
  `,
})
export class DyadShellComponent {
  @Input() runtimeInfo: PlatformRuntimeInfo = {
    platform: 'unknown',
    runtimeLabel: 'NativeScript',
    nativeBridgeReady: false,
  };

  readonly theme = DYAD_DARK_THEME;
  readonly navItems = DYAD_SHELL_NAV_ITEMS;
  readonly albums = DYAD_PLACEHOLDER_ALBUMS;

  readonly activeTab = signal<ShellNavItem['id']>('albums');
  readonly selectedAlbumId = signal<string>('1');
  readonly isPlaying = signal<boolean>(true);

  readonly activeTabLabel = computed(() => {
    const found = this.navItems.find((item) => item.id === this.activeTab());
    return found ? found.label : 'Albums';
  });

  readonly selectedAlbum = computed(() => {
    return this.albums.find((a) => a.id === this.selectedAlbumId()) ?? this.albums[0];
  });

  readonly elapsedFormatted = computed(() => formatDuration(94));
  readonly totalFormatted = computed(() => formatDuration(242));

  selectTab(id: ShellNavItem['id']): void {
    this.activeTab.set(id);
  }

  selectAlbum(id: string): void {
    this.selectedAlbumId.set(id);
  }

  togglePlay(): void {
    this.isPlaying.update((v) => !v);
  }

  prevAlbum(): void {
    const idx = this.albums.findIndex((a) => a.id === this.selectedAlbumId());
    const nextIdx = (idx - 1 + this.albums.length) % this.albums.length;
    this.selectedAlbumId.set(this.albums[nextIdx].id);
  }

  nextAlbum(): void {
    const idx = this.albums.findIndex((a) => a.id === this.selectedAlbumId());
    const nextIdx = (idx + 1) % this.albums.length;
    this.selectedAlbumId.set(this.albums[nextIdx].id);
  }
}
