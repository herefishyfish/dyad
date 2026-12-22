import { describe, expect, it } from 'vitest';
import {
  InMemorySettingsStore,
  LASTFM_API_CONFIG,
  MockAudioEngine,
  PlaybackService,
  ScrobblingService,
  SettingsService,
  TrackModel,
  generateLastFmApiSignature,
  md5Hex,
} from './index';

function makeTrack(overrides: Partial<TrackModel> = {}): TrackModel {
  return {
    id: 1,
    path: '/Music/01-Song.flac',
    fileName: '01-Song.flac',
    title: 'One More Time',
    rawTitle: 'One More Time',
    artists: ['Daft Punk'],
    rawFirstArtist: 'Daft Punk',
    albumTitle: 'Discovery',
    rawAlbumTitle: 'Discovery',
    albumArtists: ['Daft Punk'],
    albumKey: ';Discovery;;Daft Punk;',
    albumKey2: ';Discovery;',
    albumKey3: ';/Music;',
    genres: ['Electronic'],
    composers: [],
    conductor: '',
    durationInMilliseconds: 180000,
    durationInSeconds: 180,
    fileSizeInBytes: 10000,
    bitRate: 900,
    sampleRate: 44100,
    trackNumber: 1,
    trackCount: 14,
    discNumber: 1,
    discCount: 1,
    year: 2001,
    beatsPerMinute: 123,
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

describe('MD5 & Last.fm / ListenBrainz ScrobblingService', () => {
  it('computes RFC 1321 MD5 digests and Last.fm api_sig accurately', () => {
    expect(md5Hex('')).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(md5Hex('abc')).toBe('900150983cd24fb0d6963f7d28e17f72');
    expect(md5Hex('message digest')).toBe('f96b697d7cb7938d525a2f31aaf161d0');

    // Alphabetical key concatenation + method + shared secret
    const sig = generateLastFmApiSignature(
      'auth.getMobileSession',
      { username: 'alice', password: 'secret', api_key: 'KEY123' },
      'SECRET456'
    );
    expect(sig).toBe(md5Hex('api_keyKEY123methodauth.getMobileSessionpasswordsecretusernamealiceSECRET456'));
  });

  it('authenticates Last.fm auth.getMobileSession and persists session key', async () => {
    const calls: Array<{ url: string; body?: string }> = [];
    const settings = new SettingsService(
      new InMemorySettingsStore({
        lastFmApiKey: 'TEST_API_KEY',
        lastFmSharedSecret: 'TEST_SHARED_SECRET',
      })
    );
    const engine = new MockAudioEngine();
    const playback = new PlaybackService(settings, engine);

    const scrobbling = new ScrobblingService(settings, playback, undefined, async (url, init) => {
      calls.push({ url, body: init?.body });
      return {
        ok: true,
        status: 200,
        text: async () => '',
        json: async () => ({ session: { key: 'sk-live-999' } }),
      };
    });

    const result = await scrobbling.signInLastFmAsync('alice', 'hunter2');
    expect(result.success).toBe(true);
    expect(result.sessionKey).toBe('sk-live-999');
    expect(settings.get('lastFmSessionKey')).toBe('sk-live-999');
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain('method=auth.getMobileSession');

    const params = new URLSearchParams(calls[0].body);
    const expectedSig = generateLastFmApiSignature(
      'auth.getMobileSession',
      { username: 'alice', password: 'hunter2', api_key: 'TEST_API_KEY' },
      'TEST_SHARED_SECRET'
    );
    expect(params.get('api_sig')).toBe(expectedSig);

    scrobbling.signOutLastFm();
    expect(settings.get('lastFmSessionKey')).toBe('');
  });

  it('sends Now Playing on start, scrobbles both Last.fm and ListenBrainz at >=50% (tracks >30s), and sends love/unlove', async () => {
    const requests: Array<{ url: string; body: string }> = [];
    const settings = new SettingsService(
      new InMemorySettingsStore({
        lastFmApiKey: 'TEST_API_KEY',
        lastFmSharedSecret: 'TEST_SHARED_SECRET',
        enableLastFmScrobbling: true,
        lastFmSessionKey: 'sk-abc',
        enableListenbrainzScrobbling: true,
        listenbrainzToken: 'lb-tok-123',
      })
    );
    const engine = new MockAudioEngine();
    engine.durationSeconds = 180;
    const playback = new PlaybackService(settings, engine);

    const scrobbling = new ScrobblingService(settings, playback, undefined, async (url, init) => {
      requests.push({ url, body: init?.body ?? '' });
      return { ok: true, status: 200, text: async () => '', json: async () => ({ scrobbles: {} }) };
    });
    scrobbling.initialize();

    const track = makeTrack({ durationInSeconds: 180, durationInMilliseconds: 180000 });
    await playback.enqueueAndPlayTracksAsync([track]);
    await new Promise((r) => setTimeout(r, 0));

    // Both Last.fm track.updateNowPlaying and ListenBrainz playing_now fired
    expect(requests.some((r) => r.url.includes('track.updateNowPlaying'))).toBe(true);
    expect(requests.some((r) => r.url.includes('submit-listens') && r.body.includes('"playing_now"'))).toBe(true);

    // Below 50% (80s / 180s) should NOT scrobble
    requests.length = 0;
    engine.stateChangedSubject.next({ positionSeconds: 80, durationSeconds: 180, isPlaying: true, isPaused: false });
    await new Promise((r) => setTimeout(r, 0));
    expect(requests).toHaveLength(0);

    // Reaching >=50% (95s / 180s) scrobbles ONCE to both Last.fm and ListenBrainz
    engine.stateChangedSubject.next({ positionSeconds: 95, durationSeconds: 180, isPlaying: true, isPaused: false });
    await new Promise((r) => setTimeout(r, 0));
    expect(requests.some((r) => r.url.includes('track.scrobble'))).toBe(true);
    expect(requests.some((r) => r.url.includes('submit-listens') && r.body.includes('"single"'))).toBe(true);

    // Further progress ticks must not duplicate scrobble
    const countAfterScrobble = requests.length;
    engine.stateChangedSubject.next({ positionSeconds: 150, durationSeconds: 180, isPlaying: true, isPaused: false });
    await new Promise((r) => setTimeout(r, 0));
    expect(requests.length).toBe(countAfterScrobble);

    // Love & unlove send Last.fm track.love / track.unlove
    requests.length = 0;
    expect(await scrobbling.sendTrackLoveAsync(track, true)).toBe(true);
    expect(await scrobbling.sendTrackLoveAsync(track, false)).toBe(true);
    expect(requests.some((r) => r.url.includes('track.love'))).toBe(true);
    expect(requests.some((r) => r.url.includes('track.unlove'))).toBe(true);

    // Short track (<=30s) must never scrobble
    requests.length = 0;
    engine.durationSeconds = 25;
    const shortTrack = makeTrack({ id: 2, path: '/Music/02-Short.flac', durationInSeconds: 25, durationInMilliseconds: 25000 });
    await playback.enqueueAndPlayTracksAsync([shortTrack]);
    requests.length = 0;
    engine.stateChangedSubject.next({ positionSeconds: 20, durationSeconds: 25, isPlaying: true, isPaused: false });
    await new Promise((r) => setTimeout(r, 0));
    expect(requests).toHaveLength(0);
  });
});
