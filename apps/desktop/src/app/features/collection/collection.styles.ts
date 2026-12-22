/**
 * Shared MasonKit-safe CSS for the Dyad Collection feature.
 * Strictly follows board #7 MasonKit Windows rules:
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
  background-color: var(--theme-main-background);
  color: var(--theme-primary-text);
}

.dp-collection-topbar {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  height: 46;
  padding: 0 14;
  gap: 12;
  background-color: var(--theme-header-background);
  border-bottom-width: 1;
  border-bottom-color: var(--theme-header-separator);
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
  gap: 6;
  height: 34;
  padding: 0 12;
  border-radius: 4;
  background-color: transparent;
  color: var(--theme-tab-text);
}

.dp-collection-tab:hover {
  background-color: var(--theme-hovered-item-background);
  color: var(--theme-selected-tab-text);
}

.dp-collection-tab-active {
  background-color: var(--theme-selected-item-background);
  color: var(--theme-selected-tab-text);
}

.dp-collection-tab-label {
  font-size: 13;
  font-weight: 500;
  color: var(--theme-tab-text);
}

.dp-collection-tab-label-active {
  font-weight: 600;
  color: var(--theme-selected-tab-text);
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

.dp-collection-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex-grow: 1;
  gap: 14;
  padding: 32;
}

.dp-collection-empty-title {
  font-size: 18;
  font-weight: 600;
  color: var(--theme-primary-text);
}

.dp-collection-empty-subtitle {
  font-size: 13;
  color: var(--theme-secondary-text);
}

.dp-collection-footer {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  width: 100%;
  background-color: var(--theme-footer-background);
}

/* Totals Bar */
.dp-totals-bar {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: flex-end;
  flex-shrink: 0;
  height: 26;
  padding: 0 14;
  gap: 8;
  background-color: var(--theme-main-background);
  border-top-width: 1;
  border-top-color: var(--theme-pane-separators);
}

.dp-totals-item {
  font-size: 11;
  color: var(--theme-secondary-text);
}

.dp-totals-sep {
  font-size: 11;
  color: var(--theme-secondary-text);
  opacity: 0.6;
}

/* Shared Pane Layout */
.dp-pane {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 10 12 6 12;
  background-color: var(--theme-main-background);
}

.dp-pane-side {
  background-color: var(--theme-side-pane-background);
}

.dp-pane-header {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  height: 30;
  margin-bottom: 8;
  gap: 8;
}

.dp-pane-header-left {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 6;
  min-width: 0;
}

.dp-pane-header-right {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 4;
  flex-shrink: 0;
}

.dp-pane-count {
  font-size: 13;
  font-weight: 600;
  color: var(--theme-accent-color);
}

.dp-pane-title {
  font-size: 13;
  font-weight: 500;
  color: var(--theme-primary-text);
}

.dp-pill-btn {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 4;
  height: 24;
  padding: 0 8;
  border-radius: 4;
  background-color: transparent;
  color: var(--theme-secondary-text);
}

.dp-pill-btn:hover {
  background-color: var(--theme-hovered-item-background);
  color: var(--theme-primary-text);
}

.dp-pill-btn-text {
  font-size: 12;
  color: var(--theme-secondary-text);
}

.dp-pill-btn-text-strong {
  font-size: 13;
  font-weight: 500;
  color: var(--theme-primary-text);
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
  padding: 0 8;
  gap: 8;
  border-radius: 4;
  background-color: transparent;
}

.dp-list-item:hover {
  background-color: var(--theme-hovered-item-background);
}

.dp-list-item-selected {
  background-color: var(--theme-selected-item-background);
}

.dp-list-item-label {
  flex-grow: 1;
  min-width: 0;
  font-size: 13;
  color: var(--theme-primary-text);
}

.dp-list-item-sub {
  font-size: 11;
  color: var(--theme-secondary-text);
  flex-shrink: 0;
}

.dp-section-badge {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  width: 22;
  height: 22;
  border-radius: 4;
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
  overflow: hidden;
  background-color: var(--theme-album-cover-background);
  flex-shrink: 0;
}

.dp-artist-avatar-square {
  border-radius: 4;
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
  gap: 5;
  border-radius: 6;
  background-color: transparent;
}

.dp-album-card:hover {
  background-color: var(--theme-hovered-item-background);
}

.dp-album-card-selected {
  background-color: var(--theme-selected-item-background);
}

.dp-album-cover {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 4;
  overflow: hidden;
  background-color: var(--theme-album-cover-background);
  flex-shrink: 0;
}

.dp-album-cover-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.dp-album-year-badge {
  position: absolute;
  bottom: 4;
  right: 4;
  padding: 1 5;
  border-radius: 3;
  background-color: rgba(0, 0, 0, 0.72);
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
}

.dp-album-title {
  font-size: 12;
  font-weight: 600;
  color: var(--theme-primary-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dp-album-artist {
  font-size: 11;
  color: var(--theme-secondary-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dp-album-year {
  font-size: 10;
  color: var(--theme-secondary-text);
}

/* Selected Album Detail Header */
.dp-album-detail-header {
  display: flex;
  flex-direction: row;
  align-items: center;
  flex-shrink: 0;
  gap: 12;
  padding: 8 6 12 6;
  margin-bottom: 6;
  border-bottom-width: 1;
  border-bottom-color: var(--theme-settings-separators);
}

.dp-album-detail-cover {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 72;
  height: 72;
  border-radius: 6;
  overflow: hidden;
  background-color: var(--theme-album-cover-background);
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
  color: var(--theme-primary-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dp-album-detail-artist {
  font-size: 12;
  color: var(--theme-secondary-text);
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
  padding: 0 6;
  gap: 6;
  border-radius: 4;
  overflow: hidden;
  background-color: transparent;
}

.dp-track-row:hover {
  background-color: var(--theme-hovered-item-background);
}

.dp-track-row-selected {
  background-color: var(--theme-selected-item-background);
}

.dp-track-num {
  width: 20;
  flex-shrink: 0;
  font-size: 11;
  color: var(--theme-secondary-text);
  text-align: right;
}

.dp-track-indicator-slot {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20;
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
  color: var(--theme-primary-text);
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
  color: var(--theme-secondary-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dp-track-duration {
  width: 38;
  flex-shrink: 0;
  font-size: 11;
  color: var(--theme-secondary-text);
  text-align: right;
}

/* Multi-column Tracks Table */
.dp-tracks-table-header {
  display: flex;
  flex-direction: row;
  align-items: center;
  flex-shrink: 0;
  height: 30;
  padding: 0 8;
  gap: 8;
  border-bottom-width: 1;
  border-bottom-color: var(--theme-settings-separators);
}

.dp-tracks-col-header {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 4;
  height: 28;
  background-color: transparent;
}

.dp-tracks-col-header:hover {
  background-color: var(--theme-hovered-item-background);
}

.dp-tracks-col-header-text {
  font-size: 12;
  font-weight: 600;
  color: var(--theme-secondary-text);
}

.dp-tracks-col-header-active {
  color: var(--theme-accent-color);
}

.dp-tracks-col-flex {
  flex-grow: 1;
  flex-basis: 0;
  min-width: 90;
}

.dp-tracks-col-title {
  flex-grow: 2;
  flex-basis: 0;
  min-width: 140;
}

.dp-tracks-col-fixed-sm {
  width: 56;
  flex-shrink: 0;
}

.dp-tracks-col-fixed-md {
  width: 72;
  flex-shrink: 0;
}

.dp-tracks-col-rating {
  width: 92;
  flex-shrink: 0;
}

.dp-tracks-col-love {
  width: 36;
  flex-shrink: 0;
}

.dp-tracks-col-date {
  width: 126;
  flex-shrink: 0;
}

.dp-tracks-cell-text {
  font-size: 12;
  color: var(--theme-primary-text);
}

.dp-tracks-cell-muted {
  font-size: 12;
  color: var(--theme-secondary-text);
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
  height: 28;
  padding: 0 8;
  border-radius: 4;
  background-color: var(--theme-search-box);
  color: var(--theme-search-box-text);
  font-size: 12;
}

.dp-playlist-badge {
  position: absolute;
  top: 4;
  left: 4;
  padding: 2 5;
  border-radius: 3;
  background-color: var(--theme-accent-color);
}

.dp-playlist-badge-text {
  font-size: 10;
  font-weight: 700;
  color: var(--theme-primary-button-text);
}

.dp-folder-picker-bar {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  padding: 6 8;
  margin-bottom: 6;
  border-radius: 4;
  background-color: var(--theme-search-box);
  gap: 6;
}

.dp-folder-breadcrumb {
  font-size: 11;
  color: var(--theme-secondary-text);
  margin-bottom: 6;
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
  gap: 10;
  padding: 20;
}

.dp-empty-pane-text {
  font-size: 13;
  color: var(--theme-secondary-text);
}
`;
