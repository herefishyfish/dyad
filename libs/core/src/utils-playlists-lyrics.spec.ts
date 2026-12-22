import { describe, expect, it } from 'vitest';
import {
  ArtistSplitter,
  DatabaseMigrator,
  FormatHelper,
  InMemoryDatabase,
  InMemoryFileSystem,
  InMemorySettingsStore,
  LyricsParser,
  LyricsService,
  LyricsSourceType,
  MockMetadataService,
  MockSystemIntegration,
  PlaylistService,
  RatingConverter,
  ReplayGainCalculator,
  SearchHelper,
  SettingsService,
  SmartPlaylistParser,
  SmartPlaylistQueryBuilder,
  SortHelper,
  TrackModel,
  TrackRepository,
  UpdateService,
} from './index';

function makeTrack(overrides: Partial<TrackModel> = {}): TrackModel {
  return {
    id: 1,
    path: '/Music/Track.flac',
    fileName: 'Track.flac',
    title: 'Track',
    rawTitle: 'Track',
    artists: ['Artist'],
    rawFirstArtist: 'Artist',
    albumTitle: 'Album',
    rawAlbumTitle: 'Album',
    albumArtists: ['Artist'],
    albumKey: ';Album;;Artist;',
    albumKey2: ';Album;',
    albumKey3: ';/Music;',
    genres: ['Rock'],
    composers: [],
    conductor: '',
    durationInMilliseconds: 200000,
    durationInSeconds: 200,
    fileSizeInBytes: 1000,
    bitRate: 320,
    sampleRate: 44100,
    trackNumber: 1,
    trackCount: 10,
    discNumber: 1,
    discCount: 1,
    year: 2024,
    beatsPerMinute: 120,
    rating: 0,
    love: 0,
    playCount: 0,
    skipCount: 0,
    dateAdded: 0,
    dateFileCreated: 0,
    dateLastPlayed: 0,
    replayGainTrackGain: 0,
    replayGainTrackPeak: 0,
    replayGainAlbumGain: 0,
    replayGainAlbumPeak: 0,
    hasLyrics: false,
    ...overrides,
  };
}

describe('Utils, SmartPlaylists, Lyrics & Online helpers', () => {
  it('computes ReplayGain with fallback, preamp, clipping cap, and logarithmic volume', () => {
    const track = makeTrack({
      replayGainTrackGain: 6,
      replayGainTrackPeak: 0.8,
      replayGainAlbumGain: -3,
      replayGainAlbumPeak: 0.9,
    });

    const capped = ReplayGainCalculator.compute(track, {
      enabled: true,
      mode: 'track',
      preAmpDb: 2,
      preventClipping: true,
    });
    expect(capped.reason).toBe('applied-with-clipping-cap');
    expect(capped.multiplier).toBeCloseTo(1 / 0.8, 5);

    const albumMode = ReplayGainCalculator.compute(track, {
      enabled: true,
      mode: 'album',
      preAmpDb: 0,
      preventClipping: true,
    });
    expect(albumMode.reason).toBe('applied');
    expect(albumMode.multiplier).toBeCloseTo(Math.pow(10, -3 / 20), 5);

    // Fallback when track RG missing
    const albumOnly = makeTrack({ replayGainAlbumGain: -4, replayGainAlbumPeak: 0.95 });
    const fallback = ReplayGainCalculator.compute(albumOnly, {
      enabled: true,
      mode: 'track',
      preAmpDb: 0,
      preventClipping: true,
    });
    expect(fallback.reason).toBe('applied-fallback');

    // Logarithmic volume
    expect(ReplayGainCalculator.linearToLogarithmicVolume(0)).toBe(0);
    expect(ReplayGainCalculator.linearToLogarithmicVolume(1)).toBe(1);
    expect(ReplayGainCalculator.linearToLogarithmicVolume(0.5)).toBeCloseTo(9 / 99, 5);
  });

  it('splits artists with separators, respects exceptions, and strips sort prefixes', () => {
    const split = ArtistSplitter.splitArtists(
      ['Daft Punk feat. Pharrell Williams', 'Simon & Garfunkel', 'A ft. B'],
      '[feat.][ft.][&]',
      '[Simon & Garfunkel]'
    );
    expect(split).toEqual(['Daft Punk', 'Pharrell Williams', 'Simon & Garfunkel', 'A', 'B']);

    expect(SortHelper.stripSortPrefix('The Beatles', '[the][a][an]')).toBe('Beatles');
    expect(SortHelper.stripSortPrefix('A Tribe Called Quest', '[the][a]')).toBe('Tribe Called Quest');
    expect(SearchHelper.matches('Sigur Rós - Ágætis byrjun', 'sigur ros agaetis')).toBe(true);

    // RatingConverter roundtrip
    for (let stars = 0; stars <= 10; stars++) {
      expect(RatingConverter.popMToStarRating(RatingConverter.starToPopMRating(stars))).toBe(stars);
    }

    expect(FormatHelper.formatTrackDuration(3661)).toBe('1:01:01');
    expect(FormatHelper.formatFileSize(1536)).toBe('1.5 KB');
  });

  it('parses & serializes .dspl smart playlists and generates accent-insensitive SQL', async () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<smartplaylist>
  <name>Top Café Tracks</name>
  <match>all</match>
  <limit type="songs">25</limit>
  <rule field="artist" operator="is">Beyoncé</rule>
  <rule field="rating" operator="greaterthan">6</rule>
</smartplaylist>`;

    const def = SmartPlaylistParser.parseXml(xml);
    expect(def.name).toBe('Top Café Tracks');
    expect(def.match).toBe('all');
    expect(def.limitValue).toBe(25);
    expect(def.rules).toHaveLength(2);

    const roundTrip = SmartPlaylistParser.parseXml(SmartPlaylistParser.serializeXml(def));
    expect(roundTrip).toEqual(def);

    const where = SmartPlaylistQueryBuilder.buildWhereClause(def);
    expect(where).toContain("LIKE '%;beyonce;%'");
    expect(where).toContain('t.NewRating > 6');
    expect(where).toContain('LIMIT 25');

    // M3U8 write & decode
    const fs = new InMemoryFileSystem();
    const system = new MockSystemIntegration();
    fs.ensureDir('/Music');
    const db = new InMemoryDatabase();
    new DatabaseMigrator(db).migrate();
    const playlistService = new PlaylistService(fs, system, new TrackRepository(db));
    const pl = await playlistService.createStaticPlaylistAsync('/Music/Dyad/Playlists', 'Road Trip', [
      '/Music/a.mp3',
      'b.mp3',
    ]);
    const decoded = await playlistService.decodeM3uTrackPathsAsync(pl.path);
    expect(decoded).toEqual(['/Music/a.mp3', '/Music/Dyad/Playlists/b.mp3']);
  });

  it('parses LRC and SRT synced lyrics and caches online lyrics with SHA-256 keys', async () => {
    const lrc = `[00:12.50][00:45.00]Chorus line\n[00:05.00]Intro line`;
    const lrcLines = LyricsParser.parseLrc(lrc);
    expect(lrcLines).toHaveLength(3);
    expect(lrcLines[0].text).toBe('Intro line');
    expect(LyricsParser.getActiveLineIndex(lrcLines, 13)).toBe(1);

    const srt = `1\n00:00:01,500 --> 00:00:04,000\nHello world\n\n2\n00:00:05,000 --> 00:00:08,000\n<i>Second line</i>`;
    const srtLines = LyricsParser.parseSrt(srt);
    expect(srtLines).toHaveLength(2);
    expect(srtLines[0].startTimeSeconds).toBeCloseTo(1.5, 3);
    expect(srtLines[1].text).toBe('Second line');

    const fs = new InMemoryFileSystem();
    const system = new MockSystemIntegration();
    fs.ensureDir('/Music');
    const meta = new MockMetadataService();
    const settings = new SettingsService(new InMemorySettingsStore({ showRichLyrics: true, downloadLyricsOnline: true }));

    fs.writeText('/Music/Track.lrc', '[00:02.00]Local synced line');
    const lyricsService = new LyricsService(settings, fs, meta, system, undefined, async () => ({
      ok: true,
      status: 200,
      text: async () => '',
      json: async () => ({ plainLyrics: 'Online lyric text' }),
    }));

    const local = await lyricsService.getLyricsAsync(makeTrack());
    expect(local.sourceType).toBe(LyricsSourceType.Lrc);
    expect(local.syncedLines[0].text).toBe('Local synced line');

    // Online fetch + cache hit
    const remoteTrack = makeTrack({ path: '/Music/Remote.mp3', rawTitle: 'Remote', rawFirstArtist: 'Singer' });
    const online = await lyricsService.getLyricsAsync(remoteTrack);
    expect(online.sourceName).toBe('LRCLIB');
    expect(online.plainText).toBe('Online lyric text');

    const cached = await lyricsService.readCachedLyricsAsync(remoteTrack);
    expect(cached?.plainText).toBe('Online lyric text');

    // UpdateService semver comparison
    expect(UpdateService.compareVersions('3.1.0', '3.0.13')).toBe(1);
    expect(UpdateService.compareVersions('3.0.13', '3.0.13')).toBe(0);
  });
});
