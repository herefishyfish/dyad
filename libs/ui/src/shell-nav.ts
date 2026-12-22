export interface ShellNavItem {
  id: 'artists' | 'genres' | 'albums' | 'tracks' | 'playlists' | 'folders';
  label: string;
}

export const DYAD_SHELL_NAV_ITEMS: readonly ShellNavItem[] = [
  { id: 'artists', label: 'Artists' },
  { id: 'genres', label: 'Genres' },
  { id: 'albums', label: 'Albums' },
  { id: 'tracks', label: 'Tracks' },
  { id: 'playlists', label: 'Playlists' },
  { id: 'folders', label: 'Folders' },
];
