import { describe, expect, it } from 'vitest';
import { DYAD_DARK_THEME, DYAD_PLACEHOLDER_ALBUMS, formatDuration } from './index';

describe('@dyad/core', () => {
  it('formats track durations cleanly', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(243.9)).toBe('4:03');
    expect(formatDuration(-10)).toBe('0:00');
  });

  it('exposes the Dyad obsidian dark theme palette and placeholder albums', () => {
    expect(DYAD_DARK_THEME.mode).toBe('dark');
    expect(DYAD_DARK_THEME.primary).toBe('#7c3aed');
    expect(DYAD_DARK_THEME.secondary).toBe('#06b6d4');
    expect(DYAD_DARK_THEME.accent).toBe('#6366f1');
    expect(DYAD_DARK_THEME.backgroundPrimary).toBe('#101218');
    expect(DYAD_PLACEHOLDER_ALBUMS.length).toBe(6);
  });
});
