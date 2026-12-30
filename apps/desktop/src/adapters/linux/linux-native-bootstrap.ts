import { File, Folder, knownFolders } from '@nativescript/core';
import {
  PosixNativeDesktopShell,
  PosixNativeDiscordRpc,
  PosixNativeFileSystem,
  PosixNativeLogger,
  PosixNativePlatformInfo,
  PosixRustAudioBridge,
  PosixRustCoreDiagnostics,
  PosixRustDatabaseBridge,
  PosixRustImageBridge,
  PosixRustMetadataBridge,
  PosixShellEventHandler,
  PosixShellEventName,
} from './posix-rust-core.adapters';
import { DyadLinuxNativeHost } from './linux-adapters';

export interface MasonV2LinuxBridge {
  createNode(opcode: number): number;
  adoptWidget?(gtkWidget: unknown): number;
  destroyNode(nodeId: number): void;
  getWidget?(nodeId: number): unknown;
  appendChild(parentId: number, childId: number): void;
  insertChild(parentId: number, childId: number, index: number): void;
  removeChild(parentId: number, childId: number): void;
  setRoot?(nodeId: number): void;
  markDirty?(nodeId: number): void;
  layoutRoot?(rootId: number, width: number, height: number): void;
  applyCssBlock(nodeId: number, cssBlock: string): void;
  setOpacity?(nodeId: number, opacity: number): void;
  setClip?(nodeId: number, clip: boolean): void;
  setTransform?(nodeId: number, tx: number, ty: number, sx: number, sy: number, rotDeg: number): void;
  setText?(nodeId: number, text: string): void;
  setFontFamily?(nodeId: number, fontFamily: string): void;
  setImageSrc?(nodeId: number, src: string): void;
  setImageStretch?(nodeId: number, stretch: string): void;
  setScrollOptions?(nodeId: number, orientation: string, showIndicator: boolean): void;
  scrollTo?(nodeId: number, x: number, y: number, animated: boolean): void;
  getScrollOffset?(nodeId: number): { x: number; y: number } | null;
  setInputProps?(
    nodeId: number,
    text: string,
    hint: string,
    editable: boolean,
    secure: boolean,
    multiline: boolean,
    rows: number
  ): void;
  setInputText?(nodeId: number, text: string): void;
  setInputHint?(nodeId: number, hint: string): void;
  focusNode?(nodeId: number): void;
  blurNode?(nodeId: number): void;
  getRect?(nodeId: number): { x: number; y: number; width: number; height: number } | null;
  setPointerCapture?(nodeId: number, pointerId: number): boolean | number;
  releasePointerCapture?(nodeId: number, pointerId: number): void;
  setEventCallback?(cb: ((nodeId: number, eventType: string, payloadJson: string) => void) | null): void;
  enableEvents?(nodeId: number, eventMask: number): void;
  destroy?(): void;
}

interface LinuxInteropRuntime {
  stringFromCString?(ptr: unknown): string;
  bufferFromData?(ptr: unknown, length: number, free?: unknown): ArrayBuffer;
  callback?(fn: (...args: unknown[]) => unknown, sig: { returns: unknown; args: unknown[] }): unknown;
  Reference?: new (type: unknown, value?: unknown) => { value: unknown };
  types?: Record<string, unknown>;
}

interface LinuxBridgeGlobals {
  interop?: LinuxInteropRuntime;
  DyadLinuxNative?: DyadLinuxNativeHost;
  __nsMasonLinux?: MasonV2LinuxBridge;

  /* Mason v2 Linux GTK4 (`libns_mason_v2_gtk4.so`, exact 33 C ABI symbols) */
  ns_mason_linux_create?: () => unknown;
  ns_mason_linux_destroy?: (engine: unknown) => void;
  ns_mason_linux_create_node?: (engine: unknown, opcode: number) => number;
  ns_mason_linux_adopt_widget?: (engine: unknown, gtkWidget: unknown) => number;
  ns_mason_linux_destroy_node?: (engine: unknown, nodeId: number) => void;
  ns_mason_linux_get_widget?: (engine: unknown, nodeId: number) => unknown;
  ns_mason_linux_append_child?: (engine: unknown, parentId: number, childId: number) => void;
  ns_mason_linux_insert_child?: (engine: unknown, parentId: number, childId: number, index: number) => void;
  ns_mason_linux_remove_child?: (engine: unknown, parentId: number, childId: number) => void;
  ns_mason_linux_set_root?: (engine: unknown, nodeId: number) => void;
  ns_mason_linux_mark_dirty?: (engine: unknown, nodeId: number) => void;
  ns_mason_linux_layout_root?: (engine: unknown, rootId: number, width: number, height: number) => void;
  ns_mason_linux_apply_css_block?: (engine: unknown, nodeId: number, cssBlock: string) => void;
  ns_mason_linux_set_opacity?: (engine: unknown, nodeId: number, opacity: number) => void;
  ns_mason_linux_set_clip?: (engine: unknown, nodeId: number, clip: number) => void;
  ns_mason_linux_set_transform?: (
    engine: unknown,
    nodeId: number,
    tx: number,
    ty: number,
    sx: number,
    sy: number,
    rotDeg: number
  ) => void;
  ns_mason_linux_set_text?: (engine: unknown, nodeId: number, text: string) => void;
  ns_mason_linux_set_font_family?: (engine: unknown, nodeId: number, fontFamily: string) => void;
  ns_mason_linux_set_image_src?: (engine: unknown, nodeId: number, src: string) => void;
  ns_mason_linux_set_image_stretch?: (engine: unknown, nodeId: number, stretch: string) => void;
  ns_mason_linux_set_scroll_options?: (
    engine: unknown,
    nodeId: number,
    orientation: string,
    showIndicator: number
  ) => void;
  ns_mason_linux_scroll_to?: (
    engine: unknown,
    nodeId: number,
    x: number,
    y: number,
    animated: number
  ) => void;
  ns_mason_linux_get_scroll_offset?: (
    engine: unknown,
    nodeId: number,
    outX: unknown,
    outY: unknown
  ) => void;
  ns_mason_linux_set_input_props?: (
    engine: unknown,
    nodeId: number,
    text: string,
    hint: string,
    editable: number,
    secure: number,
    multiline: number,
    rows: number
  ) => void;
  ns_mason_linux_set_input_text?: (engine: unknown, nodeId: number, text: string) => void;
  ns_mason_linux_set_input_hint?: (engine: unknown, nodeId: number, hint: string) => void;
  ns_mason_linux_focus_node?: (engine: unknown, nodeId: number) => void;
  ns_mason_linux_blur_node?: (engine: unknown, nodeId: number) => void;
  ns_mason_linux_get_rect?: (engine: unknown, nodeId: number, outRect: unknown) => number | boolean;
  ns_mason_linux_set_pointer_capture?: (
    engine: unknown,
    nodeId: number,
    pointerId: number
  ) => number | boolean;
  ns_mason_linux_release_pointer_capture?: (engine: unknown, nodeId: number, pointerId: number) => void;
  ns_mason_linux_set_event_callback?: (engine: unknown, cb: unknown, userData: unknown) => void;
  ns_mason_linux_enable_events?: (engine: unknown, nodeId: number, eventMask: number) => void;

  dyad_linux_init?: (coreLibPath: string | null) => number;
  dyad_linux_shutdown?: () => void;
  dyad_linux_is_core_loaded?: () => boolean;
  dyad_linux_set_event_callback?: (cb: unknown, userData: unknown) => void;
  dyad_linux_free_string?: (ptr: unknown) => void;
  dyad_linux_free_bytes?: (ptr: unknown) => void;
  dyad_linux_core_version?: () => unknown;
  dyad_linux_core_last_error?: () => unknown;
  dyad_linux_runtime_summary?: () => unknown;

  dyad_linux_audio_play?: (filePath: string, replayGain: number) => number;
  dyad_linux_audio_start_paused?: (filePath: string, startSec: number, replayGain: number) => number;
  dyad_linux_audio_pause?: () => number;
  dyad_linux_audio_resume?: () => number;
  dyad_linux_audio_stop?: () => number;
  dyad_linux_audio_seek?: (seconds: number) => number;
  dyad_linux_audio_set_volume?: (volume: number, replayGain: number) => number;
  dyad_linux_audio_set_mute?: (muted: boolean) => number;
  dyad_linux_audio_set_playback_rate?: (rate: number) => number;
  dyad_linux_audio_set_transition_mode?: (mode: number, crossfadeSec: number) => number;
  dyad_linux_audio_preload_next?: (filePath: string, replayGain: number) => number;
  dyad_linux_audio_clear_preloaded?: () => number;
  dyad_linux_audio_set_eq_enabled?: (enabled: boolean) => number;
  dyad_linux_audio_set_eq_gains?: (gains: Float32Array, len: number) => number;
  dyad_linux_audio_get_devices_json?: () => unknown;
  dyad_linux_audio_set_output_device?: (deviceId: string) => number;
  dyad_linux_audio_get_status_json?: () => unknown;
  dyad_linux_audio_get_spectrum?: (outBuf: Uint8Array, outLen: number) => number;

  dyad_linux_db_open?: (dbPath: string) => number;
  dyad_linux_db_close?: () => number;
  dyad_linux_db_exec?: (sql: string) => number;
  dyad_linux_db_run_json?: (sql: string, paramsJson: string | null) => unknown;
  dyad_linux_db_query_all_json?: (sql: string, paramsJson: string | null) => unknown;
  dyad_linux_db_query_get_json?: (sql: string, paramsJson: string | null) => unknown;
  dyad_linux_db_begin_tx?: () => number;
  dyad_linux_db_commit_tx?: () => number;
  dyad_linux_db_rollback_tx?: () => number;

  dyad_linux_meta_read_json?: (filePath: string, skipPicture: boolean) => unknown;
  dyad_linux_meta_read_picture?: (filePath: string, outLen: unknown) => unknown;
  dyad_linux_meta_write_json?: (
    filePath: string,
    patchJson: string,
    pictureMode: number,
    picPtr: Uint8Array | null,
    picLen: number
  ) => number;

  dyad_linux_image_resize_bytes_to_jpeg?: (
    input: Uint8Array,
    inputLen: number,
    destPath: string,
    maxDim: number,
    quality: number
  ) => number;
  dyad_linux_image_resize_file_to_jpeg?: (
    srcPath: string,
    destPath: string,
    maxDim: number,
    quality: number
  ) => number;
  dyad_linux_image_extract_accent_color?: (imagePath: string) => unknown;
  dyad_linux_image_extract_accent_color_bytes?: (input: Uint8Array, inputLen: number) => unknown;

  dyad_linux_window_attach?: (gtkWindow: unknown) => boolean;
  dyad_linux_window_set_titlebar_mode?: (useSystemTitleBar: boolean) => void;
  dyad_linux_window_set_drag_rectangles_json?: (
    dragRectsJson: string,
    passthroughRectsJson: string | null
  ) => void;
  dyad_linux_window_begin_drag_move?: () => void;
  dyad_linux_window_minimize?: () => void;
  dyad_linux_window_is_maximized?: () => boolean;
  dyad_linux_window_is_fullscreen?: () => boolean;
  dyad_linux_window_toggle_maximize?: () => void;
  dyad_linux_window_hide?: () => void;
  dyad_linux_window_show_and_activate?: () => void;
  dyad_linux_window_close?: () => void;
  dyad_linux_window_confirm_close?: () => void;
  dyad_linux_window_set_always_on_top?: (alwaysOnTop: boolean) => void;
  dyad_linux_window_set_player_mode?: (
    mode: string,
    width: number,
    height: number,
    isMaximized: boolean,
    alwaysOnTop: boolean
  ) => void;
  dyad_linux_window_set_size?: (width: number, height: number, maximized: boolean) => void;
  dyad_linux_window_get_bounds_json?: () => unknown;

  dyad_linux_dialog_select_folder?: (title: string, cb: unknown, userData: unknown) => void;
  dyad_linux_dialog_select_file?: (
    title: string,
    extensions: unknown,
    extCount: number,
    cb: unknown,
    userData: unknown
  ) => void;
  dyad_linux_dialog_save_file?: (
    title: string,
    defaultName: string,
    extensions: unknown,
    extCount: number,
    cb: unknown,
    userData: unknown
  ) => void;
  dyad_linux_open_external_url?: (url: string) => number;
  dyad_linux_open_path?: (path: string) => number;
  dyad_linux_show_file_in_directory?: (filePath: string) => number;
  dyad_linux_move_file_to_trash?: (filePath: string) => number;

  dyad_linux_get_user_data_dir?: () => unknown;
  dyad_linux_get_cache_dir?: () => unknown;
  dyad_linux_get_logs_dir?: () => unknown;
  dyad_linux_get_music_dir?: () => unknown;
  dyad_linux_stat_json?: (path: string) => unknown;
  dyad_linux_write_text_atomic?: (filePath: string, content: string) => number;
  dyad_linux_logger_get_path?: () => unknown;
  dyad_linux_logger_log?: (level: string, message: string, caller: string) => void;

  dyad_linux_portal_should_use_dark_colors?: () => boolean;
  dyad_linux_portal_get_accent_color?: () => unknown;

  dyad_linux_mpris_start?: () => number;
  dyad_linux_mpris_stop?: () => void;
  dyad_linux_mpris_set_metadata?: (
    title: string,
    artist: string,
    album: string,
    artworkPath: string
  ) => void;
  dyad_linux_mpris_set_playback_state?: (
    state: string,
    positionSeconds: number,
    durationSeconds: number,
    rate: number
  ) => void;

  dyad_linux_tray_set_visible?: (visible: boolean, tooltip: string, invertIcon: boolean) => void;
  dyad_linux_tray_update_icon?: (invertIcon: boolean) => void;
  dyad_linux_tray_set_menu_labels?: (showLabel: string, exitLabel: string) => void;

  dyad_linux_discord_is_connected?: () => boolean;
  dyad_linux_discord_connect?: (clientId: string) => boolean;
  dyad_linux_discord_set_activity?: (
    details: string,
    state: string,
    largeImageKey: string,
    largeImageText: string,
    smallImageKey: string,
    smallImageText: string,
    startTs: number,
    endTs: number
  ) => boolean;
  dyad_linux_discord_clear_activity?: () => boolean;
  dyad_linux_discord_disconnect?: () => void;
}

function readCString(g: LinuxBridgeGlobals, ptr: unknown): string {
  if (!ptr) {
    return '';
  }
  if (typeof ptr === 'string') {
    return ptr;
  }
  const text = g.interop?.stringFromCString ? g.interop.stringFromCString(ptr) : String(ptr);
  return text ?? '';
}

function readAndFreeCString(g: LinuxBridgeGlobals, ptr: unknown): string {
  if (!ptr) {
    return '';
  }
  if (typeof ptr === 'string') {
    return ptr;
  }
  try {
    const text = g.interop?.stringFromCString ? g.interop.stringFromCString(ptr) : String(ptr);
    return text ?? '';
  } finally {
    g.dyad_linux_free_string?.(ptr);
  }
}

function checkRc(g: LinuxBridgeGlobals, rc: number | undefined, op: string): void {
  if (rc !== 0) {
    const err = readAndFreeCString(g, g.dyad_linux_core_last_error?.());
    throw new Error(`${op} failed (rc=${rc})${err ? `: ${err}` : ''}`);
  }
}

function walkDirectoryRecursive(dirPath: string, exts: Set<string> | null, out: string[]): void {
  if (!Folder.exists(dirPath)) {
    return;
  }
  const folder = Folder.fromPath(dirPath);
  const entities = folder.getEntitiesSync();
  for (const entity of entities) {
    if (Folder.exists(entity.path)) {
      walkDirectoryRecursive(entity.path, exts, out);
    } else if (!exts) {
      out.push(entity.path);
    } else {
      const dot = entity.name.lastIndexOf('.');
      const ext = dot >= 0 ? entity.name.slice(dot).toLowerCase() : '';
      if (exts.has(ext)) {
        out.push(entity.path);
      }
    }
  }
}

let cachedEventCallback: unknown = null;
let cachedMasonEventCallback: unknown = null;

/**
 * Detects flat `globalThis.ns_mason_linux_*` C-FFI symbols exported from
 * `libns_mason_v2_gtk4.so` (loaded by `@nativescript/linux` from
 * `platforms/linux/lib/x64/libns_mason_v2_gtk4.so`) and installs the
 * structured `globalThis.__nsMasonLinux` adapter matching
 * `@nativescript/core` / `packages/compat/src/mason-v2.ts`.
 *
 * Safe no-op on Windows, macOS, Android, iOS, Web, and unit tests.
 */
export function bootstrapLinuxMasonV2(): boolean {
  const g = globalThis as unknown as LinuxBridgeGlobals;
  if (g.__nsMasonLinux && typeof g.__nsMasonLinux.createNode === 'function') {
    return true;
  }
  if (
    typeof g.ns_mason_linux_create !== 'function' ||
    typeof g.ns_mason_linux_create_node !== 'function'
  ) {
    return false;
  }

  const engine = g.ns_mason_linux_create();
  if (!engine) {
    console.warn('[DyadLinux] ns_mason_linux_create() returned null');
    return false;
  }

  let destroyed = false;

  const bridge: MasonV2LinuxBridge = {
    createNode: (opcode) => Number(g.ns_mason_linux_create_node?.(engine, opcode) ?? 0) >>> 0,
    destroyNode: (nodeId) => void g.ns_mason_linux_destroy_node?.(engine, nodeId),
    appendChild: (parentId, childId) => void g.ns_mason_linux_append_child?.(engine, parentId, childId),
    insertChild: (parentId, childId, index) =>
      void g.ns_mason_linux_insert_child?.(engine, parentId, childId, index),
    removeChild: (parentId, childId) => void g.ns_mason_linux_remove_child?.(engine, parentId, childId),
    setRoot: (nodeId) => void g.ns_mason_linux_set_root?.(engine, nodeId),
    markDirty: (nodeId) => void g.ns_mason_linux_mark_dirty?.(engine, nodeId),
    layoutRoot: (rootId, width, height) =>
      void g.ns_mason_linux_layout_root?.(engine, rootId, width, height),
    applyCssBlock: (nodeId, cssBlock) => void g.ns_mason_linux_apply_css_block?.(engine, nodeId, cssBlock),
    setOpacity: (nodeId, opacity) => void g.ns_mason_linux_set_opacity?.(engine, nodeId, opacity),
    setClip: (nodeId, clip) => void g.ns_mason_linux_set_clip?.(engine, nodeId, clip ? 1 : 0),
    setTransform: (nodeId, tx, ty, sx, sy, rotDeg) =>
      void g.ns_mason_linux_set_transform?.(engine, nodeId, tx, ty, sx, sy, rotDeg),
    setText: (nodeId, text) => void g.ns_mason_linux_set_text?.(engine, nodeId, text),
    setFontFamily: (nodeId, fontFamily) =>
      void g.ns_mason_linux_set_font_family?.(engine, nodeId, fontFamily),
    setImageSrc: (nodeId, src) => void g.ns_mason_linux_set_image_src?.(engine, nodeId, src),
    setImageStretch: (nodeId, stretch) =>
      void g.ns_mason_linux_set_image_stretch?.(engine, nodeId, stretch),
    setScrollOptions: (nodeId, orientation, showIndicator) =>
      void g.ns_mason_linux_set_scroll_options?.(engine, nodeId, orientation, showIndicator ? 1 : 0),
    scrollTo: (nodeId, x, y, animated) =>
      void g.ns_mason_linux_scroll_to?.(engine, nodeId, x, y, animated ? 1 : 0),
    setInputProps: (nodeId, text, hint, editable, secure, multiline, rows) =>
      void g.ns_mason_linux_set_input_props?.(
        engine,
        nodeId,
        text,
        hint,
        editable ? 1 : 0,
        secure ? 1 : 0,
        multiline ? 1 : 0,
        rows
      ),
    setInputText: (nodeId, text) => void g.ns_mason_linux_set_input_text?.(engine, nodeId, text),
    setInputHint: (nodeId, hint) => void g.ns_mason_linux_set_input_hint?.(engine, nodeId, hint),
    focusNode: (nodeId) => void g.ns_mason_linux_focus_node?.(engine, nodeId),
    blurNode: (nodeId) => void g.ns_mason_linux_blur_node?.(engine, nodeId),
    releasePointerCapture: (nodeId, pointerId) =>
      void g.ns_mason_linux_release_pointer_capture?.(engine, nodeId, pointerId),
    setEventCallback: (cb) => {
      if (typeof g.ns_mason_linux_set_event_callback !== 'function') {
        return;
      }
      if (!cb) {
        cachedMasonEventCallback = null;
        g.ns_mason_linux_set_event_callback(engine, null, null);
        return;
      }
      if (g.interop?.callback && g.interop.types) {
        const voidType = g.interop.types['void'];
        const ptrType = g.interop.types['pointer'];
        const uint32Type = g.interop.types['uint32'] ?? g.interop.types['int32'] ?? ptrType;
        if (voidType && ptrType && uint32Type) {
          cachedMasonEventCallback = g.interop.callback(
            (nodeId: unknown, eventTypePtr: unknown, payloadPtr: unknown) => {
              const id = Number(nodeId) >>> 0;
              const eventType = readCString(g, eventTypePtr);
              const payloadJson = readCString(g, payloadPtr);
              if (eventType) {
                cb(id, eventType, payloadJson);
              }
            },
            { returns: voidType, args: [uint32Type, ptrType, ptrType, ptrType] }
          );
          g.ns_mason_linux_set_event_callback(engine, cachedMasonEventCallback, null);
          return;
        }
      }
      const directCb = (nodeId: unknown, eventTypePtr: unknown, payloadPtr: unknown) => {
        const id = Number(nodeId) >>> 0;
        const eventType = readCString(g, eventTypePtr);
        const payloadJson = readCString(g, payloadPtr);
        if (eventType) {
          cb(id, eventType, payloadJson);
        }
      };
      cachedMasonEventCallback = directCb;
      g.ns_mason_linux_set_event_callback(engine, directCb, null);
    },
    enableEvents: (nodeId, eventMask) => void g.ns_mason_linux_enable_events?.(engine, nodeId, eventMask),
    destroy: () => {
      if (destroyed) {
        return;
      }
      destroyed = true;
      cachedMasonEventCallback = null;
      g.ns_mason_linux_set_event_callback?.(engine, null, null);
      g.ns_mason_linux_destroy?.(engine);
      if (g.__nsMasonLinux === bridge) {
        delete g.__nsMasonLinux;
      }
    },
  };

  if (typeof g.ns_mason_linux_adopt_widget === 'function') {
    bridge.adoptWidget = (gtkWidget) => Number(g.ns_mason_linux_adopt_widget?.(engine, gtkWidget) ?? 0) >>> 0;
  }
  if (typeof g.ns_mason_linux_get_widget === 'function') {
    bridge.getWidget = (nodeId) => g.ns_mason_linux_get_widget?.(engine, nodeId);
  }
  if (typeof g.ns_mason_linux_get_scroll_offset === 'function') {
    bridge.getScrollOffset = (nodeId) => {
      const floatType = g.interop?.types?.['float'];
      if (g.interop?.Reference && floatType) {
        const xRef = new g.interop.Reference(floatType, 0);
        const yRef = new g.interop.Reference(floatType, 0);
        g.ns_mason_linux_get_scroll_offset?.(engine, nodeId, xRef, yRef);
        return {
          x: Number(xRef.value ?? 0) || 0,
          y: Number(yRef.value ?? 0) || 0,
        };
      }
      const xBuf = new Float32Array(1);
      const yBuf = new Float32Array(1);
      g.ns_mason_linux_get_scroll_offset?.(engine, nodeId, xBuf, yBuf);
      return {
        x: xBuf[0] || 0,
        y: yBuf[0] || 0,
      };
    };
  }
  if (typeof g.ns_mason_linux_get_rect === 'function') {
    bridge.getRect = (nodeId) => {
      const rectType = g.interop?.types?.['NsMasonLinuxRect'];
      if (g.interop?.Reference && rectType) {
        const rectRef = new g.interop.Reference(rectType);
        const ok = g.ns_mason_linux_get_rect?.(engine, nodeId, rectRef);
        if (ok !== 1 && ok !== true) {
          return null;
        }
        const val = rectRef.value as { x?: number; y?: number; width?: number; height?: number } | null;
        if (!val || typeof val !== 'object') {
          return null;
        }
        return {
          x: Number(val.x ?? 0) || 0,
          y: Number(val.y ?? 0) || 0,
          width: Number(val.width ?? 0) || 0,
          height: Number(val.height ?? 0) || 0,
        };
      }
      const rectBuf = new Float32Array(4);
      const ok = g.ns_mason_linux_get_rect?.(engine, nodeId, rectBuf);
      if (ok !== 1 && ok !== true) {
        return null;
      }
      return {
        x: rectBuf[0] || 0,
        y: rectBuf[1] || 0,
        width: rectBuf[2] || 0,
        height: rectBuf[3] || 0,
      };
    };
  }
  if (typeof g.ns_mason_linux_set_pointer_capture === 'function') {
    bridge.setPointerCapture = (nodeId, pointerId) => {
      const ok = g.ns_mason_linux_set_pointer_capture?.(engine, nodeId, pointerId);
      return ok === 1 || ok === true;
    };
  }

  g.__nsMasonLinux = bridge;
  return true;
}

/**
 * Wires `@nativescript/linux` C-FFI symbols exported from `libdyad_linux_bridge.so`
 * (and dynamically loaded `libdyad_core.so`) onto `globalThis.DyadLinuxNative`,
 * and initializes Mason v2 GTK4 (`globalThis.__nsMasonLinux`) when
 * `libns_mason_v2_gtk4.so` FFI symbols are present.
 * Safe no-op on Windows, macOS, Android, iOS, Web, and unit tests.
 */
export function bootstrapLinuxNativeHost(): boolean {
  bootstrapLinuxMasonV2();

  const g = globalThis as unknown as LinuxBridgeGlobals;
  if (g.DyadLinuxNative) {
    return true;
  }
  if (typeof g.dyad_linux_init !== 'function') {
    return false;
  }

  const rc = g.dyad_linux_init(null);
  if (rc !== 0 || !g.dyad_linux_is_core_loaded?.()) {
    const err = readAndFreeCString(g, g.dyad_linux_core_last_error?.());
    console.warn(`[DyadLinux] dyad_linux_init failed (rc=${rc})${err ? `: ${err}` : ''}`);
    return false;
  }

  const listeners = new Map<PosixShellEventName, Set<PosixShellEventHandler>>();
  const dispatchEvent = (name: string, payload: string): void => {
    const set = listeners.get(name as PosixShellEventName);
    if (!set) {
      return;
    }
    for (const handler of Array.from(set)) {
      try {
        handler(payload);
      } catch (err) {
        console.error(`[DyadLinux] Event handler error (${name}):`, err);
      }
    }
  };

  if (typeof g.dyad_linux_set_event_callback === 'function') {
    if (g.interop?.callback && g.interop.types) {
      try {
        const ptrType = g.interop.types['pointer'];
        const voidType = g.interop.types['void'];
        if (ptrType && voidType) {
          cachedEventCallback = g.interop.callback(
            (namePtr: unknown, payloadPtr: unknown) => {
              const name =
                typeof namePtr === 'string'
                  ? namePtr
                  : namePtr && g.interop?.stringFromCString
                    ? g.interop.stringFromCString(namePtr)
                    : '';
              const payload =
                typeof payloadPtr === 'string'
                  ? payloadPtr
                  : payloadPtr && g.interop?.stringFromCString
                    ? g.interop.stringFromCString(payloadPtr)
                    : '';
              if (name) {
                dispatchEvent(name, payload);
              }
            },
            { returns: voidType, args: [ptrType, ptrType, ptrType] }
          );
          g.dyad_linux_set_event_callback(cachedEventCallback, null);
        }
      } catch (err) {
        console.warn('[DyadLinux] Failed wiring native event callback:', err);
      }
    } else {
      const directCb = (namePtr: unknown, payloadPtr: unknown) => {
        const name = readCString(g, namePtr);
        const payload = readCString(g, payloadPtr);
        if (name) {
          dispatchEvent(name, payload);
        }
      };
      cachedEventCallback = directCb;
      g.dyad_linux_set_event_callback(directCb, null);
    }
  }

  const core: PosixRustCoreDiagnostics = {
    getVersion: () => readAndFreeCString(g, g.dyad_linux_core_version?.()),
    getLastError: () => readAndFreeCString(g, g.dyad_linux_core_last_error?.()),
  };

  const audio: PosixRustAudioBridge = {
    play: (filePath, replayGainMultiplier = 1) =>
      checkRc(g, g.dyad_linux_audio_play?.(filePath, replayGainMultiplier), 'audio.play'),
    startPaused: (filePath, startSeconds, replayGainMultiplier = 1) =>
      checkRc(
        g,
        g.dyad_linux_audio_start_paused?.(filePath, startSeconds, replayGainMultiplier),
        'audio.startPaused'
      ),
    pause: () => void g.dyad_linux_audio_pause?.(),
    resume: () => checkRc(g, g.dyad_linux_audio_resume?.(), 'audio.resume'),
    stop: () => void g.dyad_linux_audio_stop?.(),
    seek: (seconds) => checkRc(g, g.dyad_linux_audio_seek?.(seconds), 'audio.seek'),
    setVolume: (volume, replayGainMultiplier = -1) =>
      void g.dyad_linux_audio_set_volume?.(volume, replayGainMultiplier),
    setMute: (muted) => void g.dyad_linux_audio_set_mute?.(muted),
    setPlaybackRate: (rate) => void g.dyad_linux_audio_set_playback_rate?.(rate),
    setTransitionMode: (mode, crossfadeSeconds) =>
      void g.dyad_linux_audio_set_transition_mode?.(mode, crossfadeSeconds),
    preloadNext: (filePath, replayGainMultiplier = 1) =>
      void g.dyad_linux_audio_preload_next?.(filePath, replayGainMultiplier),
    clearPreloaded: () => void g.dyad_linux_audio_clear_preloaded?.(),
    setEqualizerEnabled: (enabled) => void g.dyad_linux_audio_set_eq_enabled?.(enabled),
    setEqualizerGains: (gainsDb) => {
      const f32 = new Float32Array(gainsDb);
      g.dyad_linux_audio_set_eq_gains?.(f32, f32.length);
    },
    getDevicesJson: () => readAndFreeCString(g, g.dyad_linux_audio_get_devices_json?.()) || '[]',
    setOutputDevice: (deviceId) =>
      checkRc(g, g.dyad_linux_audio_set_output_device?.(deviceId), 'audio.setOutputDevice'),
    getStatusJson: () => readAndFreeCString(g, g.dyad_linux_audio_get_status_json?.()) || '{}',
    getSpectrum: (length = 128) => {
      const buf = new Uint8Array(length);
      g.dyad_linux_audio_get_spectrum?.(buf, length);
      return buf;
    },
  };

  const database: PosixRustDatabaseBridge = {
    open: (dbPath) => checkRc(g, g.dyad_linux_db_open?.(dbPath), 'database.open'),
    close: () => void g.dyad_linux_db_close?.(),
    exec: (sql) => checkRc(g, g.dyad_linux_db_exec?.(sql), 'database.exec'),
    runJson: (sql, paramsJson = null) => {
      const ptr = g.dyad_linux_db_run_json?.(sql, paramsJson);
      if (!ptr) {
        const err = readAndFreeCString(g, g.dyad_linux_core_last_error?.());
        throw new Error(`database.runJson failed${err ? `: ${err}` : ''}`);
      }
      return readAndFreeCString(g, ptr);
    },
    queryAllJson: (sql, paramsJson = null) => {
      const ptr = g.dyad_linux_db_query_all_json?.(sql, paramsJson);
      if (!ptr) {
        const err = readAndFreeCString(g, g.dyad_linux_core_last_error?.());
        throw new Error(`database.queryAllJson failed${err ? `: ${err}` : ''}`);
      }
      return readAndFreeCString(g, ptr);
    },
    queryGetJson: (sql, paramsJson = null) => {
      const ptr = g.dyad_linux_db_query_get_json?.(sql, paramsJson);
      if (!ptr) {
        return 'null';
      }
      return readAndFreeCString(g, ptr);
    },
    beginTx: () => checkRc(g, g.dyad_linux_db_begin_tx?.(), 'database.beginTx'),
    commitTx: () => checkRc(g, g.dyad_linux_db_commit_tx?.(), 'database.commitTx'),
    rollbackTx: () => void g.dyad_linux_db_rollback_tx?.(),
  };

  const metadata: PosixRustMetadataBridge = {
    readJson: (filePath, skipPicture = false) =>
      readAndFreeCString(g, g.dyad_linux_meta_read_json?.(filePath, skipPicture)) || '{}',
    readPicture: (filePath) => {
      if (!g.dyad_linux_meta_read_picture || !g.interop?.Reference || !g.interop.types || !g.interop.bufferFromData) {
        return null;
      }
      const lenType = g.interop.types['uint64'] ?? g.interop.types['uintptr'];
      const lenRef = new g.interop.Reference(lenType, 0);
      const ptr = g.dyad_linux_meta_read_picture(filePath, lenRef);
      const len = Number(lenRef.value ?? 0);
      if (!ptr || len <= 0) {
        if (ptr) {
          g.dyad_linux_free_bytes?.(ptr);
        }
        return null;
      }
      const view = new Uint8Array(g.interop.bufferFromData(ptr, len));
      const copy = view.slice();
      g.dyad_linux_free_bytes?.(ptr);
      return copy;
    },
    writeJson: (filePath, patchJson, pictureMode = 0, pictureBytes = null) =>
      checkRc(
        g,
        g.dyad_linux_meta_write_json?.(
          filePath,
          patchJson,
          pictureMode,
          pictureBytes ?? null,
          pictureBytes ? pictureBytes.byteLength : 0
        ),
        'metadata.writeJson'
      ),
  };

  const image: PosixRustImageBridge = {
    resizeBytesToJpegFile: (inputBytes, destPath, maxDimension = 500, quality = 85) =>
      checkRc(
        g,
        g.dyad_linux_image_resize_bytes_to_jpeg?.(
          inputBytes,
          inputBytes.byteLength,
          destPath,
          maxDimension,
          quality
        ),
        'image.resizeBytesToJpegFile'
      ),
    resizeFileToJpegFile: (srcPath, destPath, maxDimension = 500, quality = 85) =>
      checkRc(
        g,
        g.dyad_linux_image_resize_file_to_jpeg?.(srcPath, destPath, maxDimension, quality),
        'image.resizeFileToJpegFile'
      ),
    extractAccentColor: (imagePath) =>
      readAndFreeCString(g, g.dyad_linux_image_extract_accent_color?.(imagePath)),
    extractAccentColorBytes: (inputBytes) =>
      readAndFreeCString(
        g,
        g.dyad_linux_image_extract_accent_color_bytes?.(inputBytes, inputBytes.byteLength)
      ),
  };

  const runFileDialog = (
    invoke: (cbPtr: unknown) => void
  ): Promise<string> =>
    new Promise<string>((resolve) => {
      if (!g.interop?.callback || !g.interop.types) {
        resolve('');
        return;
      }
      const ptrType = g.interop.types['pointer'];
      const voidType = g.interop.types['void'];
      const cb = g.interop.callback(
        (pathPtr: unknown) => {
          const selected =
            typeof pathPtr === 'string'
              ? pathPtr
              : pathPtr && g.interop?.stringFromCString
                ? g.interop.stringFromCString(pathPtr)
                : '';
          resolve(selected ?? '');
        },
        { returns: voidType, args: [ptrType, ptrType] }
      );
      invoke(cb);
    });

  const fileSystem: PosixNativeFileSystem = {
    getUserDataDir: () => readAndFreeCString(g, g.dyad_linux_get_user_data_dir?.()),
    getCacheDir: () => readAndFreeCString(g, g.dyad_linux_get_cache_dir?.()),
    getLogsDir: () => readAndFreeCString(g, g.dyad_linux_get_logs_dir?.()),
    getMusicDir: () => readAndFreeCString(g, g.dyad_linux_get_music_dir?.()),
    getAppBaseDir: () => {
      try {
        return knownFolders.currentApp().path;
      } catch {
        return '.';
      }
    },
    exists: (p) => File.exists(p) || Folder.exists(p),
    statJson: (p) => readAndFreeCString(g, g.dyad_linux_stat_json?.(p)) || '{"exists":false}',
    ensureDir: (dirPath) => {
      Folder.fromPath(dirPath);
    },
    getFilesInDirectory: (dirPath) => {
      if (!Folder.exists(dirPath)) {
        return [];
      }
      return Folder.fromPath(dirPath)
        .getEntitiesSync()
        .filter((e) => !Folder.exists(e.path))
        .map((e) => e.path);
    },
    getFilesInDirectoryJsonAsync: async (dirPath) => {
      const files = Folder.exists(dirPath)
        ? Folder.fromPath(dirPath)
            .getEntitiesSync()
            .filter((e) => !Folder.exists(e.path))
            .map((e) => e.path)
        : [];
      return JSON.stringify({ files, errors: [] });
    },
    getDirectoriesInDirectoryJsonAsync: async (dirPath) => {
      const directories = Folder.exists(dirPath)
        ? Folder.fromPath(dirPath)
            .getEntitiesSync()
            .filter((e) => Folder.exists(e.path))
            .map((e) => e.path)
        : [];
      return JSON.stringify({ directories, errors: [] });
    },
    walkDirectoryJsonAsync: async (dirPath, extensions) => {
      const extSet =
        extensions && extensions.length > 0
          ? new Set(extensions.map((e) => (e.startsWith('.') ? e.toLowerCase() : `.${e.toLowerCase()}`)))
          : null;
      const files: string[] = [];
      walkDirectoryRecursive(dirPath, extSet, files);
      return JSON.stringify(files);
    },
    readText: (filePath) => File.fromPath(filePath).readTextSync(),
    readBytes: (filePath) => {
      const raw = File.fromPath(filePath).readSync();
      if (raw instanceof Uint8Array) {
        return raw;
      }
      if (raw instanceof ArrayBuffer) {
        return new Uint8Array(raw);
      }
      return new Uint8Array(0);
    },
    writeText: (filePath, text) => File.fromPath(filePath).writeTextSync(text),
    writeTextAtomic: (filePath, text) =>
      checkRc(g, g.dyad_linux_write_text_atomic?.(filePath, text), 'fileSystem.writeTextAtomic'),
    writeBytes: (filePath, bytes) => {
      File.fromPath(filePath).writeSync(bytes);
    },
    copyFile: (src, dest) => {
      const bytes = File.fromPath(src).readSync();
      File.fromPath(dest).writeSync(bytes);
    },
    moveFile: (src, dest) => {
      const bytes = File.fromPath(src).readSync();
      File.fromPath(dest).writeSync(bytes);
      if (File.exists(src)) {
        File.fromPath(src).removeSync();
      }
    },
    deleteFileIfExists: (filePath) => {
      if (File.exists(filePath)) {
        File.fromPath(filePath).removeSync();
      }
    },
    deleteDirectoryRecursively: (dirPath) => {
      if (Folder.exists(dirPath)) {
        Folder.fromPath(dirPath).removeSync();
      }
    },
    moveFileToTrashAsync: async (filePath) => {
      checkRc(g, g.dyad_linux_move_file_to_trash?.(filePath), 'fileSystem.moveFileToTrash');
    },
    openExternalUrlAsync: async (url) => {
      g.dyad_linux_open_external_url?.(url);
    },
    openPathAsync: async (p) => {
      g.dyad_linux_open_path?.(p);
    },
    showFileInDirectory: (filePath) => {
      g.dyad_linux_show_file_in_directory?.(filePath);
    },
    showSelectFolderDialogAsync: (title = 'Select Folder') =>
      runFileDialog((cb) => g.dyad_linux_dialog_select_folder?.(title, cb, null)),
    showSelectFileDialogAsync: (title = 'Select File') =>
      runFileDialog((cb) => g.dyad_linux_dialog_select_file?.(title, null, 0, cb, null)),
    showSaveFileDialogAsync: (title = 'Save File', defaultFileName = '') =>
      runFileDialog((cb) =>
        g.dyad_linux_dialog_save_file?.(title, defaultFileName, null, 0, cb, null)
      ),
  };

  let attached = false;
  let mprisStarted = false;
  const ensureMpris = (): void => {
    if (!mprisStarted) {
      mprisStarted = true;
      g.dyad_linux_mpris_start?.();
    }
  };

  const shell: PosixNativeDesktopShell = {
    get isAttached() {
      return attached;
    },
    addListener: (event, handler) => {
      if (!listeners.has(event)) {
        listeners.set(event, new Set());
      }
      listeners.get(event)!.add(handler);
    },
    removeListener: (event, handler) => {
      listeners.get(event)?.delete(handler);
    },
    attach: (rootView) => {
      attached = Boolean(g.dyad_linux_window_attach?.(rootView));
      return attached;
    },
    setTitleBarMode: (useSystemTitleBar) => void g.dyad_linux_window_set_titlebar_mode?.(useSystemTitleBar),
    setDragRectanglesJson: (dragRectsJson, passthroughRectsJson = null) =>
      void g.dyad_linux_window_set_drag_rectangles_json?.(
        dragRectsJson ?? '[]',
        passthroughRectsJson ?? null
      ),
    beginDragMove: () => void g.dyad_linux_window_begin_drag_move?.(),
    minimize: () => void g.dyad_linux_window_minimize?.(),
    isMaximized: () => Boolean(g.dyad_linux_window_is_maximized?.()),
    isFullScreen: () => Boolean(g.dyad_linux_window_is_fullscreen?.()),
    toggleMaximize: () => void g.dyad_linux_window_toggle_maximize?.(),
    hide: () => void g.dyad_linux_window_hide?.(),
    showAndActivate: () => void g.dyad_linux_window_show_and_activate?.(),
    close: () => void g.dyad_linux_window_close?.(),
    confirmClose: () => void g.dyad_linux_window_confirm_close?.(),
    setAlwaysOnTop: (alwaysOnTop) => void g.dyad_linux_window_set_always_on_top?.(alwaysOnTop),
    setPlayerMode: (mode, boundsJson, alwaysOnTop = false) => {
      let width = mode === 'cover' ? 350 : 1000;
      let height = mode === 'cover' ? 430 : 650;
      let isMaximized = false;
      if (boundsJson) {
        try {
          const parsed = JSON.parse(boundsJson) as { width?: number; height?: number; isMaximized?: boolean };
          if (typeof parsed.width === 'number' && parsed.width > 0) width = parsed.width;
          if (typeof parsed.height === 'number' && parsed.height > 0) height = parsed.height;
          isMaximized = Boolean(parsed.isMaximized);
        } catch {
          // Ignore malformed JSON
        }
      }
      g.dyad_linux_window_set_player_mode?.(mode, width, height, isMaximized, alwaysOnTop);
    },
    getWindowBoundsJson: () =>
      readAndFreeCString(g, g.dyad_linux_window_get_bounds_json?.()) ||
      '{"x":0,"y":0,"width":1000,"height":650,"isMaximized":false}',
    setWindowBounds: (_x, _y, width, height, maximized) =>
      void g.dyad_linux_window_set_size?.(width, height, maximized),
    setMediaMetadata: (title, artist, album, artworkPath) => {
      ensureMpris();
      g.dyad_linux_mpris_set_metadata?.(title, artist, album, artworkPath ?? '');
    },
    setMediaPlaybackState: (state, positionSeconds = 0, durationSeconds = 0, playbackRate = 1) => {
      ensureMpris();
      g.dyad_linux_mpris_set_playback_state?.(state, positionSeconds, durationSeconds, playbackRate);
    },
    setTrayMenuLabels: (showLabel, exitLabel) =>
      void g.dyad_linux_tray_set_menu_labels?.(showLabel, exitLabel),
    setTrayVisible: (visible, tooltip = 'Dyad', invertIcon = false) =>
      void g.dyad_linux_tray_set_visible?.(visible, tooltip, invertIcon),
    updateTrayIcon: (invertIcon) => void g.dyad_linux_tray_update_icon?.(invertIcon),
    shouldUseDarkColors: () => Boolean(g.dyad_linux_portal_should_use_dark_colors?.() ?? true),
    getSystemAccentColor: () =>
      readAndFreeCString(g, g.dyad_linux_portal_get_accent_color?.()) || '#1d7dd4',
    consumeInitialFilesJson: () => '[]',
  };

  const discordRpc: PosixNativeDiscordRpc = {
    get isConnected() {
      return Boolean(g.dyad_linux_discord_is_connected?.());
    },
    connectAsync: async (clientId) => Boolean(g.dyad_linux_discord_connect?.(clientId)),
    setActivityAsync: async (
      details,
      state,
      largeImageKey = '',
      largeImageText = '',
      smallImageKey = '',
      smallImageText = '',
      startTimestampSec = 0,
      endTimestampSec = 0
    ) =>
      Boolean(
        g.dyad_linux_discord_set_activity?.(
          details,
          state,
          largeImageKey,
          largeImageText,
          smallImageKey,
          smallImageText,
          startTimestampSec,
          endTimestampSec
        )
      ),
    clearActivityAsync: async () => Boolean(g.dyad_linux_discord_clear_activity?.()),
    disconnect: () => void g.dyad_linux_discord_disconnect?.(),
  };

  const logger: PosixNativeLogger = {
    getLogFilePath: () => readAndFreeCString(g, g.dyad_linux_logger_get_path?.()),
    log: (level, message, caller = '') => void g.dyad_linux_logger_log?.(level, message, caller),
    info: (message, caller = '') => void g.dyad_linux_logger_log?.('INFO', message, caller),
    warn: (message, caller = '') => void g.dyad_linux_logger_log?.('WARN', message, caller),
    error: (message, caller = '') => void g.dyad_linux_logger_log?.('ERROR', message, caller),
  };

  const platformInfo: PosixNativePlatformInfo = {
    getRuntimeSummary: () =>
      readAndFreeCString(g, g.dyad_linux_runtime_summary?.()) || 'GTK4 · @nativescript/linux',
    getOsVersion: () => 'Linux (GTK4)',
    getArch: () => 'x64',
  };

  g.DyadLinuxNative = {
    toolkit: 'gtk4',
    core,
    audio,
    database,
    metadata,
    image,
    shell,
    fileSystem,
    discordRpc,
    logger,
    platformInfo,
  };

  console.log(
    `[DyadLinux] Native bridge initialized: ${platformInfo.getRuntimeSummary()} · rust-core ${core.getVersion()}`
  );
  return true;
}
