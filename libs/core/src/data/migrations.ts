export interface DatabaseMigration {
  readonly id: number;
  readonly name: string;
  readonly statements: readonly string[];
}

/**
 * Exact 14 SQLite migrations from upstream Dyad 3.0.13 (src/app/data/migrations/migration1..14.ts).
 * Preserves 100% schema & PRAGMA user_version = 14 compatibility with existing Dyad.db files.
 */
export const DATABASE_MIGRATIONS: readonly DatabaseMigration[] = [
  {
    id: 1,
    name: 'Migration1',
    statements: [
      `CREATE TABLE Folder (
        FolderID            INTEGER PRIMARY KEY AUTOINCREMENT,
        Path                TEXT,
        SafePath            TEXT,
        ShowInCollection    INTEGER);`,
      `CREATE TABLE Track (
        TrackID                     INTEGER,
        Artists                     TEXT,
        Genres                      TEXT,
        AlbumTitle                  TEXT,
        AlbumArtists                TEXT,
        AlbumKey                    TEXT,
        Path                        TEXT,
        SafePath                    TEXT,
        FileName                    TEXT,
        MimeType                    TEXT,
        FileSize                    INTEGER,
        BitRate                     INTEGER,
        SampleRate                  INTEGER,
        TrackTitle                  TEXT,
        TrackNumber                 INTEGER,
        TrackCount                  INTEGER,
        DiscNumber                  INTEGER,
        DiscCount                   INTEGER,
        Duration                    INTEGER,
        Year                        INTEGER,
        HasLyrics                   INTEGER,
        DateAdded                   INTEGER,
        DateFileCreated             INTEGER,
        DateLastSynced              INTEGER,
        DateFileModified            INTEGER,
        NeedsIndexing               INTEGER,
        NeedsAlbumArtworkIndexing   INTEGER,
        IndexingSuccess             INTEGER,
        IndexingFailureReason       TEXT,
        Rating                      INTEGER,
        Love                        INTEGER,
        PlayCount                   INTEGER,
        SkipCount                   INTEGER,
        DateLastPlayed              INTEGER,
        PRIMARY KEY(TrackID));`,
      'CREATE INDEX TrackPathIndex ON Track(Path);',
      'CREATE INDEX TrackSafePathIndex ON Track(SafePath);',
      `CREATE TABLE AlbumArtwork (
        AlbumArtworkID      INTEGER,
        AlbumKey            TEXT,
        ArtworkID           TEXT,
        PRIMARY KEY(AlbumArtworkID));`,
      `CREATE TABLE FolderTrack (
        FolderTrackID      INTEGER PRIMARY KEY AUTOINCREMENT,
        FolderID           INTEGER,
        TrackID            INTEGER);`,
      `CREATE TABLE RemovedTrack (
        TrackID             INTEGER,
        Path                TEXT,
        SafePath            TEXT,
        DateRemoved         INTEGER,
        PRIMARY KEY(TrackID));`,
      `CREATE TABLE QueuedTrack (
        QueuedTrackID       INTEGER,
        Path                TEXT,
        SafePath            TEXT,
        IsPlaying           INTEGER,
        ProgressSeconds     INTEGER,
        OrderID             INTEGER,
        PRIMARY KEY(QueuedTrackID));`,
      `CREATE TABLE TrackStatistic (
        TrackStatisticID    INTEGER PRIMARY KEY AUTOINCREMENT,
        Path                TEXT,
        SafePath            TEXT,
        Rating              INTEGER,
        Love                INTEGER,
        PlayCount           INTEGER,
        SkipCount           INTEGER,
        DateLastPlayed      INTEGER);`,
      'CREATE INDEX TrackStatisticSafePathIndex ON TrackStatistic(SafePath);',
    ],
  },
  {
    id: 2,
    name: 'Migration2',
    statements: ['UPDATE Track SET NeedsAlbumArtworkIndexing=1;'],
  },
  {
    id: 3,
    name: 'Migration3',
    statements: ['UPDATE Track SET NeedsAlbumArtworkIndexing=1;'],
  },
  {
    id: 4,
    name: 'Migration4',
    statements: [
      'ALTER TABLE Track ADD AlbumKey2 TEXT;',
      'ALTER TABLE Track ADD AlbumKey3 TEXT;',
    ],
  },
  {
    id: 5,
    name: 'Migration5',
    statements: ['UPDATE Track SET NeedsIndexing=1;'],
  },
  {
    id: 6,
    name: 'Migration6',
    statements: ['UPDATE Track SET NeedsIndexing=1;'],
  },
  {
    id: 7,
    name: 'Migration7',
    statements: ['UPDATE Track SET NeedsIndexing=1;'],
  },
  {
    id: 8,
    name: 'Migration8',
    statements: [
      'ALTER TABLE Track ADD COLUMN NewRating INT;',
      'UPDATE Track SET NewRating = Rating*2;',
    ],
  },
  {
    id: 9,
    name: 'Migration9',
    statements: [
      'ALTER TABLE Track ADD COLUMN Composers TEXT;',
      'ALTER TABLE Track ADD COLUMN Conductor TEXT;',
      'ALTER TABLE Track ADD COLUMN BeatsPerMinute INT;',
      'UPDATE Track SET NeedsIndexing=1;',
    ],
  },
  {
    id: 10,
    name: 'Migration10',
    statements: [
      'ALTER TABLE Track ADD COLUMN ReplayGainTrackGain REAL;',
      'ALTER TABLE Track ADD COLUMN ReplayGainTrackPeak REAL;',
      'ALTER TABLE Track ADD COLUMN ReplayGainAlbumGain REAL;',
      'ALTER TABLE Track ADD COLUMN ReplayGainAlbumPeak REAL;',
    ],
  },
  {
    id: 11,
    name: 'Migration11',
    statements: ['ALTER TABLE AlbumArtwork ADD COLUMN IsManuallySet INTEGER DEFAULT 0;'],
  },
  {
    id: 12,
    name: 'Migration12',
    statements: [
      `CREATE TABLE ArtistArtwork (
        ArtistArtworkID     INTEGER,
        Artist              TEXT,
        ArtworkID           TEXT,
        PRIMARY KEY(ArtistArtworkID));`,
      'ALTER TABLE Track ADD ArtistsKey TEXT;',
    ],
  },
  {
    id: 13,
    name: 'Migration13',
    statements: ['ALTER TABLE ArtistArtwork ADD COLUMN IsManuallySet INTEGER DEFAULT 0;'],
  },
  {
    id: 14,
    name: 'Migration14',
    statements: [
      'CREATE TABLE PlaylistSession (PlaylistPath TEXT PRIMARY KEY, LoopMode INTEGER, IsShuffled INTEGER);',
      'CREATE TABLE PlaylistSessionTrack (PlaylistPath TEXT, Path TEXT, OrderID INTEGER, IsPlayed INTEGER, FOREIGN KEY (PlaylistPath) REFERENCES PlaylistSession(PlaylistPath) ON DELETE CASCADE);',
      'CREATE INDEX PlaylistSessionTrackPlaylistPathIndex ON PlaylistSessionTrack(PlaylistPath);',
    ],
  },
];

export const LATEST_DATABASE_VERSION = 14;
