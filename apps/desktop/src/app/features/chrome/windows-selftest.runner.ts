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
  CaptureRootPng?: (pngPath: string) => string;
}

function getSelfTestShell(): SelfTestShellBridge | undefined {
  const g = globalThis as unknown as {
    Dyad?: { Native?: { DyadDesktopShell?: { Instance?: SelfTestShellBridge } } };
  };
  return g.Dyad?.Native?.DyadDesktopShell?.Instance;
}

function getMasonWinUIBackend(): MasonWinUIBackendBridge | undefined {
  const g = globalThis as unknown as {
    NativeScript?: { Experiment?: { MasonV2?: { NsMasonWinUIBackend?: MasonWinUIBackendBridge } } };
  };
  return g.NativeScript?.Experiment?.MasonV2?.NsMasonWinUIBackend;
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

  if (trackRepo.getAllTracks().length > 0) {
    return;
  }

  const musicRoot = system.getMusicDirectory();
  const demoDir = fs.combinePath([musicRoot, 'DyadDemo']);
  fs.ensureDir(demoDir);

  const folder = folderRepo.getFolderByPath(demoDir) ?? folderRepo.addFolder(demoDir, 1);

  const demoTracks = [
    {
      fileName: '01 - Midnight Signal.flac',
      title: 'Midnight Signal',
      artists: ['Aurora Pulse'],
      album: 'Midnight Signal',
      genres: ['Synthwave'],
      year: 2024,
      trackNumber: 1,
      trackCount: 2,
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
      trackCount: 2,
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
      trackCount: 2,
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
      trackCount: 2,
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
      trackCount: 2,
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
      trackCount: 2,
      durationMs: 285000,
      love: 0,
      playCount: 4,
    },
  ];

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
    for (const tab of tabPlan) {
      settings.set('selectedCollectionPage', tab.index);
      await captureShot(tab.shot);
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

    // Write structured self-test report
    const reportPath = fs ? fs.combinePath([outDir, 'selftest-report.json']) : `${outDir}\\selftest-report.json`;
    const report = {
      completedAt: new Date().toISOString(),
      searchInputId,
      searchSimulated,
      searchAfterType,
      searchAfterClear,
      seededTrackCount: seededTracks.length,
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
