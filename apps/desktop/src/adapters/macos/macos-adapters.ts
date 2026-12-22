import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import {
  DYAD_AUDIO_ENGINE,
  DYAD_DATABASE,
  DYAD_DESKTOP_WINDOW,
  DYAD_FILE_SYSTEM,
  DYAD_IMAGE_SERVICE,
  DYAD_LOGGER,
  DYAD_METADATA_SERVICE,
  DYAD_PLATFORM_INFO,
  DYAD_SETTINGS_STORE,
  DYAD_SYSTEM_INTEGRATION,
  IPlatformInfoAdapter,
  PlatformRuntimeInfo,
} from '@dyad/core';
import {
  PosixDesktopWindowAdapterBase,
  PosixFileSystemAdapterBase,
  PosixLoggerAdapterBase,
  PosixNativeHostBridge,
  PosixRustAudioEngineAdapterBase,
  PosixRustDatabaseAdapterBase,
  PosixRustImageAdapterBase,
  PosixRustMetadataAdapterBase,
  PosixSettingsStoreAdapterBase,
  PosixSystemIntegrationAdapterBase,
} from '../linux/posix-rust-core.adapters';

export interface DyadMacNativeHost extends PosixNativeHostBridge {
  readonly toolkit?: 'appkit';
}

export function getDyadMacNative(): DyadMacNativeHost | undefined {
  const g = globalThis as unknown as { DyadMacNative?: DyadMacNativeHost };
  return g.DyadMacNative;
}

export function isMacOsNativeAvailable(): boolean {
  const native = getDyadMacNative();
  return Boolean(
    native && native.fileSystem && native.shell && native.audio && native.database
  );
}

export class MacOsPlatformInfoAdapter implements IPlatformInfoAdapter {
  getRuntimeInfo(): PlatformRuntimeInfo {
    const native = getDyadMacNative();
    let runtimeLabel = 'AppKit · @nativescript/macos';
    let nativeBridgeReady = false;

    try {
      if (native?.platformInfo?.getRuntimeSummary) {
        runtimeLabel = native.platformInfo.getRuntimeSummary();
        nativeBridgeReady = true;
      }
      if (native?.core?.getVersion) {
        const rustVer = native.core.getVersion();
        if (rustVer) {
          runtimeLabel = `${runtimeLabel} · rust-core ${rustVer}`;
          nativeBridgeReady = true;
        }
      }
    } catch {
      // Fallback to baseline macOS label
    }

    return {
      platform: 'macos',
      runtimeLabel,
      nativeBridgeReady,
    };
  }
}

export class MacOsAudioEngineAdapter extends PosixRustAudioEngineAdapterBase {
  protected readonly platformDisplayName = 'macOS (DyadMacNative)';
  protected resolveHostBridge(): PosixNativeHostBridge | undefined {
    return getDyadMacNative();
  }
}

export class MacOsDatabaseAdapter extends PosixRustDatabaseAdapterBase {
  protected readonly platformDisplayName = 'macOS (DyadMacNative)';
  protected resolveHostBridge(): PosixNativeHostBridge | undefined {
    return getDyadMacNative();
  }
}

export class MacOsFileSystemAdapter extends PosixFileSystemAdapterBase {
  protected readonly platformDisplayName = 'macOS (DyadMacNative)';
  protected resolveHostBridge(): PosixNativeHostBridge | undefined {
    return getDyadMacNative();
  }
}

export class MacOsMetadataAdapter extends PosixRustMetadataAdapterBase {
  protected readonly platformDisplayName = 'macOS (DyadMacNative)';
  protected resolveHostBridge(): PosixNativeHostBridge | undefined {
    return getDyadMacNative();
  }
}

export class MacOsImageAdapter extends PosixRustImageAdapterBase {
  protected readonly platformDisplayName = 'macOS (DyadMacNative)';
  protected resolveHostBridge(): PosixNativeHostBridge | undefined {
    return getDyadMacNative();
  }
}

export class MacOsDesktopWindowAdapter extends PosixDesktopWindowAdapterBase {
  protected readonly platformDisplayName = 'macOS (DyadMacNative)';
  protected resolveHostBridge(): PosixNativeHostBridge | undefined {
    return getDyadMacNative();
  }
}

export class MacOsSystemIntegrationAdapter extends PosixSystemIntegrationAdapterBase {
  protected readonly platformDisplayName = 'macOS (DyadMacNative)';
  protected readonly platformOs = 'macos' as const;
  protected readonly defaultOsVersion = 'macOS (AppKit)';

  protected resolveHostBridge(): PosixNativeHostBridge | undefined {
    return getDyadMacNative();
  }
}

export class MacOsSettingsStoreAdapter extends PosixSettingsStoreAdapterBase {
  protected readonly platformDisplayName = 'macOS (DyadMacNative)';
  protected resolveHostBridge(): PosixNativeHostBridge | undefined {
    return getDyadMacNative();
  }
}

export class MacOsLoggerAdapter extends PosixLoggerAdapterBase {
  protected resolveHostBridge(): PosixNativeHostBridge | undefined {
    return getDyadMacNative();
  }
}

export function provideMacOsAdapters(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: DYAD_PLATFORM_INFO, useFactory: () => new MacOsPlatformInfoAdapter() },
    { provide: DYAD_AUDIO_ENGINE, useFactory: () => new MacOsAudioEngineAdapter() },
    { provide: DYAD_DATABASE, useFactory: () => new MacOsDatabaseAdapter() },
    { provide: DYAD_FILE_SYSTEM, useFactory: () => new MacOsFileSystemAdapter() },
    { provide: DYAD_METADATA_SERVICE, useFactory: () => new MacOsMetadataAdapter() },
    { provide: DYAD_IMAGE_SERVICE, useFactory: () => new MacOsImageAdapter() },
    { provide: DYAD_DESKTOP_WINDOW, useFactory: () => new MacOsDesktopWindowAdapter() },
    { provide: DYAD_SYSTEM_INTEGRATION, useFactory: () => new MacOsSystemIntegrationAdapter() },
    { provide: DYAD_SETTINGS_STORE, useFactory: () => new MacOsSettingsStoreAdapter() },
    { provide: DYAD_LOGGER, useFactory: () => new MacOsLoggerAdapter() },
  ]);
}
