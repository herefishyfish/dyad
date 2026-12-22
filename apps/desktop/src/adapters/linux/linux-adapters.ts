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
} from './posix-rust-core.adapters';

export interface DyadLinuxNativeHost extends PosixNativeHostBridge {
  readonly toolkit?: 'gtk4';
}

export function getDyadLinuxNative(): DyadLinuxNativeHost | undefined {
  const g = globalThis as unknown as { DyadLinuxNative?: DyadLinuxNativeHost };
  return g.DyadLinuxNative;
}

export function isLinuxNativeAvailable(): boolean {
  const native = getDyadLinuxNative();
  return Boolean(
    native && native.fileSystem && native.shell && native.audio && native.database
  );
}

export class LinuxPlatformInfoAdapter implements IPlatformInfoAdapter {
  getRuntimeInfo(): PlatformRuntimeInfo {
    const native = getDyadLinuxNative();
    let runtimeLabel = 'GTK4 · @nativescript/linux';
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
      // Fallback to baseline Linux label
    }

    return {
      platform: 'linux',
      runtimeLabel,
      nativeBridgeReady,
    };
  }
}

export class LinuxAudioEngineAdapter extends PosixRustAudioEngineAdapterBase {
  protected readonly platformDisplayName = 'Linux (DyadLinuxNative)';
  protected resolveHostBridge(): PosixNativeHostBridge | undefined {
    return getDyadLinuxNative();
  }
}

export class LinuxDatabaseAdapter extends PosixRustDatabaseAdapterBase {
  protected readonly platformDisplayName = 'Linux (DyadLinuxNative)';
  protected resolveHostBridge(): PosixNativeHostBridge | undefined {
    return getDyadLinuxNative();
  }
}

export class LinuxFileSystemAdapter extends PosixFileSystemAdapterBase {
  protected readonly platformDisplayName = 'Linux (DyadLinuxNative)';
  protected resolveHostBridge(): PosixNativeHostBridge | undefined {
    return getDyadLinuxNative();
  }
}

export class LinuxMetadataAdapter extends PosixRustMetadataAdapterBase {
  protected readonly platformDisplayName = 'Linux (DyadLinuxNative)';
  protected resolveHostBridge(): PosixNativeHostBridge | undefined {
    return getDyadLinuxNative();
  }
}

export class LinuxImageAdapter extends PosixRustImageAdapterBase {
  protected readonly platformDisplayName = 'Linux (DyadLinuxNative)';
  protected resolveHostBridge(): PosixNativeHostBridge | undefined {
    return getDyadLinuxNative();
  }
}

export class LinuxDesktopWindowAdapter extends PosixDesktopWindowAdapterBase {
  protected readonly platformDisplayName = 'Linux (DyadLinuxNative)';
  protected resolveHostBridge(): PosixNativeHostBridge | undefined {
    return getDyadLinuxNative();
  }
}

export class LinuxSystemIntegrationAdapter extends PosixSystemIntegrationAdapterBase {
  protected readonly platformDisplayName = 'Linux (DyadLinuxNative)';
  protected readonly platformOs = 'linux' as const;
  protected readonly defaultOsVersion = 'Linux (GTK4)';

  protected resolveHostBridge(): PosixNativeHostBridge | undefined {
    return getDyadLinuxNative();
  }
}

export class LinuxSettingsStoreAdapter extends PosixSettingsStoreAdapterBase {
  protected readonly platformDisplayName = 'Linux (DyadLinuxNative)';
  protected resolveHostBridge(): PosixNativeHostBridge | undefined {
    return getDyadLinuxNative();
  }
}

export class LinuxLoggerAdapter extends PosixLoggerAdapterBase {
  protected resolveHostBridge(): PosixNativeHostBridge | undefined {
    return getDyadLinuxNative();
  }
}

export function provideLinuxAdapters(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: DYAD_PLATFORM_INFO, useFactory: () => new LinuxPlatformInfoAdapter() },
    { provide: DYAD_AUDIO_ENGINE, useFactory: () => new LinuxAudioEngineAdapter() },
    { provide: DYAD_DATABASE, useFactory: () => new LinuxDatabaseAdapter() },
    { provide: DYAD_FILE_SYSTEM, useFactory: () => new LinuxFileSystemAdapter() },
    { provide: DYAD_METADATA_SERVICE, useFactory: () => new LinuxMetadataAdapter() },
    { provide: DYAD_IMAGE_SERVICE, useFactory: () => new LinuxImageAdapter() },
    { provide: DYAD_DESKTOP_WINDOW, useFactory: () => new LinuxDesktopWindowAdapter() },
    { provide: DYAD_SYSTEM_INTEGRATION, useFactory: () => new LinuxSystemIntegrationAdapter() },
    { provide: DYAD_SETTINGS_STORE, useFactory: () => new LinuxSettingsStoreAdapter() },
    { provide: DYAD_LOGGER, useFactory: () => new LinuxLoggerAdapter() },
  ]);
}
