# Linux Desktop Native Bridge (`@nativescript/linux` + GTK4 + Rust `libdyad_core.so`)

This directory contains the native C/GLib/GTK4 host bridge and desktop integration resources for Dyad on Linux:

- `src/dyad_linux_bridge.h` / `src/dyad_linux_bridge.c` — Native shared library (`libdyad_linux_bridge.so`) that:
  - Dynamically loads `libdyad_core.so` (`dlopen`/`dlsym`) and forwards all 31 `dyad_core.h` C ABI calls (Symphonia/Opus/CPAL audio, rusqlite SQLite, Lofty tags, cover image resize/accent).
  - Drives the GTK4 `GtkWindow` shell (CSD/system titlebar toggle, minimize/maximize/hide/present, `1000×650` Full vs `350×430` Cover Player mode, `beforeClose` interception).
  - Provides `GtkFileDialog` (with `GtkFileChooserNative` fallback for GTK < 4.10), `g_app_info_launch_default_for_uri`, `org.freedesktop.FileManager1.ShowItems`, and `g_file_trash`.
  - Reads and observes dark mode & accent color from `org.freedesktop.portal.Settings` (`org.freedesktop.appearance`).
  - Exports D-Bus MPRIS2 (`org.mpris.MediaPlayer2.dyad`) and StatusNotifierItem (`org.kde.StatusNotifierItem`) system tray.
  - Connects Discord Rich Presence IPC over `$XDG_RUNTIME_DIR/discord-ipc-0..9` (with Flatpak socket fallback).
  - Resolves XDG Base Directories (`$XDG_CONFIG_HOME/Dyad`, `$XDG_CACHE_HOME/Dyad`, `$HOME/Music`) and writes `config.json` atomically (`fsync` + `rename`).
- `CMakeLists.txt` — Builds `libdyad_linux_bridge.so` against `gtk4` and `gio-unix-2.0`.
- `app.dyad.desktop.desktop` — Freedesktop `.desktop` launcher entry.

## Building on Linux (or WSL2 Ubuntu)

```bash
bash scripts/build-rust-posix.sh --platform linux
```

This compiles `crates/dyad-core` into `apps/desktop/App_Resources/Linux/libs/libdyad_core.so` and (when `cmake` + `libgtk-4-dev` are installed) compiles `apps/desktop/App_Resources/Linux/libs/libdyad_linux_bridge.so`.
