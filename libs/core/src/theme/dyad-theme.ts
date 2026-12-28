export interface DyadThemePalette {
  name: string;
  mode: 'dark' | 'light';
  primary: string;
  secondary: string;
  accent: string;
  backgroundPrimary: string;
  backgroundSecondary: string;
  backgroundElevated: string;
  surfaceBorder: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
}

export const DYAD_DARK_THEME: DyadThemePalette = {
  name: 'Dyad',
  mode: 'dark',
  primary: '#7c3aed',
  secondary: '#06b6d4',
  accent: '#6366f1',
  backgroundPrimary: '#101218',
  backgroundSecondary: '#161822',
  backgroundElevated: '#1c202c',
  surfaceBorder: '#2a3044',
  textPrimary: '#f4f6fb',
  textSecondary: '#b4bccf',
  textMuted: '#8c95aa',
};

export const DYAD_LIGHT_THEME: DyadThemePalette = {
  name: 'Dyad',
  mode: 'light',
  primary: '#7c3aed',
  secondary: '#06b6d4',
  accent: '#6366f1',
  backgroundPrimary: '#f6f7fb',
  backgroundSecondary: '#ffffff',
  backgroundElevated: '#eef0f6',
  surfaceBorder: '#dce0ec',
  textPrimary: '#101218',
  textSecondary: '#4f5970',
  textMuted: '#64708a',
};

export const DYAD_PLACEHOLDER_ALBUMS = [
  { id: '1', title: 'Midnight Echoes', artist: 'Neon Horizon', year: '2025', tracks: 11, color: '#7c3aed' },
  { id: '2', title: 'Solar Drift', artist: 'Velvet Pulse', year: '2024', tracks: 9, color: '#06b6d4' },
  { id: '3', title: 'Glass Frequencies', artist: 'Kairo', year: '2026', tracks: 14, color: '#6366f1' },
  { id: '4', title: 'Analog Dreams', artist: 'Lumen State', year: '2023', tracks: 10, color: '#8b5cf6' },
  { id: '5', title: 'Static Bloom', artist: 'Chroma', year: '2025', tracks: 8, color: '#0ea5e9' },
  { id: '6', title: 'Afterglow Sessions', artist: 'Sora & Co.', year: '2024', tracks: 12, color: '#a855f7' },
] as const;
