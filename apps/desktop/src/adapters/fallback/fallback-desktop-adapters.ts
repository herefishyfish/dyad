import {
  InMemoryDatabase,
  InMemoryFileSystem,
  InMemorySettingsStore,
  IPlatformInfoAdapter,
  MemoryLogger,
  MockAudioEngine,
  MockDesktopWindow,
  MockImageService,
  MockMetadataService,
  MockSystemIntegration,
  PlatformRuntimeInfo,
  SystemPlatformInfo,
} from '@dyad/core';

declare const __LINUX__: boolean | undefined;
declare const __MACOS__: boolean | undefined;

function detectFallbackOs(): 'linux' | 'macos' | 'windows' {
  try {
    if (typeof __LINUX__ !== 'undefined' && __LINUX__) {
      return 'linux';
    }
    if (typeof __MACOS__ !== 'undefined' && __MACOS__) {
      return 'macos';
    }
  } catch {
    // Ignore when compile-time defines are absent (e.g. Vitest)
  }
  if (typeof process !== 'undefined' && process.platform === 'darwin') {
    return 'macos';
  }
  return 'linux';
}

export class FallbackDesktopPlatformInfoAdapter implements IPlatformInfoAdapter {
  getRuntimeInfo(): PlatformRuntimeInfo {
    const os = detectFallbackOs();
    return {
      platform: os,
      runtimeLabel: os === 'macos' ? 'macOS Desktop (Fallback)' : 'Linux Desktop (Fallback)',
      nativeBridgeReady: false,
    };
  }
}

export class FallbackDesktopAudioEngineAdapter extends MockAudioEngine {}

export class FallbackDesktopDatabaseAdapter extends InMemoryDatabase {}

export class FallbackDesktopFileSystemAdapter extends InMemoryFileSystem {}

export class FallbackDesktopMetadataAdapter extends MockMetadataService {}

export class FallbackDesktopImageAdapter extends MockImageService {}

export class FallbackDesktopWindowAdapter extends MockDesktopWindow {}

export class FallbackDesktopSystemIntegrationAdapter extends MockSystemIntegration {
  override getPlatformInfo(): SystemPlatformInfo {
    const os = detectFallbackOs();
    return {
      os,
      version: 'fallback',
      arch: 'x64',
    };
  }
}

export class FallbackDesktopSettingsStoreAdapter extends InMemorySettingsStore {}

export class FallbackDesktopLoggerAdapter extends MemoryLogger {
  override info(message: string, callerClass?: string, callerMethod?: string): void {
    super.info(message, callerClass, callerMethod);
    console.log(`[Dyad] ${callerClass ? `[${callerClass}] ` : ''}${message}`);
  }

  override warn(message: string, callerClass?: string, callerMethod?: string): void {
    super.warn(message, callerClass, callerMethod);
    console.warn(`[Dyad] ${callerClass ? `[${callerClass}] ` : ''}${message}`);
  }

  override error(error: unknown, message: string, callerClass?: string, callerMethod?: string): void {
    super.error(error, message, callerClass, callerMethod);
    console.error(`[Dyad] ${callerClass ? `[${callerClass}] ` : ''}${message}`, error);
  }
}
