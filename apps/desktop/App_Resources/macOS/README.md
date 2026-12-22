# macOS Desktop Native Bridge (`@nativescript/macos` + AppKit + Rust `libdyad_core.dylib`)

This directory contains the native Objective-C++ / AppKit host bridge and bundle metadata for Dyad on macOS:

- `src/DyadMacBridge.h` / `src/DyadMacBridge.mm` — Native bridge linking `libdyad_core.dylib` (`dyad_core.h`) that provides:
  - Direct C-ABI Rust core wrappers (`DyadMacCoreNative`, `DyadMacAudioBridge`, `DyadMacDatabaseBridge`, `DyadMacMetadataBridge`, `DyadMacImageBridge`) over CoreAudio (CPAL), Symphonia/Opus, rusqlite, Lofty, and image processing.
  - AppKit `NSWindow` shell (`NSWindowStyleMaskFullSizeContentView`, `titlebarAppearsTransparent`, traffic-light inset, minimize/zoom/close/hide/activate, `1000×650` Full vs `350×430` Cover Player with `NSFloatingWindowLevel` always-on-top, native full-screen observer).
  - `NSOpenPanel` / `NSSavePanel` with `UTType` extension filters, `NSWorkspace` (`openURL:`, `activateFileViewerSelectingURLs:` Reveal in Finder, `trashItemAtURL:`).
  - `NSStatusBar` menu bar tray item + Dock badge/icon integration.
  - `MPNowPlayingInfoCenter` + `MPRemoteCommandCenter` media keys & Lock Screen/Control Center controls.
  - Live `NSAppearance` dark mode and `NSColor.controlAccentColor` observation (`AppleInterfaceThemeChangedNotification` / `AppleColorPreferencesChangedNotification`).
  - Discord Rich Presence IPC over `$TMPDIR/discord-ipc-0..9`.
  - macOS standard directories (`~/Library/Application Support/Dyad`, `~/Library/Caches/Dyad`, `~/Library/Logs/Dyad`, `~/Music`) and atomic `NSDataWritingAtomic` writes for `config.json`.
- `Info.plist` — macOS app bundle manifest with audio `CFBundleDocumentTypes`.
- `module.modulemap` — Clang module definition linking `libdyad_core.dylib`, `AppKit`, `MediaPlayer`, and `UniformTypeIdentifiers`.

## Building on macOS

```bash
bash scripts/build-rust-posix.sh --platform macos
```

Builds a universal (or host-architecture) `libdyad_core.dylib`, rewrites its install name to `@rpath/libdyad_core.dylib`, and stages it into `apps/desktop/App_Resources/macOS/libs/libdyad_core.dylib`.
