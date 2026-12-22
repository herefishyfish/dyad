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
  IAudioEngine,
  IDatabase,
  IDesktopWindow,
  IFileSystem,
  IImageService,
  ILogger,
  IMetadataService,
  IPlatformInfoAdapter,
  ISettingsStore,
  ISystemIntegration,
} from '@dyad/core';
import {
  isWindowsNativeAvailable,
  WindowsAudioEngineAdapter,
  WindowsDatabaseAdapter,
  WindowsDesktopWindowAdapter,
  WindowsFileSystemAdapter,
  WindowsImageAdapter,
  WindowsLoggerAdapter,
  WindowsMetadataAdapter,
  WindowsPlatformInfoAdapter,
  WindowsSettingsStoreAdapter,
  WindowsSystemIntegrationAdapter,
} from '../adapters/windows';
import {
  isLinuxNativeAvailable,
  LinuxAudioEngineAdapter,
  LinuxDatabaseAdapter,
  LinuxDesktopWindowAdapter,
  LinuxFileSystemAdapter,
  LinuxImageAdapter,
  LinuxLoggerAdapter,
  LinuxMetadataAdapter,
  LinuxPlatformInfoAdapter,
  LinuxSettingsStoreAdapter,
  LinuxSystemIntegrationAdapter,
} from '../adapters/linux';
import {
  isMacOsNativeAvailable,
  MacOsAudioEngineAdapter,
  MacOsDatabaseAdapter,
  MacOsDesktopWindowAdapter,
  MacOsFileSystemAdapter,
  MacOsImageAdapter,
  MacOsLoggerAdapter,
  MacOsMetadataAdapter,
  MacOsPlatformInfoAdapter,
  MacOsSettingsStoreAdapter,
  MacOsSystemIntegrationAdapter,
} from '../adapters/macos';
import {
  FallbackDesktopAudioEngineAdapter,
  FallbackDesktopDatabaseAdapter,
  FallbackDesktopFileSystemAdapter,
  FallbackDesktopImageAdapter,
  FallbackDesktopLoggerAdapter,
  FallbackDesktopMetadataAdapter,
  FallbackDesktopPlatformInfoAdapter,
  FallbackDesktopSettingsStoreAdapter,
  FallbackDesktopSystemIntegrationAdapter,
  FallbackDesktopWindowAdapter,
} from '../adapters/fallback/fallback-desktop-adapters';

export type DesktopNativeBackend = 'windows' | 'linux' | 'macos' | 'fallback';

export function detectDesktopNativeBackend(): DesktopNativeBackend {
  if (isWindowsNativeAvailable()) {
    return 'windows';
  }
  if (isLinuxNativeAvailable()) {
    return 'linux';
  }
  if (isMacOsNativeAvailable()) {
    return 'macos';
  }
  return 'fallback';
}

function selectAdapter<T>(factories: Record<DesktopNativeBackend, () => T>): T {
  return factories[detectDesktopNativeBackend()]();
}

/**
 * Registers all 9 Dyad platform adapter contracts (+ IPlatformInfoAdapter) for apps/desktop.
 * Automatically binds concrete native desktop adapters based on the active host bridge:
 * - Windows: globalThis.Dyad.Native (Rust dyad_core.dll + C# WinUI 3 shell)
 * - Linux:   globalThis.DyadLinuxNative (Rust libdyad_core.so + C/GTK4/MPRIS2 bridge)
 * - macOS:   globalThis.DyadMacNative (Rust libdyad_core.dylib + ObjC++/AppKit/NowPlaying bridge)
 * - Fallback: in-memory/mock adapters when running headless or in tests without a native bridge.
 */
export function provideDesktopAdapters(): EnvironmentProviders {
  return makeEnvironmentProviders([
    {
      provide: DYAD_PLATFORM_INFO,
      useFactory: (): IPlatformInfoAdapter =>
        selectAdapter<IPlatformInfoAdapter>({
          windows: () => new WindowsPlatformInfoAdapter(),
          linux: () => new LinuxPlatformInfoAdapter(),
          macos: () => new MacOsPlatformInfoAdapter(),
          fallback: () => new FallbackDesktopPlatformInfoAdapter(),
        }),
    },
    {
      provide: DYAD_AUDIO_ENGINE,
      useFactory: (): IAudioEngine =>
        selectAdapter<IAudioEngine>({
          windows: () => new WindowsAudioEngineAdapter(),
          linux: () => new LinuxAudioEngineAdapter(),
          macos: () => new MacOsAudioEngineAdapter(),
          fallback: () => new FallbackDesktopAudioEngineAdapter(),
        }),
    },
    {
      provide: DYAD_DATABASE,
      useFactory: (): IDatabase =>
        selectAdapter<IDatabase>({
          windows: () => new WindowsDatabaseAdapter(),
          linux: () => new LinuxDatabaseAdapter(),
          macos: () => new MacOsDatabaseAdapter(),
          fallback: () => new FallbackDesktopDatabaseAdapter(),
        }),
    },
    {
      provide: DYAD_FILE_SYSTEM,
      useFactory: (): IFileSystem =>
        selectAdapter<IFileSystem>({
          windows: () => new WindowsFileSystemAdapter(),
          linux: () => new LinuxFileSystemAdapter(),
          macos: () => new MacOsFileSystemAdapter(),
          fallback: () => new FallbackDesktopFileSystemAdapter(),
        }),
    },
    {
      provide: DYAD_METADATA_SERVICE,
      useFactory: (): IMetadataService =>
        selectAdapter<IMetadataService>({
          windows: () => new WindowsMetadataAdapter(),
          linux: () => new LinuxMetadataAdapter(),
          macos: () => new MacOsMetadataAdapter(),
          fallback: () => new FallbackDesktopMetadataAdapter(),
        }),
    },
    {
      provide: DYAD_IMAGE_SERVICE,
      useFactory: (): IImageService =>
        selectAdapter<IImageService>({
          windows: () => new WindowsImageAdapter(),
          linux: () => new LinuxImageAdapter(),
          macos: () => new MacOsImageAdapter(),
          fallback: () => new FallbackDesktopImageAdapter(),
        }),
    },
    {
      provide: DYAD_DESKTOP_WINDOW,
      useFactory: (): IDesktopWindow =>
        selectAdapter<IDesktopWindow>({
          windows: () => new WindowsDesktopWindowAdapter(),
          linux: () => new LinuxDesktopWindowAdapter(),
          macos: () => new MacOsDesktopWindowAdapter(),
          fallback: () => new FallbackDesktopWindowAdapter(),
        }),
    },
    {
      provide: DYAD_SYSTEM_INTEGRATION,
      useFactory: (): ISystemIntegration =>
        selectAdapter<ISystemIntegration>({
          windows: () => new WindowsSystemIntegrationAdapter(),
          linux: () => new LinuxSystemIntegrationAdapter(),
          macos: () => new MacOsSystemIntegrationAdapter(),
          fallback: () => new FallbackDesktopSystemIntegrationAdapter(),
        }),
    },
    {
      provide: DYAD_SETTINGS_STORE,
      useFactory: (): ISettingsStore =>
        selectAdapter<ISettingsStore>({
          windows: () => new WindowsSettingsStoreAdapter(),
          linux: () => new LinuxSettingsStoreAdapter(),
          macos: () => new MacOsSettingsStoreAdapter(),
          fallback: () => new FallbackDesktopSettingsStoreAdapter(),
        }),
    },
    {
      provide: DYAD_LOGGER,
      useFactory: (): ILogger =>
        selectAdapter<ILogger>({
          windows: () => new WindowsLoggerAdapter(),
          linux: () => new LinuxLoggerAdapter(),
          macos: () => new MacOsLoggerAdapter(),
          fallback: () => new FallbackDesktopLoggerAdapter(),
        }),
    },
  ]);
}
