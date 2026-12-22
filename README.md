# Dyad

<p align="center">
  <img src="apps/desktop/src/assets/images/icon.png" alt="Dyad — Twin Folded Prism" width="112" height="112" />
</p>

<p align="center">
  <strong>Cross-platform native music player powered by Angular 21, NativeScript + MasonKit, and a shared Rust audio/metadata/SQLite core.</strong><br/>
  MIT Licensed · Windows (WinUI 3) · Android (JNI) · Web · Linux (GTK4) · macOS (AppKit)
</p>

---

## Overview

**Dyad** is a clean, MIT-licensed native music player built from a single TypeScript + Rust monorepo (`@dyad/core`, `@dyad/ui`, `crates/dyad-core`). Zero Electron, zero Chromium overhead on desktop and mobile — one shared Rust engine (`dyad-core`) handles audio decoding, 10-band parametric EQ, gapless/crossfade playback, real-time 128-bin FFT spectrum analysis, embedded SQLite (`rusqlite`), tag reading/writing (`lofty`), and cover-art resizing/accent extraction (`image`).

### Inspiration & Migration
Dyad's library workflow and multi-pane desktop layout were originally inspired by [Digimezzo's Dopamine](https://github.com/digimezzo/dopamine). If you have an existing `Dopamine.db` database, Dyad includes an optional, read-only **"Import from Dopamine.db"** tool under **Settings → Advanced** to bring over your music folder paths, track ratings, loves, and play counts into `Dyad.db`.

---

## Architecture

| Layer | Location | Description |
|---|---|---|
| **Shared Rust Core** | `crates/dyad-core/` | Pure Rust audio (`symphonia` + `symphonia-opus` + `cpal` + `rustfft`), bundled SQLite (`rusqlite`), tag engine (`lofty`), and cover-art/accent imaging (`image`) exported via C ABI (`include/dyad_core.h`) & Android JNI (`com.dyad.audio.DyadCoreJni`). |
| **Domain Core** | `libs/core/` (`@dyad/core`) | Angular 21 DI services, 14 SQLite migrations, repositories, collection indexer, playback/EQ/lyrics/playlist/scrobbling services, 12 built-in themes (defaulting to **Dyad** obsidian violet-to-cyan), 6 MIT locales (`en`, `es`, `fr`, `de`, `ja`, `zh-CN`), and `DopamineImporterService`. |
| **UI Component Kit** | `libs/ui/` (`@dyad/ui`) | MasonKit-safe Flexbox/Grid components, virtualized list & grid, split panes, wave progress bar, 128-bin FFT visualizer, rating/love controls, modals, drawers, and context menus. |
| **Desktop App** | `apps/desktop/` (`@dyad/desktop`) | Native Windows WinUI 3 (`app.dyad.desktop` / `Dyad.Native`), plus Linux GTK4 (`dyad_linux_bridge`, MPRIS `org.mpris.MediaPlayer2.dyad`) and macOS AppKit (`DyadMacBridge`) hosts. |
| **Mobile App** | `apps/mobile/` (`@dyad/mobile`) | Native Android (`app.dyad.mobile`) touch-first shell powered directly by `libdyad_core.so` via JNI (`com.dyad.audio.DyadCoreJni`). |
| **Web App** | `apps/web/` (`@dyad/web`) | Browser build reusing `@dyad/core`, `@dyad/ui`, and `@dyad/desktop-features/*` with Web Audio API + `localStorage` persistence. |

---

## Development

### Prerequisites
- Node.js 22+ & npm
- Rust stable toolchain (`rustup`, `cargo`)
- Platform SDKs as needed: Windows App SDK / .NET 9 (Windows), Android SDK + NDK (Android), GTK4 + CMake (Linux), Xcode (macOS)

### Quick Start
```bash
# Install JS workspace dependencies
npm install

# Run Rust unit & FFI integration tests (0 warnings)
cargo test --manifest-path crates/dyad-core/Cargo.toml

# Build Windows release Rust core (dyad_core.dll)
cargo build --release --manifest-path crates/dyad-core/Cargo.toml --target x86_64-pc-windows-msvc

# Cross-compile Android JNI shared libraries (x86_64 + arm64-v8a)
pwsh scripts/build-rust-android.ps1

# Run all Vitest suites & TypeScript typechecks
npx nx run-many -t test --skip-nx-cache
npx nx run-many -t typecheck --skip-nx-cache

# Build platform targets
npm run desktop:windows:build
npx nx build web --skip-nx-cache
cd apps/mobile && npx ns build android --no-hmr
```

### Online Services (Last.fm / ListenBrainz)
No third-party API secrets are bundled in this repository. To use Last.fm scrobbling or artist biographies, enter your own Last.fm API key & shared secret under **Settings → Online** (or set `DYAD_LASTFM_API_KEY` and `DYAD_LASTFM_SHARED_SECRET`).

---

## License

**MIT License** — see [LICENSE](LICENSE).  
Bundled fonts & icons: Apache-2.0 (`Open Sans`), MIT/OFL (`Line Awesome`, `Font Awesome Free`), and original MIT-licensed **Dyad Twin Folded Prism** artwork.
