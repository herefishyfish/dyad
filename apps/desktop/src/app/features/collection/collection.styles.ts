/**
 * Shared MasonKit-safe CSS for the Dyad Collection feature.
 * Strictly follows MasonKit Windows rules:
 *  - NO :root
 *  - NO ::before / ::after
 *  - NO :nth-child()
 *  - NO CSS transition / transition-*
 *  - Explicit background-color: transparent on hoverable/clickable divs
 *  - flex-shrink: 0 on fixed headers, toolbars, and footers
 */
export const COLLECTION_STYLES = `
.dp-collection-host {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  background-color: var(--dp-surface-0);
  color: var(--dp-text-primary);
}

.dp-collection-topbar {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  height: 44;
  padding: 0 14;
  gap: 12;
  background-color: var(--dp-surface-1);
  border-bottom-width: 1;
  border-bottom-color: var(--dp-border-subtle);
}

.dp-collection-tabs {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 4;
  flex-shrink: 0;
}

.dp-collection-tab {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 7;
  height: 32;
  padding: 0 12;
  border-radius: 6;
  border-width: 1;
  border-color: transparent;
  background-color: transparent;
  color: var(--theme-tab-text);
}

.dp-collection-tab:hover {
  background-color: var(--dp-hover-bg);
  color: var(--dp-text-primary);
}

.dp-collection-tab-active {
  background-color: var(--dp-accent-soft);
  border-color: var(--dp-border-accent);
  color: var(--dp-text-primary);
}

.dp-collection-tab-label {
  font-size: 13;
  font-weight: 500;
  color: var(--theme-tab-text);
}

.dp-collection-tab-label-active {
  font-weight: 600;
  color: var(--dp-text-primary);
}

.dp-collection-topbar-right {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 10;
  flex-shrink: 0;
}

.dp-collection-body {
  position: relative;
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  min-height: 0;
  width: 100%;
  overflow: hidden;
}

.dp-collection-tab-panel {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  background-color: var(--dp-surface-0);
}

.dp-collection-tab-panel-active {
  display: flex;
  visibility: visible;
  z-index: 2;
}

.dp-collection-tab-panel-hidden {
  display: none;
  visibility: collapse;
  z-index: 0;
}

.dp-collection-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex-grow: 1;
  gap: 14;
  padding: 36;
}

.dp-collection-empty-badge {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 84;
  height: 84;
  border-radius: 42;
  background-color: var(--dp-surface-2);
  border-width: 1;
  border-color: var(--dp-border-default);
}

.dp-collection-empty-title {
  font-size: 18;
  font-weight: 600;
  letter-spacing: -0.015em;
  color: var(--dp-text-primary);
}

.dp-collection-empty-subtitle {
  font-size: 13;
  color: var(--dp-text-secondary);
}

.dp-collection-footer {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  width: 100%;
  background-color: var(--dp-surface-2);
}

/* Totals Bar */
.dp-totals-bar {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: flex-end;
  flex-shrink: 0;
  height: 26;
  padding: 0 16;
  gap: 8;
  background-color: var(--dp-surface-1);
  border-top-width: 1;
  border-top-color: var(--dp-border-subtle);
}

.dp-totals-item {
  font-size: 11;
  font-weight: 500;
  color: var(--dp-text-muted);
}

.dp-totals-sep {
  font-size: 11;
  color: var(--dp-text-muted);
  opacity: 0.55;
}

/* Shared Pane Layout */
.dp-pane {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 12 14 6 14;
  background-color: var(--dp-surface-0);
}

.dp-pane-side {
  background-color: var(--dp-surface-1);
}

.dp-pane-header {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  height: 32;
  margin-bottom: 8;
  padding-bottom: 4;
  gap: 4;
  border-bottom-width: 1;
  border-bottom-color: var(--dp-border-subtle);
}

.dp-pane-header-left {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 5;
  min-width: 0;
}

.dp-pane-header-right {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 2;
  flex-shrink: 0;
}

.dp-pane-count {
  flex-shrink: 0;
  font-size: 12;
  font-weight: 700;
  color: var(--theme-accent-color);
  padding: 2 6;
  border-radius: 6;
  background-color: var(--dp-accent-subtle);
}

.dp-pane-title {
  flex-shrink: 0;
  font-size: 13;
  font-weight: 600;
  color: var(--dp-text-primary);
}

.dp-pill-btn {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 3;
  height: 26;
  padding: 0 5;
  border-radius: 6;
  border-width: 1;
  border-color: transparent;
  background-color: transparent;
  color: var(--dp-text-secondary);
}

.dp-pill-btn:hover {
  background-color: var(--dp-hover-bg);
  border-color: var(--dp-border-subtle);
  color: var(--dp-text-primary);
}

.dp-pill-btn-text {
  font-size: 12;
  font-weight: 500;
  color: var(--dp-text-secondary);
}

.dp-pill-btn-text-strong {
  font-size: 13;
  font-weight: 600;
  color: var(--dp-text-primary);
}

.dp-pane-list-wrap {
  position: relative;
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  min-height: 0;
  width: 100%;
}

/* List Rows (Artists, Genres, Folders, Playlist Folders) */
.dp-list-item {
  display: flex;
  flex-direction: row;
  align-items: center;
  width: 100%;
  height: 100%;
  padding: 0 10;
  gap: 8;
  border-radius: 6;
  background-color: transparent;
}

.dp-list-item:hover {
  background-color: var(--dp-hover-bg);
}

.dp-list-item-selected {
  background-color: var(--dp-accent-soft);
}

.dp-list-item-label {
  flex-grow: 1;
  min-width: 0;
  font-size: 13;
  color: var(--dp-text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dp-list-item-selected .dp-list-item-label {
  font-weight: 600;
}

.dp-list-item-sub {
  font-size: 11;
  font-weight: 500;
  color: var(--dp-text-muted);
  flex-shrink: 0;
  text-align: right;
}

.dp-section-badge {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  width: 22;
  height: 22;
  border-radius: 5;
  background-color: var(--theme-accent-color);
  flex-shrink: 0;
}

.dp-section-badge-text {
  font-size: 11;
  font-weight: 700;
  color: var(--theme-primary-button-text);
}

/* Artist Avatar */
.dp-artist-avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 30;
  height: 30;
  border-radius: 15;
  border-width: 1;
  border-color: var(--dp-border-subtle);
  overflow: hidden;
  background-color: var(--dp-surface-3);
  flex-shrink: 0;
}

.dp-artist-avatar-square {
  border-radius: 6;
}

.dp-artist-avatar-img {
  width: 30;
  height: 30;
  object-fit: cover;
}

/* Album & Playlist Grid Cards */
.dp-album-card {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  padding: 6;
  gap: 6;
  border-radius: 10;
  border-width: 1;
  border-color: transparent;
  background-color: transparent;
}

.dp-album-card:hover {
  background-color: var(--dp-hover-bg);
  border-color: var(--dp-border-subtle);
}

.dp-album-card-selected {
  background-color: var(--dp-accent-soft);
  border-color: var(--dp-border-accent);
}

.dp-album-cover {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8;
  border-width: 1;
  border-color: var(--dp-border-default);
  overflow: hidden;
  background-color: var(--dp-surface-3);
  flex-shrink: 0;
}

.dp-album-cover-square {
  border-radius: 0;
}

.dp-album-cover-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.dp-album-year-badge {
  position: absolute;
  bottom: 5;
  right: 5;
  padding: 2 6;
  border-radius: 4;
  background-color: var(--dp-scrim-strong);
  border-width: 1;
  border-color: var(--dp-border-subtle);
}

.dp-album-year-badge-text {
  font-size: 10;
  font-weight: 600;
  color: #ffffff;
}

.dp-album-info {
  display: flex;
  flex-direction: column;
  gap: 2;
  width: 100%;
  min-width: 0;
  padding: 0 2;
}

.dp-album-title {
  font-size: 12;
  font-weight: 600;
  color: var(--dp-text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dp-album-artist {
  font-size: 11;
  color: var(--dp-text-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dp-album-year {
  font-size: 10;
  font-weight: 500;
  color: var(--dp-text-muted);
}

/* Selected Album Detail Header */
.dp-album-detail-header {
  display: flex;
  flex-direction: row;
  align-items: center;
  flex-shrink: 0;
  gap: 12;
  padding: 10 12;
  margin-bottom: 10;
  border-radius: 10;
  background-color: var(--dp-surface-2);
  border-width: 1;
  border-color: var(--dp-border-subtle);
}

.dp-album-detail-cover {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 72;
  height: 72;
  border-radius: 8;
  border-width: 1;
  border-color: var(--dp-border-default);
  overflow: hidden;
  background-color: var(--dp-surface-3);
  flex-shrink: 0;
}

.dp-album-detail-meta {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  min-width: 0;
  gap: 3;
}

.dp-album-detail-title {
  font-size: 15;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: var(--dp-text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dp-album-detail-artist {
  font-size: 12;
  color: var(--dp-text-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dp-album-detail-actions {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 6;
  margin-top: 4;
}

/* Track Rows */
.dp-track-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  width: 100%;
  height: 100%;
  padding: 0 8;
  gap: 8;
  border-radius: 6;
  overflow: hidden;
  background-color: transparent;
}

.dp-track-row:hover {
  background-color: var(--dp-hover-bg);
}

.dp-track-row-playing {
  background-color: var(--dp-accent-subtle);
}

.dp-track-row-selected {
  background-color: var(--dp-accent-soft);
}

.dp-track-num {
  width: 22;
  flex-shrink: 0;
  font-size: 11;
  font-weight: 500;
  color: var(--dp-text-muted);
  text-align: right;
}

.dp-track-indicator-slot {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22;
  flex-shrink: 0;
}

.dp-track-main {
  display: flex;
  flex-direction: column;
  justify-content: center;
  flex-grow: 1;
  min-width: 0;
  overflow: hidden;
  gap: 1;
}

.dp-track-title {
  font-size: 13;
  font-weight: 500;
  color: var(--dp-text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dp-track-title-playing {
  color: var(--theme-accent-color);
  font-weight: 600;
}

.dp-track-subtitle {
  font-size: 11;
  color: var(--dp-text-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dp-track-duration {
  width: 44;
  flex-shrink: 0;
  font-size: 11;
  font-weight: 500;
  color: var(--dp-text-muted);
  text-align: right;
}

/* Multi-column Tracks Table */
.dp-tracks-table-header {
  display: flex;
  flex-direction: row;
  align-items: center;
  flex-shrink: 0;
  height: 32;
  padding: 0 8;
  gap: 8;
  margin-bottom: 4;
  border-radius: 6;
  background-color: var(--dp-surface-1);
  border-bottom-width: 1;
  border-bottom-color: var(--dp-border-subtle);
}

.dp-tracks-col-header {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: flex-start;
  gap: 4;
  height: 26;
  padding: 0 4;
  border-radius: 4;
  background-color: transparent;
}

.dp-tracks-col-header-right {
  justify-content: flex-end;
}

.dp-tracks-col-header:hover {
  background-color: var(--dp-hover-bg);
}

.dp-tracks-col-header-text {
  font-size: 11;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--dp-text-muted);
}

.dp-tracks-col-header-active {
  color: var(--theme-accent-color);
}

.dp-tracks-col-flex {
  display: flex;
  flex-direction: row;
  align-items: center;
  flex-grow: 1;
  flex-basis: 0;
  min-width: 90;
  overflow: hidden;
}

.dp-tracks-col-title {
  display: flex;
  flex-direction: row;
  align-items: center;
  flex-grow: 2;
  flex-basis: 0;
  min-width: 140;
  overflow: hidden;
}

.dp-tracks-col-fixed-sm {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: flex-end;
  width: 56;
  flex-shrink: 0;
}

.dp-tracks-col-fixed-md {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: flex-end;
  width: 68;
  flex-shrink: 0;
}

.dp-tracks-col-love {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  width: 36;
  flex-shrink: 0;
}

.dp-tracks-col-date {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: flex-end;
  width: 112;
  flex-shrink: 0;
}

.dp-tracks-cell-text {
  font-size: 12;
  color: var(--dp-text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dp-tracks-cell-muted {
  font-size: 12;
  color: var(--dp-text-secondary);
}

.dp-tracks-cell-num {
  font-size: 11;
  font-weight: 500;
  color: var(--dp-text-muted);
  text-align: right;
}

/* Playlist & Folder helpers */
.dp-inline-input-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  flex-shrink: 0;
  gap: 6;
  margin-bottom: 8;
}

.dp-inline-input {
  flex-grow: 1;
  height: 30;
  padding: 0 10;
  border-radius: 6;
  border-width: 1;
  border-color: var(--dp-border-default);
  background-color: var(--dp-surface-3);
  color: var(--dp-text-primary);
  font-size: 12;
}

.dp-playlist-badge {
  position: absolute;
  top: 5;
  left: 5;
  padding: 2 6;
  border-radius: 4;
  background-color: var(--theme-accent-color);
}

.dp-playlist-badge-text {
  font-size: 9;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: var(--theme-primary-button-text);
}

.dp-folder-picker-bar {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  padding: 7 10;
  margin-bottom: 8;
  border-radius: 6;
  border-width: 1;
  border-color: var(--dp-border-default);
  background-color: var(--dp-surface-2);
  gap: 8;
}

.dp-folder-picker-bar:hover {
  border-color: var(--dp-border-strong);
  background-color: var(--dp-hover-bg);
}

.dp-folder-breadcrumb {
  font-size: 11;
  color: var(--dp-text-muted);
  margin-bottom: 6;
  padding: 0 4;
  flex-shrink: 0;
}

.dp-reorder-controls {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 2;
  flex-shrink: 0;
}

.dp-empty-pane {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex-grow: 1;
  gap: 12;
  padding: 24;
}

.dp-empty-pane-text {
  font-size: 13;
  color: var(--dp-text-secondary);
}
`;
