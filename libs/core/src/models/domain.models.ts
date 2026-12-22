export enum LoopMode {
  None = 1,
  All = 2,
  One = 3,
}

export enum ArtistType {
  TrackArtists = 1,
  AlbumArtists = 2,
  AllArtists = 3,
}

export enum LyricsSourceType {
  None = 1,
  Embedded = 2,
  Lrc = 3,
  Srt = 4,
  Online = 5,
}

export type CollectionTab = 'artists' | 'genres' | 'albums' | 'tracks' | 'playlists' | 'folders';
export type NowPlayingTab = 'nothing-playing' | 'showcase' | 'lyrics' | 'artist-info';
export type PlayerType = 'full' | 'cover';
export type AudioVisualizerStyle = 'flames' | 'lines' | 'bars';
export type ReplayGainMode = 'track' | 'album';
export type TrackOrder =
  | 'byTrackTitleAscending'
  | 'byTrackTitleDescending'
  | 'byAlbum'
  | 'byRating'
  | 'none';
export type AlbumOrder =
  | 'byAlbumTitleAscending'
  | 'byAlbumTitleDescending'
  | 'byDateAdded'
  | 'byDateCreated'
  | 'byAlbumArtist'
  | 'byYearAscending'
  | 'byYearDescending'
  | 'byLastPlayed'
  | 'random';
export type ArtistOrder = 'byArtistAscending' | 'byArtistDescending';
export type GenreOrder = 'byGenreAscending' | 'byGenreDescending';
export type PlaylistOrder = 'byPlaylistNameAscending' | 'byPlaylistNameDescending';

export type TrackColumnKey =
  | 'rating'
  | 'love'
  | 'artists'
  | 'album'
  | 'genres'
  | 'duration'
  | 'number'
  | 'year'
  | 'playCount'
  | 'skipCount'
  | 'dateLastPlayed'
  | 'dateAdded';

export interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  isMaximized: boolean;
}

export interface Folder {
  folderId: number;
  path: string;
  safePath: string;
  showInCollection: number; // 0 | 1
}

export interface FolderTrack {
  folderTrackId: number;
  folderId: number;
  trackId: number;
}

export interface RemovedTrack {
  trackId: number;
  path: string;
  safePath: string;
  dateRemoved: number;
}

export interface QueuedTrack {
  queuedTrackId: number;
  path: string;
  safePath: string;
  isPlaying: number; // 0 | 1
  progressSeconds: number;
  orderId: number;
}

export interface TrackStatistic {
  trackStatisticId: number;
  path: string;
  safePath: string;
  rating: number;
  love: number;
  playCount: number;
  skipCount: number;
  dateLastPlayed: number;
}

export interface AlbumArtwork {
  albumArtworkId: number;
  albumKey: string;
  artworkId: string;
  isManuallySet: number; // 0 | 1
}

export interface ArtistArtwork {
  artistArtworkId: number;
  artist: string;
  artworkId: string;
  isManuallySet: number; // 0 | 1
}

export interface PlaylistSession {
  playlistPath: string;
  loopMode: number;
  isShuffled: number; // 0 | 1
}

export interface PlaylistSessionTrack {
  playlistPath: string;
  path: string;
  orderId: number;
  isPlayed: number; // 0 | 1
}

export interface Track {
  trackId: number;
  artists: string;
  genres: string;
  albumTitle: string;
  albumArtists: string;
  albumKey: string;
  albumKey2: string;
  albumKey3: string;
  artistsKey: string;
  path: string;
  safePath: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  bitRate: number;
  sampleRate: number;
  trackTitle: string;
  trackNumber: number;
  trackCount: number;
  discNumber: number;
  discCount: number;
  duration: number; // milliseconds
  year: number;
  hasLyrics: number;
  dateAdded: number;
  dateFileCreated: number;
  dateLastSynced: number;
  dateFileModified: number;
  needsIndexing: number;
  needsAlbumArtworkIndexing: number;
  indexingSuccess: number;
  indexingFailureReason: string;
  rating: number; // legacy 0..5
  newRating: number; // half-star 0..10
  love: number; // -1 | 0 | 1
  playCount: number;
  skipCount: number;
  dateLastPlayed: number;
  composers: string;
  conductor: string;
  beatsPerMinute: number;
  replayGainTrackGain: number;
  replayGainTrackPeak: number;
  replayGainAlbumGain: number;
  replayGainAlbumPeak: number;
}

export interface TrackModel {
  id: number;
  path: string;
  fileName: string;
  title: string;
  rawTitle: string;
  artists: string[];
  rawFirstArtist: string;
  albumTitle: string;
  rawAlbumTitle: string;
  albumArtists: string[];
  albumKey: string;
  albumKey2: string;
  albumKey3: string;
  genres: string[];
  composers: string[];
  conductor: string;
  durationInMilliseconds: number;
  durationInSeconds: number;
  fileSizeInBytes: number;
  bitRate: number;
  sampleRate: number;
  trackNumber: number;
  trackCount: number;
  discNumber: number;
  discCount: number;
  year: number;
  beatsPerMinute: number;
  rating: number; // 0..10
  love: number; // -1 | 0 | 1
  playCount: number;
  skipCount: number;
  dateAdded: number;
  dateFileCreated: number;
  dateLastPlayed: number;
  replayGainTrackGain: number;
  replayGainTrackPeak: number;
  replayGainAlbumGain: number;
  replayGainAlbumPeak: number;
  hasLyrics: boolean;
  artworkId?: string;
}

export interface Album {
  albumKey: string;
  albumTitle: string;
  albumArtists: string[];
  artists: string[];
  year: number;
  artworkId: string;
  dateAdded: number;
  dateFileCreated: number;
  dateLastPlayed: number;
  playCount: number;
  trackCount: number;
}

export interface Artist {
  name: string;
  displayName: string;
  artworkId?: string;
  isPinned: boolean;
  trackCount?: number;
}

export interface Genre {
  name: string;
  displayName: string;
  trackCount?: number;
}

export interface PlaylistFolder {
  name: string;
  path: string;
  isModifiable: boolean;
  isDefault: boolean;
}

export interface Playlist {
  name: string;
  folderName: string;
  path: string;
  imagePath: string;
  isSmartPlaylist: boolean;
  isDefault: boolean;
}

export type SmartPlaylistOperator =
  | 'is'
  | 'isnot'
  | 'contains'
  | 'doesnotcontain'
  | 'greaterthan'
  | 'lessthan';

export type SmartPlaylistField =
  | 'artist'
  | 'albumartist'
  | 'genre'
  | 'title'
  | 'albumtitle'
  | 'bitrate'
  | 'tracknumber'
  | 'trackcount'
  | 'discnumber'
  | 'disccount'
  | 'year'
  | 'bpm'
  | 'rating'
  | 'love'
  | 'playcount'
  | 'skipcount';

export interface SmartPlaylistRule {
  field: SmartPlaylistField | string;
  operator: SmartPlaylistOperator | string;
  value: string;
}

export interface SmartPlaylistDefinition {
  name: string;
  match: 'all' | 'any';
  limitType?: 'songs' | string;
  limitValue?: number;
  rules: SmartPlaylistRule[];
}

export interface SyncedLyricLine {
  startTimeSeconds: number;
  endTimeSeconds?: number;
  text: string;
}

export interface LyricsModel {
  trackPath: string;
  sourceName: string;
  sourceType: LyricsSourceType;
  plainText: string;
  syncedLines: SyncedLyricLine[];
}

export interface PlaybackProgress {
  progressSeconds: number;
  totalSeconds: number;
  progressPercent: number;
  timeRemainingSeconds: number;
}

export interface PlaybackState {
  currentTrack: TrackModel | undefined;
  isPlaying: boolean;
  canPause: boolean;
  canResume: boolean;
  volume: number;
  isMuted: boolean;
  loopMode: LoopMode;
  isShuffled: boolean;
  playbackSpeed: number;
  progress: PlaybackProgress;
  queue: TrackModel[];
}

export interface EqualizerPreset {
  id: string;
  gains: number[]; // 10 bands (32..16k Hz), -12..+12 dB
}

export interface ThemeAuthor {
  name: string;
  email: string;
}

export interface ThemeCoreColors {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
}

export interface ThemeNeutralColors {
  windowButtonIcon: string;
  hoveredItemBackground: string;
  selectedItemBackground: string;
  tabText: string;
  selectedTabText: string;
  mainBackground: string;
  headerBackground: string;
  footerBackground: string;
  sidePaneBackground: string;
  primaryText: string;
  secondaryText: string;
  sliderBackground: string;
  sliderThumbBackground: string;
  albumCoverBackground: string;
  headerSeparator: string;
  paneSeparators: string;
  settingsSeparators: string;
  contextMenuSeparators: string;
  scrollBars: string;
  searchBox: string;
  searchBoxText: string;
  searchBoxIcon: string;
  dialogBackground: string;
  primaryButtonText: string;
  secondaryButtonBackground: string;
  secondaryButtonText: string;
  tooltipText: string;
  buttonBorder: string;
  highlightForeground: string;
}

export interface ThemeOptions {
  centerAlbumInfoText: boolean;
}

export interface Theme {
  name: string;
  author: ThemeAuthor;
  coreColors: ThemeCoreColors;
  darkColors: ThemeNeutralColors;
  lightColors: ThemeNeutralColors;
  options: ThemeOptions;
  isBroken?: boolean;
}

export type NotificationSeverity = 'info' | 'success' | 'warning' | 'error';

export interface NotificationMessage {
  id: string;
  icon: string;
  message: string;
  severity: NotificationSeverity;
  animateIcon?: boolean;
  dismissible?: boolean;
  actionLabel?: string;
  actionUrl?: string;
}

export interface AudioOutputDevice {
  deviceId: string;
  label: string;
  isDefault: boolean;
}

export type IndexingPhase =
  | 'idle'
  | 'refreshing'
  | 'removing-tracks'
  | 'adding-tracks'
  | 'updating-tracks'
  | 'updating-album-artwork'
  | 'updating-artist-artwork'
  | 'done';

export interface IndexingProgress {
  phase: IndexingPhase;
  percentage: number;
  currentCount: number;
  totalCount: number;
  message?: string;
}

export interface SimilarArtist {
  name: string;
  url: string;
  imageUrl: string;
}

export interface ArtistInformation {
  name: string;
  url: string;
  imageUrl: string;
  biographySummary: string;
  biographyContent: string;
  similarArtists: SimilarArtist[];
}

export interface ReleaseInfo {
  latestVersion: string;
  isUpdateAvailable: boolean;
  isPreRelease: boolean;
  releaseUrl: string;
}

export interface LanguageInfo {
  code: string;
  englishName: string;
  localizedName: string;
  showEnglishName: boolean;
}

export interface ExternalComponentInfo {
  name: string;
  description: string;
  url: string;
  licenseUrl: string;
}
