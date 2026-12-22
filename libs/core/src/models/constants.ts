import { AudioVisualizerStyle, EqualizerPreset, ExternalComponentInfo, LanguageInfo } from './domain.models';

export const APP_INFO = {
  name: 'Dyad',
  version: '0.1.0',
  copyright: 'Copyright © 2026 Dylan and Dyad Contributors',
  license: 'MIT',
  repositoryUrl: 'https://github.com/herefishyfish/dyad',
  releasesApiUrl: 'https://api.github.com/repos/herefishyfish/dyad/releases',
  websiteUrl: 'https://github.com/herefishyfish/dyad',
  aumid: 'app.dyad.audio',
} as const;

export const DYAD_CONSTANTS = {
  logFileName: 'Dyad.log',
  databaseFileName: 'Dyad.db',
  settingsFileName: 'config.json',
  columnValueDelimiter: ';',
  titlebarHeightPx: 46,
  fullPlayerDefaultWidth: 1000,
  fullPlayerDefaultHeight: 650,
  fullPlayerMinWidth: 700,
  fullPlayerMinHeight: 500,
  coverPlayerWidth: 350,
  coverPlayerHeight: 430,
  albumSizeInPixels: 124,
  itemMarginInPixels: 8,
  searchDelayMilliseconds: 500,
  playlistsSaveDelayMilliseconds: 1000,
  cachedArtworkMaximumSize: 360,
  cachedArtworkJpegQuality: 80,
  fontSizes: [12, 13, 14, 15] as readonly number[],
  visualizerStyles: ['flames', 'lines', 'bars'] as readonly AudioVisualizerStyle[],
  visualizerFrameRates: [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60] as readonly number[],
  unknownArtistKey: 'unknown-artist',
  unknownGenreKey: 'unknown-genre',
  unknownTitleKey: 'unknown-title',
} as const;

export const FILE_FORMATS = {
  audioExtensions: ['.mp3', '.mp4', '.flac', '.ogg', '.m4a', '.opus', '.wav', '.aiff', '.aac', '.wma'] as readonly string[],
  upstreamAudioExtensions: ['.mp3', '.mp4', '.flac', '.ogg', '.m4a', '.opus', '.wav'] as readonly string[],
  playlistExtensions: ['.m3u', '.m3u8', '.dspl'] as readonly string[],
  playlistImageExtensions: ['.png', '.jpg', '.jpeg'] as readonly string[],
  m3u: '.m3u',
  m3u8: '.m3u8',
  dspl: '.dspl',
} as const;

export const EXTERNAL_COVER_ART_PATTERNS: readonly string[] = [
  'front.png',
  'front.jpg',
  'front.jpeg',
  'cover.png',
  'cover.jpg',
  'cover.jpeg',
  'folder.png',
  'folder.jpg',
  'folder.jpeg',
  'albumart.png',
  'albumart.jpg',
  'albumart.jpeg',
  '%filename%.png',
  '%filename%.jpg',
  '%filename%.jpeg',
];

export const ALPHABETICAL_HEADERS: readonly string[] = [
  '#', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l',
  'm', 'n', 'o', 'p', 'q', 'r', 's', 't', 'u', 'v', 'w', 'x', 'y', 'z',
];

export const EQUALIZER_FREQUENCIES: readonly number[] = [
  32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000,
];

export const EQUALIZER_MANUAL_PRESET = 'manual';

export const EQUALIZER_PRESETS: readonly EqualizerPreset[] = [
  { id: 'flat', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { id: 'acoustic', gains: [5, 5, 4, 1, 2, 2, 4, 4, 3, 2] },
  { id: 'bass-boost', gains: [7, 6, 5, 3, 1, 0, 0, 0, 0, 0] },
  { id: 'bass-reducer', gains: [-7, -6, -5, -3, -1, 0, 0, 0, 0, 0] },
  { id: 'classical', gains: [5, 4, 3, 2, -1, -1, 0, 2, 3, 4] },
  { id: 'dance', gains: [4, 7, 5, 0, 2, 3, 5, 4, 3, 0] },
  { id: 'electronic', gains: [5, 4, 1, 0, -2, 2, 1, 1, 4, 5] },
  { id: 'hip-hop', gains: [6, 5, 2, 3, -1, -1, 1, 0, 2, 3] },
  { id: 'jazz', gains: [4, 3, 1, 2, -1, -1, 0, 1, 3, 4] },
  { id: 'pop', gains: [-1, 0, 2, 4, 5, 4, 2, 0, -1, -1] },
  { id: 'rock', gains: [6, 5, 3, 1, -1, -1, 1, 3, 4, 5] },
  { id: 'treble-boost', gains: [0, 0, 0, 0, 0, 1, 3, 5, 6, 7] },
  { id: 'treble-reducer', gains: [0, 0, 0, 0, 0, -1, -3, -5, -6, -7] },
  { id: 'vocal', gains: [-2, -3, -2, 2, 5, 5, 4, 3, 0, -2] },
];

export const BUNDLED_LANGUAGES: readonly LanguageInfo[] = [
  { code: 'de', englishName: 'German', localizedName: 'Deutsch', showEnglishName: true },
  { code: 'en', englishName: 'English', localizedName: 'English', showEnglishName: false },
  { code: 'es', englishName: 'Spanish', localizedName: 'Español', showEnglishName: true },
  { code: 'fr', englishName: 'French', localizedName: 'Français', showEnglishName: true },
  { code: 'ja', englishName: 'Japanese', localizedName: '日本語', showEnglishName: true },
  { code: 'zh-CN', englishName: 'Chinese (Simplified)', localizedName: '简体中文', showEnglishName: true },
];

export const EXTERNAL_COMPONENTS: readonly ExternalComponentInfo[] = [
  { name: 'Angular', description: 'Modern TypeScript UI framework.', url: 'https://angular.dev/', licenseUrl: 'https://github.com/angular/angular/blob/main/LICENSE' },
  { name: 'NativeScript', description: 'Open-source framework for native desktop and mobile apps.', url: 'https://nativescript.org/', licenseUrl: 'https://github.com/NativeScript/NativeScript/blob/main/LICENSE' },
  { name: 'MasonKit', description: 'High-performance CSS Flexbox & Grid layout engine for NativeScript.', url: 'https://github.com/triniwiz/nativescript-mason', licenseUrl: 'https://github.com/triniwiz/nativescript-mason/blob/main/LICENSE' },
  { name: 'Symphonia', description: 'Pure Rust audio decoding and demuxing library.', url: 'https://github.com/pdeljanov/Symphonia', licenseUrl: 'https://github.com/pdeljanov/Symphonia/blob/master/LICENSE' },
  { name: 'cpal', description: 'Cross-platform audio I/O library in Rust.', url: 'https://github.com/RustAudio/cpal', licenseUrl: 'https://github.com/RustAudio/cpal/blob/master/LICENSE' },
  { name: 'rusqlite', description: 'Ergonomic Rust wrapper for SQLite.', url: 'https://github.com/rusqlite/rusqlite', licenseUrl: 'https://github.com/rusqlite/rusqlite/blob/master/LICENSE' },
  { name: 'lofty', description: 'Audio metadata reading and writing in Rust.', url: 'https://github.com/Serial-ATA/lofty-rs', licenseUrl: 'https://github.com/Serial-ATA/lofty-rs/blob/main/LICENSE-MIT' },
  { name: 'Icons8 Line Awesome', description: 'Modern line icon font.', url: 'https://github.com/icons8/line-awesome', licenseUrl: 'https://github.com/icons8/line-awesome/blob/master/LICENSE.md' },
  { name: 'Font Awesome Free', description: 'Icon library and toolkit.', url: 'https://github.com/FortAwesome/Font-Awesome', licenseUrl: 'https://github.com/FortAwesome/Font-Awesome/blob/6.x/LICENSE.txt' },
  { name: 'Open Sans', description: 'Humanist sans-serif typeface (Apache-2.0).', url: 'https://fonts.google.com/specimen/Open+Sans', licenseUrl: 'https://www.apache.org/licenses/LICENSE-2.0' },
];
