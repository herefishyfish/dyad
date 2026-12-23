import { describe, expect, it, vi } from 'vitest';
import {
  CollectionIndexer,
  DEFAULT_SETTINGS,
  FetchLike,
  InMemoryFileSystem,
  InMemorySettingsStore,
  MockSystemIntegration,
  RemoteAlbum,
  RemoteLibraryService,
  RemoteSyncProgress,
  RemoteTrack,
  SettingsService,
} from './index';

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
    json: async () => body,
    arrayBuffer: async () => new TextEncoder().encode(JSON.stringify(body)).buffer,
  };
}

function bytesResponse(bytes: Uint8Array, status = 200) {
  const copy = new Uint8Array(bytes);
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => new TextDecoder().decode(copy),
    json: async () => ({}),
    arrayBuffer: async () => copy.buffer,
  };
}

describe('RemoteLibraryService', () => {
  it('persists remote server settings via DEFAULT_SETTINGS and SettingsService', () => {
    expect(DEFAULT_SETTINGS.remoteServerType).toBe('dyad');
    expect(DEFAULT_SETTINGS.remoteServerUrl).toBe('');
    expect(DEFAULT_SETTINGS.remoteServerPin).toBe('');
    expect(DEFAULT_SETTINGS.remoteServerUsername).toBe('');
    expect(DEFAULT_SETTINGS.remoteServerPassword).toBe('');

    const store = new InMemorySettingsStore();
    const settings = new SettingsService(store);
    const fs = new InMemoryFileSystem();
    const system = new MockSystemIntegration();

    const service = new RemoteLibraryService(settings, fs, system);
    service.saveConfig({
      type: 'subsonic',
      url: '  http://navidrome.local:4533/  ',
      username: 'dylan',
      password: 'secret',
      pin: '1234',
    });

    expect(settings.get('remoteServerType')).toBe('subsonic');
    expect(settings.get('remoteServerUrl')).toBe('http://navidrome.local:4533/');
    expect(settings.get('remoteServerUsername')).toBe('dylan');
    expect(settings.get('remoteServerPassword')).toBe('secret');
    expect(settings.get('remoteServerPin')).toBe('1234');

    // A freshly instantiated service restores persisted config
    const restored = new RemoteLibraryService(settings, fs, system);
    expect(restored.config()).toEqual({
      type: 'subsonic',
      url: 'http://navidrome.local:4533/',
      pin: '1234',
      username: 'dylan',
      password: 'secret',
    });
  });

  it('connects to Dyad LAN server with PIN header & query param, loads catalog, searches, and handles 401 errors', async () => {
    const settings = new SettingsService(new InMemorySettingsStore());
    const fs = new InMemoryFileSystem();
    const system = new MockSystemIntegration();

    const calls: Array<{ url: string; headers?: Record<string, string> }> = [];

    const mockFetch: FetchLike = async (url, init) => {
      calls.push({ url, headers: init?.headers });
      if (url.endsWith('/api/v1/info')) {
        return jsonResponse({
          name: 'Dyad Desktop',
          version: '0.2.0',
          requiresPin: true,
          trackCount: 2,
          albumCount: 1,
          hostName: 'STUDIO-PC',
        });
      }
      if (url.includes('/api/v1/catalog')) {
        const hasHeader = init?.headers?.['Authorization'] === 'Bearer 9876';
        const hasPinQuery = url.includes('pin=9876');
        if (!hasHeader || !hasPinQuery) {
          return jsonResponse({ error: 'Unauthorized' }, 401);
        }
        return jsonResponse({
          tracks: [
            {
              id: '102',
              title: 'Aerodynamic',
              artists: ['Daft Punk'],
              albumTitle: 'Discovery',
              albumArtists: ['Daft Punk'],
              albumKey: ';Discovery;;Daft Punk;',
              trackNumber: 2,
              discNumber: 1,
              durationInSeconds: 207,
              year: 2001,
              fileName: '02 - Aerodynamic.flac',
              artworkId: 'art-disc',
              bitRate: 1024,
              sampleRate: 44100,
            },
            {
              id: '101',
              title: 'One More Time',
              artists: ['Daft Punk'],
              albumTitle: 'Discovery',
              albumArtists: ['Daft Punk'],
              albumKey: ';Discovery;;Daft Punk;',
              trackNumber: 1,
              discNumber: 1,
              durationInSeconds: 320,
              year: 2001,
              fileName: '01 - One More Time.flac',
              artworkId: 'art-disc',
              bitRate: 980,
              sampleRate: 44100,
            },
          ],
          albums: [
            {
              albumKey: ';Discovery;;Daft Punk;',
              albumTitle: 'Discovery',
              albumArtists: ['Daft Punk'],
              year: 2001,
              trackCount: 2,
              artworkId: 'art-disc',
            },
          ],
        });
      }
      return jsonResponse({ error: 'Not Found' }, 404);
    };

    const service = new RemoteLibraryService(settings, fs, system, mockFetch);

    // Wrong PIN -> 401 handling
    const badOk = await service.connectAndLoadCatalogAsync({
      type: 'dyad',
      url: 'http://192.168.1.42:41820/',
      pin: '0000',
    });
    expect(badOk).toBe(false);
    expect(service.connectionStatus()).toBe('error');
    expect(service.lastError()).toContain('Unauthorized');

    // Correct PIN -> connected + catalog populated
    calls.length = 0;
    const ok = await service.connectAndLoadCatalogAsync({
      type: 'dyad',
      url: 'http://192.168.1.42:41820/',
      pin: '9876',
    });
    expect(ok).toBe(true);
    expect(service.connectionStatus()).toBe('connected');
    expect(service.lastError()).toBe('');
    expect(service.serverInfo()).toEqual({
      name: 'Dyad Desktop',
      version: '0.2.0',
      type: 'dyad',
      trackCount: 2,
      albumCount: 1,
      hostName: 'STUDIO-PC',
    });

    // Verify PIN passed via both Authorization Bearer header and ?pin= query
    const catalogCall = calls.find((c) => c.url.includes('/api/v1/catalog'));
    expect(catalogCall?.headers?.['Authorization']).toBe('Bearer 9876');
    expect(catalogCall?.url).toBe('http://192.168.1.42:41820/api/v1/catalog?pin=9876');

    expect(service.remoteTracks()).toHaveLength(2);
    expect(service.remoteAlbums()).toHaveLength(1);

    const album = service.remoteAlbums()[0];
    expect(album.artworkUrl).toBe('http://192.168.1.42:41820/api/v1/artwork/art-disc?pin=9876');
    // Tracks are sorted by trackNumber ascending
    expect(album.tracks.map((t) => t.title)).toEqual(['One More Time', 'Aerodynamic']);
    expect(album.tracks[0].streamUrl).toBe('http://192.168.1.42:41820/api/v1/stream/101?pin=9876');

    // getTracksForRemoteAlbumAsync returns immediately without extra HTTP requests
    const beforeCount = calls.length;
    const tracks = await service.getTracksForRemoteAlbumAsync(album);
    expect(tracks).toHaveLength(2);
    expect(calls.length).toBe(beforeCount);

    // Search works on title, artist, and track titles
    expect(service.searchRemoteAlbums('daft')).toHaveLength(1);
    expect(service.searchRemoteAlbums('aerodynamic')).toHaveLength(1);
    expect(service.searchRemoteAlbums('nonexistent')).toHaveLength(0);

    // Disconnect clears live state
    service.disconnect();
    expect(service.connectionStatus()).toBe('disconnected');
    expect(service.serverInfo()).toBeNull();
    expect(service.remoteAlbums()).toEqual([]);
    expect(service.remoteTracks()).toEqual([]);
  });

  it('connects to Subsonic / Navidrome server via ping.view + getAlbumList2.view and lazy-loads tracks via getAlbum.view', async () => {
    const settings = new SettingsService(new InMemorySettingsStore());
    const fs = new InMemoryFileSystem();
    const system = new MockSystemIntegration();

    const urls: string[] = [];

    const mockFetch: FetchLike = async (url) => {
      urls.push(url);
      if (url.includes('/rest/ping.view')) {
        return jsonResponse({
          'subsonic-response': {
            status: 'ok',
            version: '1.16.1',
            type: 'navidrome',
            serverVersion: '0.53.3',
          },
        });
      }
      if (url.includes('/rest/getAlbumList2.view')) {
        return jsonResponse({
          'subsonic-response': {
            status: 'ok',
            version: '1.16.1',
            albumList2: {
              album: [
                {
                  id: 'alb-1',
                  name: 'Random Access Memories',
                  artist: 'Daft Punk',
                  coverArt: 'al-1',
                  songCount: 2,
                  year: 2013,
                },
              ],
            },
          },
        });
      }
      if (url.includes('/rest/getAlbum.view')) {
        return jsonResponse({
          'subsonic-response': {
            status: 'ok',
            version: '1.16.1',
            album: {
              id: 'alb-1',
              name: 'Random Access Memories',
              artist: 'Daft Punk',
              coverArt: 'al-1',
              year: 2013,
              song: [
                {
                  id: 'tr-1',
                  title: 'Give Life Back to Music',
                  artist: 'Daft Punk',
                  album: 'Random Access Memories',
                  albumId: 'alb-1',
                  track: 1,
                  discNumber: 1,
                  duration: 275,
                  year: 2013,
                  suffix: 'flac',
                  coverArt: 'al-1',
                  bitRate: 1000,
                  samplingRate: 44100,
                },
                {
                  id: 'tr-2',
                  title: 'Instant Crush',
                  artist: 'Daft Punk',
                  album: 'Random Access Memories',
                  albumId: 'alb-1',
                  track: 5,
                  discNumber: 1,
                  duration: 337,
                  year: 2013,
                  path: 'Daft Punk/RAM/05 - Instant Crush.flac',
                  suffix: 'flac',
                  coverArt: 'al-1',
                  bitRate: 950,
                  samplingRate: 44100,
                },
              ],
            },
          },
        });
      }
      return jsonResponse({}, 404);
    };

    const service = new RemoteLibraryService(settings, fs, system, mockFetch);
    const ok = await service.connectAndLoadCatalogAsync({
      type: 'subsonic',
      url: 'https://music.example.com',
      username: 'alice',
      password: 'pw',
    });

    expect(ok).toBe(true);
    expect(service.connectionStatus()).toBe('connected');
    expect(service.serverInfo()).toEqual({
      name: 'navidrome',
      version: '0.53.3',
      type: 'subsonic',
      trackCount: 2,
      albumCount: 1,
    });

    expect(urls[0]).toContain('/rest/ping.view?');
    expect(urls[0]).toContain('u=alice');
    expect(urls[0]).toContain('p=pw');
    expect(urls[0]).toContain('v=1.16.1');
    expect(urls[0]).toContain('c=Dyad');
    expect(urls[0]).toContain('f=json');

    expect(urls[1]).toContain('/rest/getAlbumList2.view?');
    expect(urls[1]).toContain('type=alphabeticalByName');
    expect(urls[1]).toContain('size=500');

    expect(service.remoteAlbums()).toHaveLength(1);
    const album = service.remoteAlbums()[0];
    expect(album.tracks).toEqual([]);
    expect(album.artworkUrl).toContain('/rest/getCoverArt.view?');
    expect(album.artworkUrl).toContain('id=al-1');

    // Lazy load tracks via getAlbum.view
    const tracks = await service.getTracksForRemoteAlbumAsync(album);
    expect(tracks).toHaveLength(2);
    expect(urls[2]).toContain('/rest/getAlbum.view?');
    expect(urls[2]).toContain('id=alb-1');
    expect(tracks[0].streamUrl).toContain('/rest/stream.view?');
    expect(tracks[0].streamUrl).toContain('id=tr-1');
    expect(tracks[1].fileName).toBe('05 - Instant Crush.flac');

    // Signal album is updated with fetched tracks, so a second fetch hits in-memory cache
    const updatedAlbum = service.remoteAlbums()[0];
    expect(updatedAlbum.tracks).toHaveLength(2);
    const callCountBefore = urls.length;
    const cachedTracks = await service.getTracksForRemoteAlbumAsync(updatedAlbum);
    expect(cachedTracks).toHaveLength(2);
    expect(urls.length).toBe(callCountBefore);
  });

  it('downloads and caches remote tracks & artwork in prepareRemoteTrackForPlaybackAsync and reuses cache hits', async () => {
    const settings = new SettingsService(new InMemorySettingsStore());
    const fs = new InMemoryFileSystem();
    const system = new MockSystemIntegration();
    system.appDataDir = '/appData';

    const audioBytes = new Uint8Array([0x66, 0x4c, 0x61, 0x43, 0x01, 0x02, 0x03, 0x04]);
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const fetchedUrls: string[] = [];

    const mockFetch: FetchLike = async (url) => {
      fetchedUrls.push(url);
      if (url.includes('/stream/')) {
        return bytesResponse(audioBytes);
      }
      if (url.includes('/artwork/')) {
        return bytesResponse(jpegBytes);
      }
      return jsonResponse({}, 404);
    };

    const service = new RemoteLibraryService(settings, fs, system, mockFetch);
    const remoteTrack: RemoteTrack = {
      id: 'track/42',
      title: 'Digital Love',
      artists: ['Daft Punk'],
      albumTitle: 'Discovery',
      albumArtists: ['Daft Punk'],
      albumKey: ';Discovery;;Daft Punk;',
      trackNumber: 3,
      discNumber: 1,
      durationInSeconds: 298,
      year: 2001,
      fileName: '03 - Digital Love.flac',
      artworkId: 'art-disc',
      artworkUrl: 'http://192.168.1.42:41820/api/v1/artwork/art-disc',
      streamUrl: 'http://192.168.1.42:41820/api/v1/stream/track%2F42',
      bitRate: 1020,
      sampleRate: 44100,
    };

    const model1 = await service.prepareRemoteTrackForPlaybackAsync(remoteTrack);
    expect(fetchedUrls).toHaveLength(2);
    expect(model1.path).toBe('/appData/Cache/RemoteStream/track_42.flac');
    expect(model1.artworkId).toBe('/appData/Cache/RemoteStream/art-disc.jpg');
    expect(model1.title).toBe('Digital Love');
    expect(model1.artists).toEqual(['Daft Punk']);
    expect(model1.albumTitle).toBe('Discovery');
    expect(model1.durationInSeconds).toBe(298);
    expect(model1.durationInMilliseconds).toBe(298000);
    expect(model1.fileSizeInBytes).toBe(audioBytes.byteLength);
    expect(await fs.readBytesAsync(model1.path)).toEqual(audioBytes);
    expect(await fs.readBytesAsync(model1.artworkId!)).toEqual(jpegBytes);

    // Second call must hit cache for both audio and artwork with zero HTTP calls
    fetchedUrls.length = 0;
    const model2 = await service.prepareRemoteTrackForPlaybackAsync(remoteTrack);
    expect(fetchedUrls).toHaveLength(0);
    expect(model2.path).toBe(model1.path);
    expect(model2.artworkId).toBe(model1.artworkId);
  });

  it('syncs album to Dyad Sync/<Artist>/<Album>/ with cover.jpg, skips existing files, updates live progress, and triggers indexer', async () => {
    const settings = new SettingsService(new InMemorySettingsStore());
    const fs = new InMemoryFileSystem();
    const system = new MockSystemIntegration();

    const indexSpy = vi.fn().mockResolvedValue({
      addedCount: 2,
      updatedCount: 0,
      removedCount: 0,
      artworkIndexedCount: 1,
    });
    const fakeIndexer = {
      indexCollectionAsync: indexSpy,
    } as unknown as CollectionIndexer;

    const audioPayload = new Uint8Array([1, 2, 3, 4, 5]);
    const coverPayload = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const downloadedUrls: string[] = [];
    const progressSnapshots: RemoteSyncProgress[] = [];

    let service!: RemoteLibraryService;

    const mockFetch: FetchLike = async (url) => {
      downloadedUrls.push(url);
      progressSnapshots.push({ ...service.syncProgress() });
      if (url.includes('/artwork/')) {
        return bytesResponse(coverPayload);
      }
      if (url.includes('/stream/t3')) {
        return jsonResponse({ error: 'gone' }, 500);
      }
      return bytesResponse(audioPayload);
    };

    service = new RemoteLibraryService(settings, fs, system, mockFetch, fakeIndexer);

    // Pre-seed track 1 so it should be skipped
    const expectedDestDir = '/Music/Dyad Sync/AC_DC/Live_ Tokyo';
    await fs.writeBytesAsync(`${expectedDestDir}/01 - Thunderstruck.flac`, new Uint8Array([9, 9, 9]));

    const album: RemoteAlbum = {
      albumKey: ';Live: Tokyo;;AC/DC;',
      albumTitle: 'Live: Tokyo...',
      albumArtists: ['AC/DC'],
      year: 1992,
      trackCount: 3,
      artworkId: 'art-acdc',
      artworkUrl: 'http://192.168.1.42:41820/api/v1/artwork/art-acdc',
      tracks: [
        {
          id: 't1',
          title: 'Thunderstruck',
          artists: ['AC/DC'],
          albumTitle: 'Live: Tokyo...',
          albumArtists: ['AC/DC'],
          albumKey: ';Live: Tokyo;;AC/DC;',
          trackNumber: 1,
          discNumber: 1,
          durationInSeconds: 292,
          year: 1992,
          fileName: '01 - Thunderstruck.flac',
          artworkId: 'art-acdc',
          artworkUrl: 'http://192.168.1.42:41820/api/v1/artwork/art-acdc',
          streamUrl: 'http://192.168.1.42:41820/api/v1/stream/t1',
          bitRate: 900,
          sampleRate: 44100,
        },
        {
          id: 't2',
          title: 'Back in Black',
          artists: ['AC/DC'],
          albumTitle: 'Live: Tokyo...',
          albumArtists: ['AC/DC'],
          albumKey: ';Live: Tokyo;;AC/DC;',
          trackNumber: 2,
          discNumber: 1,
          durationInSeconds: 255,
          year: 1992,
          fileName: '02 - Back in Black.flac',
          artworkId: 'art-acdc',
          artworkUrl: 'http://192.168.1.42:41820/api/v1/artwork/art-acdc',
          streamUrl: 'http://192.168.1.42:41820/api/v1/stream/t2',
          bitRate: 900,
          sampleRate: 44100,
        },
        {
          id: 't3',
          title: 'Highway to Hell',
          artists: ['AC/DC'],
          albumTitle: 'Live: Tokyo...',
          albumArtists: ['AC/DC'],
          albumKey: ';Live: Tokyo;;AC/DC;',
          trackNumber: 3,
          discNumber: 1,
          durationInSeconds: 208,
          year: 1992,
          fileName: '03 - Highway to Hell.flac',
          artworkId: 'art-acdc',
          artworkUrl: 'http://192.168.1.42:41820/api/v1/artwork/art-acdc',
          streamUrl: 'http://192.168.1.42:41820/api/v1/stream/t3',
          bitRate: 900,
          sampleRate: 44100,
        },
      ],
    };

    const result = await service.syncAlbumToDeviceAsync(album, '/Music');

    expect(result).toEqual({
      downloaded: 1,
      skipped: 1,
      failed: 1,
      destDir: expectedDestDir,
    });

    // Cover art & track 2 downloaded; track 1 preserved untouched (not re-fetched)
    expect(fs.exists(`${expectedDestDir}/cover.jpg`)).toBe(true);
    expect(await fs.readBytesAsync(`${expectedDestDir}/cover.jpg`)).toEqual(coverPayload);
    expect(await fs.readBytesAsync(`${expectedDestDir}/01 - Thunderstruck.flac`)).toEqual(new Uint8Array([9, 9, 9]));
    expect(await fs.readBytesAsync(`${expectedDestDir}/02 - Back in Black.flac`)).toEqual(audioPayload);
    expect(fs.exists(`${expectedDestDir}/03 - Highway to Hell.flac`)).toBe(false);
    expect(downloadedUrls.some((u) => u.includes('/stream/t1'))).toBe(false);

    // Live progress snapshots captured active state & track titles
    expect(progressSnapshots.some((p) => p.active && p.currentTrackTitle === 'Back in Black' && p.totalFiles === 3)).toBe(true);
    expect(progressSnapshots.some((p) => p.active && p.currentTrackTitle === 'Highway to Hell' && p.completedFiles === 2)).toBe(true);

    // Final progress state is inactive with totals & error captured
    expect(service.syncProgress()).toEqual({
      active: false,
      albumTitle: 'Live: Tokyo...',
      currentTrackTitle: '',
      completedFiles: 3,
      totalFiles: 3,
      error: 'HTTP 500',
    });

    // CollectionIndexer triggered with forceReindexAll=false
    expect(indexSpy).toHaveBeenCalledTimes(1);
    expect(indexSpy).toHaveBeenCalledWith(false);
  });
});
