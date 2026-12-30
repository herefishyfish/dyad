#!/usr/bin/env bash
set -euo pipefail

# Build shared Rust core (libdyad_core.so / libdyad_core.dylib) and optional
# Linux GTK4 C bridge for Dyad desktop targets.
#
# Usage:
#   bash scripts/build-rust-posix.sh [--platform linux|macos] [--arch host|x64|arm64|universal] [--debug|--release] [--skip-bridge]

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
CRATE_MANIFEST="${REPO_ROOT}/crates/dyad-core/Cargo.toml"
TARGET_ROOT="${CARGO_TARGET_DIR:-${REPO_ROOT}/crates/target}"

PLATFORM=""
ARCH="host"
PROFILE="release"
SKIP_BRIDGE=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --platform)
      PLATFORM="${2:-}"
      shift 2
      ;;
    --arch)
      ARCH="${2:-host}"
      shift 2
      ;;
    --debug)
      PROFILE="debug"
      shift
      ;;
    --release)
      PROFILE="release"
      shift
      ;;
    --skip-bridge)
      SKIP_BRIDGE=1
      shift
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

if [[ -z "${PLATFORM}" ]]; then
  case "$(uname -s)" in
    Linux*)  PLATFORM="linux" ;;
    Darwin*) PLATFORM="macos" ;;
    *)
      echo "Unsupported host OS '$(uname -s)'. Pass --platform linux or --platform macos." >&2
      exit 1
      ;;
  esac
fi

CARGO_FLAGS=()
if [[ "${PROFILE}" == "release" ]]; then
  CARGO_FLAGS+=(--release)
fi

build_linux() {
  local target_triple=""
  case "${ARCH}" in
    host)
      ;;
    x64|x86_64)
      target_triple="x86_64-unknown-linux-gnu"
      ;;
    arm64|aarch64)
      target_triple="aarch64-unknown-linux-gnu"
      ;;
    *)
      echo "Unsupported Linux arch '${ARCH}' (expected host, x64, arm64)" >&2
      exit 1
      ;;
  esac

  local args=("${CARGO_FLAGS[@]}" --manifest-path "${CRATE_MANIFEST}")
  local built_lib=""
  if [[ -n "${target_triple}" ]]; then
    args+=(--target "${target_triple}")
    built_lib="${TARGET_ROOT}/${target_triple}/${PROFILE}/libdyad_core.so"
  else
    built_lib="${TARGET_ROOT}/${PROFILE}/libdyad_core.so"
  fi

  echo "[build-rust-posix] Building Rust dyad-core for Linux (${ARCH}, ${PROFILE})..."
  cargo build "${args[@]}"

  local dest_dir="${REPO_ROOT}/apps/desktop/App_Resources/Linux/libs"
  local ns_arch="x64"
  case "${ARCH}" in
    arm64|aarch64) ns_arch="arm64" ;;
    x64|x86_64) ns_arch="x64" ;;
    host)
      case "$(uname -m)" in
        aarch64|arm64) ns_arch="arm64" ;;
        *) ns_arch="x64" ;;
      esac
      ;;
  esac
  local ns_lib_dir="${REPO_ROOT}/apps/desktop/App_Resources/Linux/lib/${ns_arch}"
  mkdir -p "${dest_dir}" "${ns_lib_dir}"
  cp -f "${built_lib}" "${dest_dir}/libdyad_core.so"
  cp -f "${built_lib}" "${ns_lib_dir}/libdyad_core.so"
  echo "[build-rust-posix] Staged ${dest_dir}/libdyad_core.so and ${ns_lib_dir}/libdyad_core.so"

  if [[ "${SKIP_BRIDGE}" -eq 0 ]]; then
    if command -v cmake >/dev/null 2>&1 && command -v pkg-config >/dev/null 2>&1 && pkg-config --exists gtk4 gio-unix-2.0; then
      local build_dir="${REPO_ROOT}/apps/desktop/App_Resources/Linux/build"
      echo "[build-rust-posix] Building GTK4 C bridge (libdyad_linux_bridge.so)..."
      cmake -S "${REPO_ROOT}/apps/desktop/App_Resources/Linux" -B "${build_dir}" -DCMAKE_BUILD_TYPE=Release
      cmake --build "${build_dir}" --parallel
      cp -f "${build_dir}/libdyad_linux_bridge.so" "${dest_dir}/libdyad_linux_bridge.so"
      cp -f "${build_dir}/libdyad_linux_bridge.so" "${ns_lib_dir}/libdyad_linux_bridge.so"
      echo "[build-rust-posix] Staged ${dest_dir}/libdyad_linux_bridge.so and ${ns_lib_dir}/libdyad_linux_bridge.so"
    else
      echo "[build-rust-posix] Skipping GTK4 C bridge build (cmake or gtk4/gio-unix-2.0 dev packages not found)."
    fi
  fi
}

build_macos() {
  local dest_dir="${REPO_ROOT}/apps/desktop/App_Resources/macOS/libs"
  mkdir -p "${dest_dir}"

  if [[ "${ARCH}" == "universal" ]]; then
    echo "[build-rust-posix] Building universal macOS libdyad_core.dylib (x86_64 + aarch64, ${PROFILE})..."
    cargo build "${CARGO_FLAGS[@]}" --manifest-path "${CRATE_MANIFEST}" --target x86_64-apple-darwin
    cargo build "${CARGO_FLAGS[@]}" --manifest-path "${CRATE_MANIFEST}" --target aarch64-apple-darwin

    local x64_lib="${TARGET_ROOT}/x86_64-apple-darwin/${PROFILE}/libdyad_core.dylib"
    local arm_lib="${TARGET_ROOT}/aarch64-apple-darwin/${PROFILE}/libdyad_core.dylib"
    lipo -create "${x64_lib}" "${arm_lib}" -output "${dest_dir}/libdyad_core.dylib"
  else
    local target_triple=""
    case "${ARCH}" in
      host) ;;
      x64|x86_64) target_triple="x86_64-apple-darwin" ;;
      arm64|aarch64) target_triple="aarch64-apple-darwin" ;;
      *)
        echo "Unsupported macOS arch '${ARCH}' (expected host, x64, arm64, universal)" >&2
        exit 1
        ;;
    esac

    local args=("${CARGO_FLAGS[@]}" --manifest-path "${CRATE_MANIFEST}")
    local built_lib=""
    if [[ -n "${target_triple}" ]]; then
      args+=(--target "${target_triple}")
      built_lib="${TARGET_ROOT}/${target_triple}/${PROFILE}/libdyad_core.dylib"
    else
      built_lib="${TARGET_ROOT}/${PROFILE}/libdyad_core.dylib"
    fi

    echo "[build-rust-posix] Building Rust dyad-core for macOS (${ARCH}, ${PROFILE})..."
    cargo build "${args[@]}"
    cp -f "${built_lib}" "${dest_dir}/libdyad_core.dylib"
  fi

  if command -v install_name_tool >/dev/null 2>&1; then
    install_name_tool -id "@rpath/libdyad_core.dylib" "${dest_dir}/libdyad_core.dylib"
  fi
  echo "[build-rust-posix] Staged ${dest_dir}/libdyad_core.dylib"
}

case "${PLATFORM}" in
  linux) build_linux ;;
  macos) build_macos ;;
  *)
    echo "Unsupported platform '${PLATFORM}' (expected linux or macos)" >&2
    exit 1
    ;;
esac
