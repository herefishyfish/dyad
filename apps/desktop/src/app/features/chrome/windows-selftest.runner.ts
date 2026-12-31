import { Injector } from '@angular/core';
import { Router } from '@angular/router';
import {
  AlbumKeyGenerator,
  DYAD_FILE_SYSTEM,
  DYAD_SYSTEM_INTEGRATION,
  DataDelimiter,
  FolderRepository,
  FolderTrackRepository,
  IFileSystem,
  ISystemIntegration,
  PlaybackService,
  PlaylistService,
  SearchService,
  SettingsService,
  ThemeTokenService,
  TrackRepository,
} from '@dyad/core';
import { CollectionActionsService, CollectionDataService } from '../collection';
import { PlayerActionsService } from '../player';

interface MasonDumpNode {
  nodeId: number;
  opcode: number;
  parentId: number;
  x: number;
  y: number;
  width: number;
  height: number;
  actualWidth: number;
  actualHeight: number;
  clipW: number;
  clipH: number;
  text: string;
  fontFamily: string;
  opacity: number;
  visible: boolean;
  eventMask: number;
}

interface SelfTestShellBridge {
  GetSelfTestOutputDir?: () => string;
  EnsureBackgroundNoActivate?: () => void;
  CaptureSelfTestPngAsync?: (path: string) => Promise<string>;
  AppendSelfTestConsoleLine?: (line: string) => void;
  ExitSelfTest?: (exitCode: number) => void;
}

interface MasonWinUIBackendBridge {
  DumpTreeJson?: () => string;
  SimulateEvent?: (nodeId: number, eventType: string, payloadJson: string) => boolean;
  ScrollTo?: (nodeId: number, x: number, y: number, animated: boolean) => void;
  GetScrollOffsetJson?: (nodeId: number) => string;
  CaptureRootPng?: (pngPath: string) => string;
  GetConfiguredBackend?: () => string;
  GetBatchStatsJson?: () => string;
}

function getSelfTestShell(): SelfTestShellBridge | undefined {
  const g = globalThis as unknown as {
    Dyad?: { Native?: { DyadDesktopShell?: { Instance?: SelfTestShellBridge } } };
  };
  return g.Dyad?.Native?.DyadDesktopShell?.Instance;
}

function getActiveMasonBackendMode(): 'modular' | 'v2' {
  const g = globalThis as unknown as {
    __NS_MASON_BACKEND?: string;
    NativeScript?: { Experiment?: { MasonV2?: { NsMasonBatchWinUIBackend?: MasonWinUIBackendBridge } } };
  };
  const explicit = (g.__NS_MASON_BACKEND ?? '').trim().toLowerCase();
  if (explicit === 'v2' || explicit === 'legacy') return 'v2';
  if (explicit === 'modular' || explicit === 'batch') return 'modular';
  try {
    const envMode = (g.NativeScript?.Experiment?.MasonV2?.NsMasonBatchWinUIBackend?.GetConfiguredBackend?.() ?? '')
      .trim()
      .toLowerCase();
    if (envMode === 'v2' || envMode === 'legacy') return 'v2';
  } catch {
    // Ignore when modular backend is not present
  }
  return g.NativeScript?.Experiment?.MasonV2?.NsMasonBatchWinUIBackend ? 'modular' : 'v2';
}

function getMasonWinUIBackend(): MasonWinUIBackendBridge | undefined {
  const g = globalThis as unknown as {
    NativeScript?: {
      Experiment?: {
        MasonV2?: {
          NsMasonWinUIBackend?: MasonWinUIBackendBridge;
          NsMasonBatchWinUIBackend?: MasonWinUIBackendBridge;
        };
      };
    };
  };
  const ns = g.NativeScript?.Experiment?.MasonV2;
  if (!ns) return undefined;
  if (getActiveMasonBackendMode() === 'v2' && ns.NsMasonWinUIBackend) {
    return ns.NsMasonWinUIBackend;
  }
  return ns.NsMasonBatchWinUIBackend ?? ns.NsMasonWinUIBackend;
}

export function getWindowsSelfTestOutputDir(): string {
  try {
    return (getSelfTestShell()?.GetSelfTestOutputDir?.() ?? '').trim();
  } catch {
    return '';
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseDumpTree(backend: MasonWinUIBackendBridge | undefined): MasonDumpNode[] {
  try {
    const raw = backend?.DumpTreeJson?.() ?? '[]';
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MasonDumpNode[]) : [];
  } catch {
    return [];
  }
}

function isEffectivelyVisible(
  byId: Map<number, MasonDumpNode>,
  node: MasonDumpNode,
): boolean {
  let cur: MasonDumpNode | undefined = node;
  for (let depth = 0; depth < 32 && cur; depth++) {
    if (!cur.visible || cur.opacity <= 0) {
      return false;
    }
    if (cur.parentId > 0 && cur.width <= 0 && cur.height <= 0 && cur.actualWidth <= 0 && cur.actualHeight <= 0) {
      return false;
    }
    cur = cur.parentId > 0 ? byId.get(cur.parentId) : undefined;
  }
  return true;
}

function analyzeTree(nodes: readonly MasonDumpNode[]) {
  const byId = new Map<number, MasonDumpNode>();
  for (const n of nodes) byId.set(n.nodeId, n);
  const visibleTextNodes = nodes.filter(
    (n) =>
      typeof n.text === 'string' &&
      n.text.trim().length > 0 &&
      isEffectivelyVisible(byId, n),
  );
  const clippedZeroText = visibleTextNodes.filter(
    (n) => n.clipW === 0 || n.clipH === 0 || (n.width <= 0 && n.actualWidth <= 0),
  );
  const fontFamilies = Array.from(
    new Set(visibleTextNodes.map((n) => n.fontFamily).filter((f) => Boolean(f))),
  );
  const hoverEnabledCount = nodes.filter((n) => (n.eventMask & 4) !== 0).length;
  const pointerMoveEnabledCount = nodes.filter((n) => (n.eventMask & 512) !== 0).length;
  const anyEventMaskCount = nodes.filter((n) => n.eventMask !== 0).length;
  return {
    totalNodes: nodes.length,
    hoverEnabledCount,
    pointerMoveEnabledCount,
    anyEventMaskCount,
    visibleTextCount: visibleTextNodes.length,
    clippedZeroTextCount: clippedZeroText.length,
    clippedSamples: clippedZeroText.slice(0, 5).map((n) => ({
      nodeId: n.nodeId,
      text: n.text.slice(0, 40),
      width: n.width,
      height: n.height,
      clipW: n.clipW,
      clipH: n.clipH,
    })),
    fontFamilies,
  };
}

function findNodeByText(nodes: readonly MasonDumpNode[], exactOrSub: string): MasonDumpNode | undefined {
  const lower = exactOrSub.toLowerCase();
  const exact = nodes.find((n) => n.visible && (n.text ?? '').trim().toLowerCase() === lower);
  if (exact) return exact;
  return nodes.find((n) => n.visible && (n.text ?? '').toLowerCase().includes(lower));
}

function findClickableAncestorOrSelf(nodes: readonly MasonDumpNode[], node: MasonDumpNode | undefined): number {
  if (!node) return 0;
  const byId = new Map<number, MasonDumpNode>();
  for (const n of nodes) byId.set(n.nodeId, n);
  let cur: MasonDumpNode | undefined = node;
  for (let depth = 0; depth < 6 && cur; depth++) {
    if (cur.eventMask > 0) return cur.nodeId;
    cur = byId.get(cur.parentId);
  }
  return node.nodeId;
}

function findSearchInputNodeId(nodes: readonly MasonDumpNode[]): number {
  // Mason v2 Input opcode is 0xA4 (164)
  const inputs = nodes.filter(
    (n) => n.visible && n.opcode === 0xa4 && n.width > 60 && n.height >= 16 && n.height <= 48,
  );
  if (inputs.length > 0) {
    return inputs[0].nodeId;
  }
  const anyInput = nodes.find((n) => n.visible && n.opcode === 0xa4);
  return anyInput?.nodeId ?? 0;
}

function findLargestVisibleScrollNodeId(nodes: readonly MasonDumpNode[]): number {
  const byId = new Map<number, MasonDumpNode>();
  for (const n of nodes) byId.set(n.nodeId, n);
  let bestId = 0;
  let bestArea = 0;
  for (const n of nodes) {
    if (n.opcode !== 0xa3 || !isEffectivelyVisible(byId, n)) continue;
    const w = n.actualWidth > 0 ? n.actualWidth : n.width;
    const h = n.actualHeight > 0 ? n.actualHeight : n.height;
    const area = w * h;
    if (w >= 200 && h >= 120 && area > bestArea) {
      bestArea = area;
      bestId = n.nodeId;
    }
  }
  return bestId;
}

function readScrollOffsetY(backend: MasonWinUIBackendBridge | undefined, nodeId: number): number {
  try {
    const raw = backend?.GetScrollOffsetJson?.(nodeId);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { y?: number };
    return Number(parsed.y) || 0;
  } catch {
    return 0;
  }
}

function seedDemoCollection(injector: Injector): void {
  const folderRepo = injector.get(FolderRepository, null);
  const trackRepo = injector.get(TrackRepository, null);
  const folderTrackRepo = injector.get(FolderTrackRepository, null);
  const playlistService = injector.get(PlaylistService, null);
  const collectionActions = injector.get(CollectionActionsService, null);
  const fs = injector.get<IFileSystem | null>(DYAD_FILE_SYSTEM, null);
  const system = injector.get<ISystemIntegration | null>(DYAD_SYSTEM_INTEGRATION, null);
  if (!folderRepo || !trackRepo || !folderTrackRepo || !fs || !system) {
    return;
  }

  if (trackRepo.getAllTracks().length >= 120) {
    return;
  }

  const musicRoot = system.getMusicDirectory();
  const demoDir = fs.combinePath([musicRoot, 'DyadDemo']);
  fs.ensureDir(demoDir);

  const folder = folderRepo.getFolderByPath(demoDir) ?? folderRepo.addFolder(demoDir, 1);

  interface SeedTrackDef {
    fileName: string;
    title: string;
    artists: string[];
    album: string;
    genres: string[];
    year: number;
    trackNumber: number;
    trackCount: number;
    durationMs: number;
    love: number;
    playCount: number;
  }

  const demoTracks: SeedTrackDef[] = [
    {
      fileName: '01 - Midnight Signal.flac',
      title: 'Midnight Signal',
      artists: ['Aurora Pulse'],
      album: 'Midnight Signal',
      genres: ['Synthwave'],
      year: 2024,
      trackNumber: 1,
      trackCount: 8,
      durationMs: 242000,
      love: 1,
      playCount: 14,
    },
    {
      fileName: '02 - Neon Skyline.flac',
      title: 'Neon Skyline',
      artists: ['Aurora Pulse'],
      album: 'Midnight Signal',
      genres: ['Synthwave'],
      year: 2024,
      trackNumber: 2,
      trackCount: 8,
      durationMs: 218000,
      love: 0,
      playCount: 9,
    },
    {
      fileName: '01 - Glass Harbor.mp3',
      title: 'Glass Harbor',
      artists: ['Neon Harbor'],
      album: 'Glass Horizon',
      genres: ['Electronic'],
      year: 2023,
      trackNumber: 1,
      trackCount: 8,
      durationMs: 196000,
      love: 1,
      playCount: 21,
    },
    {
      fileName: '02 - Silver Tide.mp3',
      title: 'Silver Tide',
      artists: ['Neon Harbor'],
      album: 'Glass Horizon',
      genres: ['Electronic'],
      year: 2023,
      trackNumber: 2,
      trackCount: 8,
      durationMs: 264000,
      love: 0,
      playCount: 6,
    },
    {
      fileName: '01 - Solar Drift.opus',
      title: 'Solar Drift',
      artists: ['Solstice Echo'],
      album: 'Solar Drift',
      genres: ['Ambient'],
      year: 2025,
      trackNumber: 1,
      trackCount: 8,
      durationMs: 312000,
      love: 1,
      playCount: 11,
    },
    {
      fileName: '02 - Quiet Orbit.opus',
      title: 'Quiet Orbit',
      artists: ['Solstice Echo'],
      album: 'Solar Drift',
      genres: ['Ambient'],
      year: 2025,
      trackNumber: 2,
      trackCount: 8,
      durationMs: 285000,
      love: 0,
      playCount: 4,
    },
  ];

  // Expand to 128 realistic tracks across 16 albums & 8 artists for multi-page virtual scroll testing
  const catalogAlbums: ReadonlyArray<{
    artist: string;
    album: string;
    genre: string;
    year: number;
    ext: string;
  }> = [
    { artist: 'Aurora Pulse', album: 'Midnight Signal', genre: 'Synthwave', year: 2024, ext: 'flac' },
    { artist: 'Aurora Pulse', album: 'Velvet Telemetry', genre: 'Synthwave', year: 2022, ext: 'flac' },
    { artist: 'Neon Harbor', album: 'Glass Horizon', genre: 'Electronic', year: 2023, ext: 'mp3' },
    { artist: 'Neon Harbor', album: 'Pier Nine Reflections', genre: 'Electronic', year: 2021, ext: 'mp3' },
    { artist: 'Solstice Echo', album: 'Solar Drift', genre: 'Ambient', year: 2025, ext: 'opus' },
    { artist: 'Solstice Echo', album: 'Aphelion Calm', genre: 'Ambient', year: 2020, ext: 'opus' },
    { artist: 'Kestrel Drive', album: 'Cobalt Highway', genre: 'Indie Rock', year: 2024, ext: 'flac' },
    { artist: 'Kestrel Drive', album: 'Redline Postcards', genre: 'Indie Rock', year: 2022, ext: 'flac' },
    { artist: 'Maren Voss', album: 'Paper Lanterns', genre: 'Acoustic', year: 2023, ext: 'm4a' },
    { artist: 'Maren Voss', album: 'Winter Overtones', genre: 'Folk', year: 2019, ext: 'm4a' },
    { artist: 'Lumen Arcade', album: 'Chromatic Relay', genre: 'Nu-Disco', year: 2025, ext: 'mp3' },
    { artist: 'Lumen Arcade', album: 'Starlight Cassette', genre: 'Nu-Disco', year: 2021, ext: 'mp3' },
    { artist: 'Vesper Foundry', album: 'Iron & Cedar', genre: 'Post-Rock', year: 2024, ext: 'flac' },
    { artist: 'Vesper Foundry', album: 'Cinder Monolith', genre: 'Post-Rock', year: 2018, ext: 'flac' },
    { artist: 'Tidal Meridian', album: 'Pelagic Nocturne', genre: 'Downtempo', year: 2023, ext: 'opus' },
    { artist: 'Tidal Meridian', album: 'Harbor Fog Studies', genre: 'Jazz Fusion', year: 2020, ext: 'opus' },
  ];
  const titleAdjectives = [
    'Amber', 'Static', 'Lucid', 'Velvet', 'Copper', 'Hollow', 'Prism', 'Distant',
    'Cinder', 'Phosphor', 'Northern', 'Gilded', 'Sunken', 'Parallax', 'Cobalt', 'Halcyon',
  ];
  const titleNouns = [
    'Corridor', 'Beacon', 'Meridian', 'Overpass', 'Archive', 'Frequency', 'Monologue', 'Harbor',
    'Current', 'Observatory', 'Telemetry', 'Cadence', 'Blueprint', 'Horizon', 'Reverie', 'Signal',
  ];

  let seq = 1;
  for (let aIdx = 0; aIdx < catalogAlbums.length; aIdx++) {
    const meta = catalogAlbums[aIdx];
    for (let tNum = 1; tNum <= 8; tNum++) {
      if (demoTracks.length >= 128) break;
      // First 2 tracks of the 3 initial albums are already seeded above
      if ((aIdx === 0 || aIdx === 2 || aIdx === 4) && tNum <= 2) {
        continue;
      }
      const adj = titleAdjectives[(aIdx * 3 + tNum * 5) % titleAdjectives.length];
      const noun = titleNouns[(aIdx * 7 + tNum * 2) % titleNouns.length];
      const label = String(seq).padStart(3, '0');
      const title = `${adj} ${noun} #${label}`;
      const trackPrefix = String(tNum).padStart(2, '0');
      demoTracks.push({
        fileName: `${label}-${trackPrefix} - ${adj} ${noun}.${meta.ext}`,
        title,
        artists: [meta.artist],
        album: meta.album,
        genres: [meta.genre],
        year: meta.year,
        trackNumber: tNum,
        trackCount: 8,
        durationMs: 145000 + ((seq * 17317) % 210000),
        love: seq % 5 === 0 ? 1 : 0,
        playCount: (seq * 3) % 37,
      });
      seq++;
    }
  }

  const nowTicks = Date.now() * 10000 + 621355968000000000;
  const seededPaths: string[] = [];

  for (const item of demoTracks) {
    const filePath = fs.combinePath([demoDir, item.fileName]);
    seededPaths.push(filePath);
    const albumKey = AlbumKeyGenerator.generateAlbumKey(item.album, item.artists);
    const albumKey2 = AlbumKeyGenerator.generateAlbumKey2(item.album);
    const albumKey3 = AlbumKeyGenerator.generateAlbumKey3(demoDir);
    const trackId = trackRepo.addTrack({
      artists: DataDelimiter.toDelimitedString(item.artists),
      genres: DataDelimiter.toDelimitedString(item.genres),
      albumTitle: item.album,
      albumArtists: DataDelimiter.toDelimitedString(item.artists),
      albumKey,
      albumKey2,
      albumKey3,
      artistsKey: DataDelimiter.toDelimitedString(item.artists),
      path: filePath,
      safePath: filePath.toLowerCase(),
      fileName: item.fileName,
      mimeType: 'audio/flac',
      fileSize: 8_420_000,
      bitRate: 960,
      sampleRate: 44100,
      trackTitle: item.title,
      trackNumber: item.trackNumber,
      trackCount: item.trackCount,
      discNumber: 1,
      discCount: 1,
      duration: item.durationMs,
      year: item.year,
      hasLyrics: 0,
      dateAdded: nowTicks,
      dateFileCreated: nowTicks,
      dateLastSynced: nowTicks,
      dateFileModified: nowTicks,
      needsIndexing: 0,
      needsAlbumArtworkIndexing: 0,
      indexingSuccess: 1,
      indexingFailureReason: '',
      rating: 4,
      newRating: 8,
      love: item.love,
      playCount: item.playCount,
      skipCount: 0,
      dateLastPlayed: nowTicks,
      composers: '',
      conductor: '',
      beatsPerMinute: 118,
      replayGainTrackGain: 0,
      replayGainTrackPeak: 1,
      replayGainAlbumGain: 0,
      replayGainAlbumPeak: 1,
    });
    folderTrackRepo.addFolderTrack(folder.folderId, trackId);
  }

  if (playlistService) {
    const playlistRoot = playlistService.getPlaylistsParentFolderPath();
    fs.ensureDir(playlistRoot);
    const m3uPath = fs.combinePath([playlistRoot, 'Late Night Focus.m3u8']);
    fs.writeText(m3uPath, ['#EXTM3U', ...seededPaths.slice(0, 4)].join('\n'));
  }

  collectionActions?.notifyCollectionUpdated();
  collectionActions?.notifyPlaylistsUpdated();
}

let selfTestStarted = false;

export function maybeStartWindowsSelfTest(injector: Injector): void {
  const outDir = getWindowsSelfTestOutputDir();
  if (!outDir || selfTestStarted) {
    return;
  }
  selfTestStarted = true;
  void runWindowsSelfTestAsync(injector, outDir);
}

async function runWindowsSelfTestAsync(injector: Injector, outDir: string): Promise<void> {
  const shell = getSelfTestShell();
  const backend = getMasonWinUIBackend();
  const router = injector.get(Router);
  const settings = injector.get(SettingsService);
  const themes = injector.get(ThemeTokenService);
  const searchService = injector.get(SearchService);
  const playback = injector.get(PlaybackService);
  const playerActions = injector.get(PlayerActionsService);
  const collectionData = injector.get(CollectionDataService);
  const fs = injector.get<IFileSystem | null>(DYAD_FILE_SYSTEM, null);

  const log = (msg: string) => {
    console.log(`[SelfTest] ${msg}`);
  };

  const shots: Array<{
    name: string;
    path: string;
    saved: boolean;
    metrics: ReturnType<typeof analyzeTree>;
  }> = [];

  const captureShot = async (name: string): Promise<MasonDumpNode[]> => {
    shell?.EnsureBackgroundNoActivate?.();
    await delay(420);
    const nodes = parseDumpTree(backend);
    const filePath = fs ? fs.combinePath([outDir, `${name}.png`]) : `${outDir}\\${name}.png`;
    let savedPath = '';
    try {
      if (typeof shell?.CaptureSelfTestPngAsync === 'function') {
        savedPath = (await shell.CaptureSelfTestPngAsync(filePath)) || '';
      } else if (typeof backend?.CaptureRootPng === 'function') {
        savedPath = backend.CaptureRootPng(filePath) || '';
      }
    } catch (err) {
      console.error(`[SelfTest] Capture failed for ${name}:`, err);
    }
    const metrics = analyzeTree(nodes);
    shots.push({ name, path: savedPath || filePath, saved: Boolean(savedPath), metrics });
    log(
      `Captured ${name}: saved=${Boolean(savedPath)} nodes=${metrics.totalNodes} visibleText=${metrics.visibleTextCount} clippedZero=${metrics.clippedZeroTextCount}`,
    );
    return nodes;
  };

  let exitCode = 0;
  try {
    log(`Starting zero-focus-steal Windows self-test into ${outDir}`);
    shell?.EnsureBackgroundNoActivate?.();

    // Wait for LoadingComponent bootstrap to settle
    for (let i = 0; i < 40; i++) {
      if (router.url && router.url !== '/' && !router.url.startsWith('/loading')) {
        break;
      }
      await delay(150);
    }

    // Ensure dark Dyad theme, all 6 collection tabs enabled, non-welcome collection route, and seeded isolated demo data
    settings.set('showWelcome', false);
    settings.set('playerType', 'full');
    settings.set('showAlbumsPage', true);
    settings.set('followSystemTheme', false);
    settings.set('useLightBackgroundTheme', false);
    themes.setFollowSystemTheme(false);
    themes.setUseLightBackgroundTheme(false);
    seedDemoCollection(injector);

    await router.navigateByUrl('/collection');
    await delay(500);

    // 1. Collection across all 6 tabs (Artists, Genres, Albums, Tracks, Playlists, Folders)
    const tabPlan: ReadonlyArray<{ index: number; shot: string }> = [
      { index: 0, shot: '01-collection-artists' },
      { index: 1, shot: '02-collection-genres' },
      { index: 2, shot: '03-collection-albums' },
      { index: 3, shot: '04-collection-tracks' },
      { index: 4, shot: '05-collection-playlists' },
      { index: 5, shot: '06-collection-folders' },
    ];
    const tabTimingsMs: Record<string, number> = {};
    for (const tab of tabPlan) {
      const t0 = performance.now();
      settings.set('selectedCollectionPage', tab.index);
      await captureShot(tab.shot);
      tabTimingsMs[tab.shot] = Math.round(performance.now() - t0);
    }

    // 1b. Multi-page virtual list scroll verification on Tracks (128 tracks)
    settings.set('selectedCollectionPage', 3); // Tracks tab
    await delay(350);
    const tracksInitialNodes = parseDumpTree(backend);
    const tracksScrollId = findLargestVisibleScrollNodeId(tracksInitialNodes);
    const scrollStops: Array<{
      label: string;
      targetY: number;
      actualY: number;
      visibleTextCount: number;
      clippedZeroTextCount: number;
      sampleTitles: string[];
    }> = [];
    const trackScrollTargets: ReadonlyArray<{ label: string; y: number }> = [
      { label: '04a-tracks-scroll-y0', y: 0 },
      { label: '04b-tracks-scroll-y400', y: 400 },
      { label: '04c-tracks-scroll-y1200', y: 1200 },
      { label: '04d-tracks-scroll-y2400', y: 2400 },
      { label: '04e-tracks-scroll-y0-return', y: 0 },
    ];
    for (const stop of trackScrollTargets) {
      if (tracksScrollId > 0 && backend?.ScrollTo) {
        backend.ScrollTo(tracksScrollId, 0, stop.y, false);
      }
      await delay(320);
      const nodes = await captureShot(stop.label);
      const actualY = tracksScrollId > 0 ? readScrollOffsetY(backend, tracksScrollId) : 0;
      const metrics = analyzeTree(nodes);
      const byId = new Map<number, MasonDumpNode>();
      for (const n of nodes) byId.set(n.nodeId, n);
      const sampleTitles = nodes
        .filter(
          (n) =>
            isEffectivelyVisible(byId, n) &&
            typeof n.text === 'string' &&
            n.text.includes('#') &&
            n.text.trim().length > 2,
        )
        .slice(0, 6)
        .map((n) => n.text.trim());
      scrollStops.push({
        label: stop.label,
        targetY: stop.y,
        actualY,
        visibleTextCount: metrics.visibleTextCount,
        clippedZeroTextCount: metrics.clippedZeroTextCount,
        sampleTitles,
      });
      log(
        `Tracks scroll ${stop.label}: scrollId=${tracksScrollId} targetY=${stop.y} actualY=${actualY} visibleText=${metrics.visibleTextCount} samples=${JSON.stringify(sampleTitles.slice(0, 3))}`,
      );
    }

    // 1c. Hover sweep perf benchmark on visible Tracks rows
    const hoverNodes = parseDumpTree(backend).filter(
      (n) => n.visible && (n.eventMask & 4) !== 0 && n.width > 200 && n.height >= 24 && n.height <= 60,
    );
    const hoverSample = hoverNodes.slice(0, 12);
    const hoverT0 = performance.now();
    if (backend?.SimulateEvent && hoverSample.length > 0) {
      for (let round = 0; round < 3; round++) {
        for (const row of hoverSample) {
          backend.SimulateEvent(row.nodeId, 'pointerenter', '{"pointerId":1}');
          backend.SimulateEvent(row.nodeId, 'pointerleave', '{"pointerId":1}');
        }
      }
    }
    const hoverSweepMs = Math.round((performance.now() - hoverT0) * 100) / 100;
    log(`Hover sweep perf: rows=${hoverSample.length} cycles=${hoverSample.length * 3} elapsedMs=${hoverSweepMs}`);

    // 1d. Albums virtual grid scroll verification
    settings.set('selectedCollectionPage', 2); // Albums tab
    await delay(350);
    const albumsInitialNodes = parseDumpTree(backend);
    const albumsScrollId = findLargestVisibleScrollNodeId(albumsInitialNodes);
    const albumScrollStops: Array<{ label: string; targetY: number; actualY: number }> = [];
    for (const stop of [
      { label: '03a-albums-scroll-y0', y: 0 },
      { label: '03b-albums-scroll-y360', y: 360 },
      { label: '03c-albums-scroll-y0-return', y: 0 },
    ]) {
      if (albumsScrollId > 0 && backend?.ScrollTo) {
        backend.ScrollTo(albumsScrollId, 0, stop.y, false);
      }
      await delay(320);
      await captureShot(stop.label);
      const actualY = albumsScrollId > 0 ? readScrollOffsetY(backend, albumsScrollId) : 0;
      albumScrollStops.push({ label: stop.label, targetY: stop.y, actualY });
      log(`Albums scroll ${stop.label}: scrollId=${albumsScrollId} targetY=${stop.y} actualY=${actualY}`);
    }

    // 2. Search typing via SimulateEvent + Escape clear
    settings.set('selectedCollectionPage', 3); // Tracks tab for clearest search filtering
    await delay(300);
    const beforeSearchNodes = parseDumpTree(backend);
    const searchInputId = findSearchInputNodeId(beforeSearchNodes);
    let searchSimulated = false;
    if (searchInputId > 0 && backend?.SimulateEvent) {
      searchSimulated = backend.SimulateEvent(searchInputId, 'textChange', JSON.stringify({ value: 'Neon' }));
    }
    if (!searchSimulated || !searchService.searchText()) {
      searchService.setSearchText('Neon');
    }
    await delay(300);
    const searchAfterType = searchService.searchText();
    await captureShot('07-search-filtered');

    // Clear search (Escape behavior)
    searchService.clear();
    if (searchInputId > 0 && backend?.SimulateEvent) {
      backend.SimulateEvent(searchInputId, 'textChange', JSON.stringify({ value: '' }));
    }
    await delay(300);
    const searchAfterClear = searchService.searchText();
    await captureShot('08-search-cleared');
    log(`Search test: inputNodeId=${searchInputId} simulated=${searchSimulated} typed="${searchAfterType}" cleared="${searchAfterClear}"`);

    // 3. Settings (Appearance, Behavior, Shortcuts)
    await router.navigateByUrl('/settings');
    const settingsNodes = await captureShot('09-settings-appearance');

    const behaviorNodeId = findClickableAncestorOrSelf(settingsNodes, findNodeByText(settingsNodes, 'Behavior'));
    if (behaviorNodeId > 0 && backend?.SimulateEvent) {
      backend.SimulateEvent(behaviorNodeId, 'tap', '{}');
    }
    const behaviorNodes = await captureShot('10-settings-behavior');

    const shortcutsNodeId = findClickableAncestorOrSelf(behaviorNodes, findNodeByText(behaviorNodes, 'Shortcuts'));
    if (shortcutsNodeId > 0 && backend?.SimulateEvent) {
      backend.SimulateEvent(shortcutsNodeId, 'tap', '{}');
    }
    await captureShot('11-settings-shortcuts');

    // 4. Manage Collection
    await router.navigateByUrl('/managecollection');
    await captureShot('12-manage-collection');

    // 5. Now Playing & Queue Drawer
    playback.setVolume(0);
    const seededTracks = collectionData.tracks();
    if (seededTracks.length > 0) {
      playback.addTracksToQueue(seededTracks);
    }
    await router.navigateByUrl('/nowplaying');
    await captureShot('13-now-playing');

    playerActions.openQueueDrawer();
    await captureShot('14-queue-drawer');
    playerActions.closeQueueDrawer();
    await delay(200);

    // 6. Light Theme & Dark Theme toggle
    await router.navigateByUrl('/collection');
    settings.set('selectedCollectionPage', 0);
    themes.setUseLightBackgroundTheme(true);
    await captureShot('15-light-theme');

    themes.setUseLightBackgroundTheme(false);
    await captureShot('16-dark-theme');

    let batchStats: Record<string, unknown> | null = null;
    try {
      const rawStats = backend?.GetBatchStatsJson?.();
      if (rawStats) {
        batchStats = JSON.parse(rawStats) as Record<string, unknown>;
      }
    } catch {
      batchStats = null;
    }

    // Write structured self-test report
    const reportPath = fs ? fs.combinePath([outDir, 'selftest-report.json']) : `${outDir}\\selftest-report.json`;
    const report = {
      completedAt: new Date().toISOString(),
      masonBackend: getActiveMasonBackendMode(),
      batchStats,
      searchInputId,
      searchSimulated,
      searchAfterType,
      searchAfterClear,
      seededTrackCount: seededTracks.length,
      tracksScrollId,
      scrollStops,
      albumsScrollId,
      albumScrollStops,
      hoverSweepRows: hoverSample.length,
      hoverSweepMs,
      tabTimingsMs,
      screenshots: shots,
    };
    fs?.writeText(reportPath, JSON.stringify(report, null, 2));
    log(`Completed ${shots.length} screenshots. Report written to ${reportPath}`);
  } catch (err) {
    exitCode = 1;
    console.error('[SelfTest] Fatal self-test error:', err);
  } finally {
    await delay(250);
    shell?.ExitSelfTest?.(exitCode);
  }
}
