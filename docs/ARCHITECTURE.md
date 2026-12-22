# Dyad Architecture

Dyad is an MIT-licensed cross-platform music player monorepo sharing a single Angular 21 + TypeScript domain/UI codebase and a single Rust audio, SQLite, metadata, and image core (`dyad-core`).

## Monorepo Layout

- `crates/dyad-core/` — Shared Rust core (`dyad_core.dll`, `libdyad_core.so`, `libdyad_core.dylib`) with C ABI (`include/dyad_core.h`) and Android JNI (`com.dyad.audio.DyadCoreJni`).
  - Audio decoding: `symphonia` + `symphonia-opus`
  - Audio output: `cpal` (WASAPI on Windows, AAudio on Android, ALSA on Linux, CoreAudio on macOS)
  - DSP & spectrum: 10-band parametric biquad EQ, gapless & equal-power crossfade mixer, 128-bin `rustfft` analyzer
  - Embedded database: bundled SQLite (`rusqlite`)
  - Metadata & imaging: `lofty` tag read/write + `image` JPEG cover resizing & vibrant accent extraction
- `libs/core/` (`@dyad/core`) — Platform-agnostic Angular services, 14 SQLite migrations, repositories, indexer, playback/equalizer/lyrics/playlist/scrobbling services, 12 built-in themes (default: `Dyad` obsidian violet-to-cyan), 6 MIT locales (`de`, `en`, `es`, `fr`, `ja`, `zh-CN`), and optional read-only `DopamineImporterService`.
- `libs/ui/` (`@dyad/ui`) — MasonKit-safe Flexbox/Grid UI components, virtualized list/grid, split panes, wave progress bar, 128-bin FFT visualizer, modals, drawers, and context menus.
- `apps/desktop/` (`@dyad/desktop`) — NativeScript Desktop host targeting Windows WinUI 3 (`app.dyad.desktop`, AUMID `app.dyad.audio`, `Dyad.Native`), Linux GTK4 (`dyad_linux_bridge`, `org.mpris.MediaPlayer2.dyad`), and macOS AppKit (`DyadMacBridge`).
- `apps/mobile/` (`@dyad/mobile`) — NativeScript Android (`app.dyad.mobile`) touch-first shell calling `libdyad_core.so` directly via `com.dyad.audio.DyadCoreJni`.
- `apps/web/` (`@dyad/web`) — Browser target reusing `@dyad/core`, `@dyad/ui`, and `@dyad/desktop-features/*` with Web Audio API and `localStorage` persistence.

## Data Paths

- **Windows**: `%APPDATA%\Dyad\Dyad.db`
- **Linux**: `~/.config/Dyad/Dyad.db`
- **macOS**: `~/Library/Application Support/Dyad/Dyad.db`
- **Android**: `<AppDocuments>/Dyad.db`
- **Web**: `localStorage` (`dyad.settings.v1`, `dyad.web.db.snapshot.v1`)
