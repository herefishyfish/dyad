import { describe, expect, it } from 'vitest';
import { DYAD_SHELL_NAV_ITEMS } from './shell-nav';

describe('@dyad/ui', () => {
  it('defines the six primary Dyad collection navigation items', () => {
    expect(DYAD_SHELL_NAV_ITEMS.map((item) => item.id)).toEqual([
      'artists',
      'genres',
      'albums',
      'tracks',
      'playlists',
      'folders',
    ]);
  });
});
