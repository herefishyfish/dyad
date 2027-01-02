#!/usr/bin/env node
/**
 * Unified Linux / WSL2 GTK4 desktop launcher & zero-focus-steal self-test runner for Dyad Desktop.
 *
 * Boots the real Angular 21 Dyad Desktop webpack ESM bundle (`apps/desktop/dist/linux-app/bundle.mjs`)
 * natively on Linux GTK4 (WSLg / Wayland / X11) backed by modular `libmasonkit.so` (`MBAT` v1 via
 * `ns_mason_linux_batch.node`) and a real GTK4 window/screenshot host (`dyad_gtk4_host.node`).
 *
 * Works seamlessly both:
 *   - from Windows PowerShell / cmd (builds bundle if needed, delegates Linux execution into WSL2 Ubuntu)
 *   - directly inside Linux / WSL2 Ubuntu
 *
 * Usage:
 *   node scripts/run-dyad-linux.mjs
 *   node scripts/run-dyad-linux.mjs --selftest-out=tmp/dyad-linux-selftest --hidden
 *   node scripts/run-dyad-linux.mjs --rebuild --selftest-out=tmp/dyad-linux-selftest
 */

import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dyadRoot = path.resolve(__dirname, '..');
const desktopAppDir = path.join(dyadRoot, 'apps', 'desktop');
const nsNextRoot = process.env.NS_NEXT_ROOT || path.resolve(dyadRoot, '../../NativeScript/next');
const wslDistro = process.env.NS_WSL_DISTRO || 'Ubuntu';
const linuxBundleDir = path.join(desktopAppDir, 'dist', 'linux-app');
const linuxBundleEntry = path.join(linuxBundleDir, 'bundle.mjs');

const rawArgs = process.argv.slice(2);
let selftestOut = process.env.DYAD_SELFTEST_OUT || '';
let hidden = false;
let rebuild = false;
let buildOnly = false;
let width = 1000;
let height = 650;

for (let i = 0; i < rawArgs.length; i += 1) {
  const arg = rawArgs[i];
  if (arg === '--hidden') hidden = true;
  else if (arg === '--rebuild') rebuild = true;
  else if (arg === '--build-only') buildOnly = true;
  else if (arg.startsWith('--selftest-out=')) selftestOut = arg.slice('--selftest-out='.length).trim();
  else if (arg === '--selftest-out' && i + 1 < rawArgs.length) selftestOut = rawArgs[++i].trim();
  else if (arg.startsWith('--size=')) {
    const m = /^(\d+)x(\d+)$/i.exec(arg.slice('--size='.length).trim());
    if (m) {
      width = Math.max(640, Number.parseInt(m[1], 10));
      height = Math.max(480, Number.parseInt(m[2], 10));
    }
  }
}

function windowsToWslPath(rawPath) {
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed.startsWith('/')) return trimmed;
  const abs = path.resolve(trimmed);
  const match = /^([A-Za-z]):(?:[\\/](.*))?$/.exec(abs);
  if (!match) return abs.replace(/\\/g, '/');
  const drive = match[1].toLowerCase();
  const rest = (match[2] ?? '').replace(/\\/g, '/');
  return rest ? `/mnt/${drive}/${rest}` : `/mnt/${drive}`;
}

function shellQuote(arg) {
  return `'${String(arg).replace(/'/g, `'\\''`)}'`;
}

function latestMtimeMs(dir) {
  let latest = 0;
  if (!fs.existsSync(dir)) return latest;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = latestMtimeMs(full);
      if (sub > latest) latest = sub;
    } else if (entry.isFile() && /\.(ts|css|html|json)$/.test(entry.name)) {
      const m = fs.statSync(full).mtimeMs;
      if (m > latest) latest = m;
    }
  }
  return latest;
}

function ensureLinuxWebpackBundle() {
  const srcLatest = Math.max(
    latestMtimeMs(path.join(desktopAppDir, 'src')),
    fs.existsSync(path.join(dyadRoot, 'node_modules', '@nativescript', 'core', 'index.js'))
      ? fs.statSync(path.join(dyadRoot, 'node_modules', '@nativescript', 'core', 'index.js')).mtimeMs
      : 0,
  );
  const distMtime = fs.existsSync(linuxBundleEntry) ? fs.statSync(linuxBundleEntry).mtimeMs : 0;
  if (!rebuild && fs.existsSync(linuxBundleEntry) && distMtime >= srcLatest) {
    return;
  }
  console.log('[dyad/run-linux] Building Dyad Desktop Linux ESM webpack bundle...');
  const webpackBin = path.join(dyadRoot, 'node_modules', 'webpack', 'bin', 'webpack.js');
  const res = spawnSync(
    process.execPath,
    [
      webpackBin,
      '--env',
      'linux',
      '--env',
      'appPath=src',
      '--env',
      'appResourcesPath=App_Resources',
      '--output-path',
      linuxBundleDir,
    ],
    { cwd: desktopAppDir, stdio: 'inherit', env: process.env },
  );
  if (res.error || (res.status ?? 1) !== 0) {
    console.error(`[dyad/run-linux] Webpack Linux bundle failed (exit=${res.status ?? 1})`);
    process.exit(res.status ?? 1);
  }
}

// On Windows: build the Linux webpack bundle locally (fast, native Node), then invoke WSL2 Ubuntu
if (process.platform === 'win32') {
  ensureLinuxWebpackBundle();
  if (buildOnly) process.exit(0);

  const wslScript = windowsToWslPath(__filename);
  const wslRoot = windowsToWslPath(dyadRoot);
  const wslNsNext = windowsToWslPath(nsNextRoot);
  const forwarded = [`--size=${width}x${height}`];
  if (hidden) forwarded.push('--hidden');
  if (rebuild) forwarded.push('--rebuild');
  if (selftestOut) forwarded.push(`--selftest-out=${windowsToWslPath(selftestOut)}`);

  const bashCmd = [
    'if [ -d "$HOME/.nvm/versions/node" ]; then NVM_BIN=$(ls -d "$HOME"/.nvm/versions/node/v*/bin 2>/dev/null | sort -V | tail -n 1 || true); if [ -n "$NVM_BIN" ]; then export PATH="$NVM_BIN:$PATH"; fi; fi',
    `cd ${shellQuote(wslRoot)}`,
    `export NS_NEXT_ROOT=${shellQuote(wslNsNext)}`,
    'export DISPLAY="${DISPLAY:-:0}"',
    'export WAYLAND_DISPLAY="${WAYLAND_DISPLAY:-wayland-0}"',
    'export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"',
    ...(hidden || selftestOut ? ['export NS_NO_ACTIVATE=1'] : []),
    `exec node ${shellQuote(wslScript)} ${forwarded.map(shellQuote).join(' ')}`.trim(),
  ].join(' && ');

  const res = spawnSync('wsl', ['-d', wslDistro, '--', 'bash', '-lc', bashCmd], {
    cwd: dyadRoot,
    stdio: 'inherit',
    env: process.env,
  });
  if (res.error) {
    console.error(`[dyad/run-linux] Failed to invoke WSL (${wslDistro}):`, res.error.message);
    process.exit(1);
  }
  process.exit(res.status ?? 1);
}

// ---- Running natively on Linux / WSL2 ----
const nodeRequire = createRequire(import.meta.url);

function ensureGtk4HostAddon() {
  const srcPath = path.join(desktopAppDir, 'App_Resources', 'Linux', 'src', 'dyad_gtk4_host_napi.cpp');
  const buildDir = path.join(desktopAppDir, 'App_Resources', 'Linux', 'build');
  const outAddon = path.join(buildDir, 'dyad_gtk4_host.node');
  const napiIncludeDir = path.join(nsNextRoot, 'native', 'kernel-napi', 'include');
  const sharedDesktopDir = path.join(nsNextRoot, 'packages', 'hosts', 'core', 'native', 'desktop');

  const srcMtime = fs.existsSync(srcPath) ? fs.statSync(srcPath).mtimeMs : 0;
  const outMtime = fs.existsSync(outAddon) ? fs.statSync(outAddon).mtimeMs : 0;
  if (!rebuild && fs.existsSync(outAddon) && outMtime >= srcMtime) {
    return outAddon;
  }

  fs.mkdirSync(buildDir, { recursive: true });
  const cflags = spawnSync('pkg-config', ['--cflags', 'gtk4'], { encoding: 'utf8' })
    .stdout.trim()
    .split(/\s+/)
    .filter(Boolean);
  const libs = spawnSync('pkg-config', ['--libs', 'gtk4'], { encoding: 'utf8' })
    .stdout.trim()
    .split(/\s+/)
    .filter(Boolean);

  console.log(`[dyad/run-linux] Compiling GTK4 host addon -> ${outAddon}`);
  const res = spawnSync(
    process.env.CXX || 'g++',
    [
      '-O2',
      '-std=c++17',
      '-shared',
      '-fPIC',
      '-Wall',
      '-Wextra',
      '-Wno-unused-parameter',
      '-DBUILDING_NODE_EXTENSION',
      '-DNAPI_VERSION=8',
      `-I${napiIncludeDir}`,
      `-I${sharedDesktopDir}`,
      ...cflags,
      srcPath,
      '-o',
      outAddon,
      ...libs,
    ],
    { cwd: desktopAppDir, stdio: 'inherit' },
  );
  if (res.error || (res.status ?? 1) !== 0) {
    throw new Error(`Failed to compile dyad_gtk4_host.node (exit=${res.status ?? 1})`);
  }
  return outAddon;
}

/**
 * Parses `MASON_BATCH_PROTOCOL v1` (`MBAT`) command buffers alongside real `libmasonkit.so`
 * execution so `DumpTreeJson()` & `GetBatchStatsJson()` expose exact node/layout/text metrics
 * and `p95ExecMs` timing telemetry matching Windows `NsMasonBatchWinUIBackend`.
 */
function encodeLayoutRootBatch(nodeId, availWidth, availHeight, dpiScale = 1.0) {
  const buf = new ArrayBuffer(28);
  const view = new DataView(buf);
  view.setUint32(0, 0x4d424154, true); // "MBAT"
  view.setUint16(4, 1, true);
  view.setUint16(6, 0, true);
  view.setUint8(8, 0x0d); // OpLayoutRoot
  view.setUint8(9, 0);
  view.setUint16(10, 0, true);
  view.setUint32(12, nodeId >>> 0, true);
  view.setFloat32(16, availWidth, true);
  view.setFloat32(20, availHeight, true);
  view.setFloat32(24, dpiScale, true);
  return new Uint8Array(buf);
}

function mapKindToOpcode(kind) {
  switch (kind) {
    case 1: return 0xa1; // Text
    case 3: return 0xa2; // Image
    case 4: return 0xa3; // Scroll
    case 6: return 0xa4; // Input
    case 7: return 0xa5; // TextArea
    case 5: return 0xa6; // Button
    default: return 0xa0; // View
  }
}

function createTrackedLinuxBatchBridge(rawBridge, gtkHost, viewportW, viewportH) {
  const nodes = new Map();
  const childCount = new Map();
  let eventCb = null;
  let mountedRootId = 0;
  let batchExecCalls = 0;
  let batchCommandsExecuted = 0;
  let totalExecMs = 0;
  let lastExecMs = 0;
  let maxExecMs = 0;
  const execRing = new Float64Array(64);
  let execRingCount = 0;
  let execRingHead = 0;
  const utf8 = new TextDecoder('utf-8');
  const emptyBytes = new Uint8Array(0);

  const getNode = (id) => {
    let n = nodes.get(id);
    if (!n) {
      n = {
        nodeId: id,
        opcode: 0xa0,
        parentId: 0,
        text: '',
        fontFamily: 'OpenSans',
        opacity: 1,
        visible: true,
        eventMask: 0,
        scrollX: 0,
        scrollY: 0,
      };
      nodes.set(id, n);
    }
    return n;
  };

  const decodeStr = (strs, off, len) => {
    if (!strs || len <= 0 || off + len > strs.byteLength) return '';
    return utf8.decode(strs.subarray(off, off + len));
  };

  const trackBatch = (cmds, strs) => {
    if (!cmds || cmds.byteLength < 8) return 0;
    const view = new DataView(cmds.buffer, cmds.byteOffset, cmds.byteLength);
    if (view.getUint32(0, true) !== 0x4d424154) return 0;
    let pos = 8;
    let count = 0;
    while (pos + 8 <= cmds.byteLength) {
      const op = view.getUint8(pos);
      const extra = view.getUint16(pos + 2, true);
      const id = view.getUint32(pos + 4, true);
      let recLen = -1;
      switch (op) {
        case 0x01: recLen = 12; break; // OpCreateNode
        case 0x02: recLen = 8; break;  // OpDestroyNode
        case 0x03: recLen = 16; break; // OpInsertChild
        case 0x04: recLen = 12; break; // OpRemoveChild
        case 0x05: {                   // OpWriteStyleBytes
          if (pos + 12 > cmds.byteLength) return count;
          const byteLen = view.getUint16(pos + 10, true);
          recLen = 12 + ((byteLen + 3) & ~3);
          break;
        }
        case 0x06: recLen = 24; break; // OpCommitStyle
        case 0x07: recLen = 16; break; // OpApplyCssDecls
        case 0x08: recLen = 16; break; // OpSetText
        case 0x09: recLen = 16; break; // OpSetImageSrc
        case 0x0a: recLen = 20; break; // OpSetScrollOptions
        case 0x0b: recLen = 20; break; // OpSetInputProp
        case 0x0c: recLen = 12; break; // OpSetEventMask
        case 0x0d: recLen = 20; break; // OpLayoutRoot
        case 0x0e: recLen = 12; break; // OpSetPseudoState
        case 0x0f: recLen = 20; break; // OpSetAria
        default: return count;
      }
      if (pos + recLen > cmds.byteLength) return count;

      count += 1;
      if (op === 0x01) {
        const kind = cmds[pos + 8];
        getNode(id).opcode = mapKindToOpcode(kind);
      } else if (op === 0x02) {
        nodes.delete(id);
        childCount.delete(id);
        if (mountedRootId === id) mountedRootId = 0;
      } else if (op === 0x03) {
        const childId = view.getUint32(pos + 8, true);
        getNode(childId).parentId = id;
        childCount.set(id, (childCount.get(id) ?? 0) + 1);
      } else if (op === 0x04) {
        const childId = view.getUint32(pos + 8, true);
        const ch = nodes.get(childId);
        if (ch && ch.parentId === id) ch.parentId = 0;
      } else if (op === 0x07) {
        const css = decodeStr(strs, view.getUint32(pos + 8, true), view.getUint32(pos + 12, true));
        const n = getNode(id);
        if (/(?:^|;)\s*display\s*:\s*none\b/i.test(css) || /(?:^|;)\s*visibility\s*:\s*hidden\b/i.test(css)) {
          n.visible = false;
        } else if (/(?:^|;)\s*display\s*:/i.test(css) || /(?:^|;)\s*visibility\s*:\s*visible\b/i.test(css)) {
          n.visible = true;
        }
        const fm = /font-family\s*:\s*([^;]+)/i.exec(css);
        if (fm) n.fontFamily = fm[1].trim();
      } else if (op === 0x08) {
        getNode(id).text = decodeStr(strs, view.getUint32(pos + 8, true), view.getUint32(pos + 12, true));
      } else if (op === 0x0a) {
        const sx = view.getFloat32(pos + 12, true);
        const sy = view.getFloat32(pos + 16, true);
        const n = getNode(id);
        n.opcode = 0xa3;
        if ((extra & 1) !== 0) {
          n.scrollX = sx;
          n.scrollY = sy;
        }
      } else if (op === 0x0c) {
        getNode(id).eventMask = view.getUint32(pos + 8, true);
      }
      pos += recLen;
    }
    return count;
  };

  const ensureRootMountedAndLaidOut = () => {
    if (mountedRootId === 0 || !nodes.has(mountedRootId)) {
      let bestId = 0;
      let bestChildren = -1;
      for (const n of nodes.values()) {
        if (n.parentId === 0) {
          const cc = childCount.get(n.nodeId) ?? 0;
          if (cc > bestChildren || (bestId === 0 && cc >= 0)) {
            bestChildren = cc;
            bestId = n.nodeId;
          }
        }
      }
      if (bestId > 0) {
        const w = rawBridge.getWidget(bestId);
        if (w && gtkHost.mountWidget(w)) {
          mountedRootId = bestId;
        }
      }
    }
    if (mountedRootId > 0) {
      rawBridge.exec(encodeLayoutRootBatch(mountedRootId, viewportW, viewportH, 1.0), emptyBytes);
      gtkHost.pumpEvents(24);
    }
  };

  const computeP95 = () => {
    if (execRingCount === 0) return 0;
    const arr = Array.from(execRing.subarray(0, execRingCount)).sort((a, b) => a - b);
    const idx = Math.min(arr.length - 1, Math.floor(arr.length * 0.95));
    return Math.round(arr[idx] * 1000) / 1000;
  };

  return {
    get protocolVersion() { return rawBridge.protocolVersion ?? 1; },
    get libraryPath() { return rawBridge.libraryPath ?? ''; },
    get gtkInitialized() { return rawBridge.gtkInitialized ?? true; },
    get isDestroyed() { return rawBridge.isDestroyed; },
    exec(commands, strings = emptyBytes) {
      const t0 = process.hrtime.bigint();
      const res = rawBridge.exec(commands, strings);
      const elapsedMs = Number(process.hrtime.bigint() - t0) / 1e6;
      const cmdCount = trackBatch(commands, strings);
      batchExecCalls += 1;
      batchCommandsExecuted += cmdCount > 0 ? cmdCount : Math.max(0, res);
      totalExecMs += elapsedMs;
      lastExecMs = elapsedMs;
      if (elapsedMs > maxExecMs) maxExecMs = elapsedMs;
      execRing[execRingHead] = elapsedMs;
      execRingHead = (execRingHead + 1) % execRing.length;
      if (execRingCount < execRing.length) execRingCount += 1;
      if (mountedRootId === 0 && nodes.size > 4) {
        ensureRootMountedAndLaidOut();
      }
      return res;
    },
    ExecBatch(commands, strings = emptyBytes) {
      return this.exec(commands, strings);
    },
    getWidget(nodeId) { return rawBridge.getWidget(nodeId); },
    registerForeign(nodeId, widget) { return rawBridge.registerForeign(nodeId, widget); },
    getRect(nodeId) { return rawBridge.getRect(nodeId); },
    getScrollOffset(nodeId) {
      const live = rawBridge.getScrollOffset?.(nodeId);
      if (live && (live.x !== 0 || live.y !== 0)) return live;
      const tracked = nodes.get(nodeId);
      return tracked ? { x: tracked.scrollX, y: tracked.scrollY } : (live ?? { x: 0, y: 0 });
    },
    GetScrollOffsetJson(nodeId) {
      return JSON.stringify(this.getScrollOffset(nodeId) ?? { x: 0, y: 0 });
    },
    setPointerCapture(nodeId, pointerId) { return rawBridge.setPointerCapture?.(nodeId, pointerId) ?? false; },
    releasePointerCapture(nodeId, pointerId) { rawBridge.releasePointerCapture?.(nodeId, pointerId); },
    setEventCallback(cb) {
      eventCb = cb;
      rawBridge.setEventCallback?.(cb);
    },
    SimulateEvent(nodeId, eventType, payloadJson = '{}') {
      if (typeof eventCb === 'function') {
        eventCb(nodeId, eventType, payloadJson);
        return true;
      }
      return false;
    },
    DumpTreeJson() {
      ensureRootMountedAndLaidOut();
      const out = [];
      for (const n of nodes.values()) {
        const r = rawBridge.getRect(n.nodeId) || { x: 0, y: 0, width: 0, height: 0 };
        out.push({
          nodeId: n.nodeId,
          opcode: n.opcode,
          parentId: n.parentId,
          x: r.x,
          y: r.y,
          width: r.width,
          height: r.height,
          actualWidth: r.width,
          actualHeight: r.height,
          clipW: r.width > 0 ? r.width : -1,
          clipH: r.height > 0 ? r.height : -1,
          text: n.text,
          fontFamily: n.fontFamily || 'OpenSans',
          opacity: n.opacity,
          visible: n.visible,
          eventMask: n.eventMask,
        });
      }
      return JSON.stringify(out);
    },
    CaptureRootPng(pngPath) {
      ensureRootMountedAndLaidOut();
      return gtkHost.capturePng(pngPath);
    },
    GetConfiguredBackend() { return 'modular-linux-gtk4'; },
    GetBatchStatsJson() {
      return JSON.stringify({
        backend: 'modular',
        library: path.basename(rawBridge.libraryPath || 'libmasonkit.so'),
        initialized: true,
        protocolVersion: rawBridge.protocolVersion ?? 1,
        batchExecCalls,
        batchCommandsExecuted,
        liveNodes: nodes.size,
        totalExecMs: Math.round(totalExecMs * 1000) / 1000,
        lastExecMs: Math.round(lastExecMs * 1000) / 1000,
        maxExecMs: Math.round(maxExecMs * 1000) / 1000,
        p95ExecMs: computeP95(),
        rewriteCount: 0,
      });
    },
    gtkInit: () => rawBridge.gtkInit?.() ?? true,
    setPreflight: (v) => rawBridge.setPreflight?.(v),
    registerFonts: (d) => rawBridge.registerFonts?.(d) ?? false,
    fontsChanged: () => rawBridge.fontsChanged?.(),
    setAppFolder: (d) => rawBridge.setAppFolder?.(d),
    setUrlLoader: (cb) => rawBridge.setUrlLoader?.(cb),
    textureLoaded: (u, b) => rawBridge.textureLoaded?.(u, b),
    destroy() { rawBridge.destroy?.(); },
  };
}

async function runNativeLinux() {
  ensureLinuxWebpackBundle();
  if (buildOnly) process.exit(0);

  if (fs.existsSync('/mnt/wslg')) {
    if (!process.env.DISPLAY) process.env.DISPLAY = ':0';
    if (!process.env.WAYLAND_DISPLAY) process.env.WAYLAND_DISPLAY = 'wayland-0';
    if (!process.env.XDG_RUNTIME_DIR && typeof process.getuid === 'function') {
      process.env.XDG_RUNTIME_DIR = `/run/user/${process.getuid()}`;
    }
  }
  if (hidden || selftestOut) {
    process.env.NS_NO_ACTIVATE = '1';
    globalThis.__nsNoActivate = true;
  }

  let absSelftestOut = '';
  if (selftestOut) {
    absSelftestOut = path.resolve(selftestOut);
    fs.mkdirSync(absSelftestOut, { recursive: true });
    process.env.DYAD_SELFTEST_OUT = absSelftestOut;
  }

  const masonBatchAddonPath = path.join(nsNextRoot, 'packages', 'hosts', 'linux', 'build', 'ns_mason_linux_batch.node');
  const masonLibPath = [
    process.env.NS_MASON_LINUX_LIB,
    path.join(nsNextRoot, 'packages', 'layout', 'mason', 'linux', 'platforms', 'linux', 'lib', 'x64', 'libmasonkit.so'),
    path.join(dyadRoot, 'node_modules', '@nativescript', 'core', 'platforms', 'linux', 'lib', 'x64', 'libmasonkit.so'),
  ].find((p) => p && fs.existsSync(p));

  if (!fs.existsSync(masonBatchAddonPath) || !masonLibPath) {
    throw new Error(`Missing Linux Mason native artifacts: addon=${masonBatchAddonPath}, lib=${masonLibPath}`);
  }

  const gtkHostAddonPath = ensureGtk4HostAddon();
  const gtkHost = nodeRequire(gtkHostAddonPath);
  const masonBatchAddon = nodeRequire(masonBatchAddonPath);

  gtkHost.initWindow(width, height, hidden || Boolean(absSelftestOut));
  const rawBridge = masonBatchAddon.loadMasonLinuxBatch(masonLibPath, true);
  rawBridge.setAppFolder?.(linuxBundleDir);
  const fontsDir = path.join(linuxBundleDir, 'fonts');
  if (fs.existsSync(fontsDir)) {
    rawBridge.registerFonts?.(fontsDir);
    rawBridge.fontsChanged?.();
  }

  const trackedBridge = createTrackedLinuxBatchBridge(rawBridge, gtkHost, width, height);

  globalThis.require = nodeRequire;
  globalThis.__nsMasonLinuxBatch = trackedBridge;
  globalThis.MasonLinuxBatchBridge = trackedBridge;
  globalThis.__nsLinuxMountRoot = (widget) => {
    gtkHost.mountWidget(widget);
  };

  let pumpTimer = setInterval(() => {
    try {
      gtkHost.pumpEvents(16);
    } catch {
      // ignore during shutdown
    }
  }, 16);

  if (absSelftestOut) {
    const logPath = path.join(absSelftestOut, 'console.log');
    globalThis.__dyadSelfTestShell = {
      GetSelfTestOutputDir: () => absSelftestOut,
      EnsureBackgroundNoActivate: () => {
        globalThis.__nsNoActivate = true;
      },
      CaptureSelfTestPngAsync: async (pngPath) => {
        fs.mkdirSync(path.dirname(pngPath), { recursive: true });
        return trackedBridge.CaptureRootPng(pngPath);
      },
      AppendSelfTestConsoleLine: (line) => {
        try {
          fs.appendFileSync(logPath, `${new Date().toISOString()} ${line}\n`, 'utf8');
        } catch {
          // ignore
        }
      },
      WriteSelfTestText: (filePath, content) => {
        fs.mkdirSync(path.dirname(filePath), { recursive: true });
        fs.writeFileSync(filePath, content, 'utf8');
      },
      ExitSelfTest: (exitCode = 0) => {
        if (pumpTimer) {
          clearInterval(pumpTimer);
          pumpTimer = null;
        }
        try {
          trackedBridge.destroy();
          gtkHost.destroyWindow();
        } catch {
          // ignore
        }
        process.exit(exitCode);
      },
    };
  }

  console.log(
    `[dyad/run-linux] Launching Dyad Desktop Linux GTK4 (mason=${masonLibPath}, size=${width}x${height}, selftestOut=${absSelftestOut || 'off'})`,
  );

  await import(pathToFileURL(linuxBundleEntry).href);
}

runNativeLinux().catch((err) => {
  console.error('[dyad/run-linux] Fatal error:', err instanceof Error ? err.stack || err.message : err);
  process.exit(1);
});
