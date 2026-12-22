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
} from '@dyad/core';
import { MobileAudioEngineAdapter } from './mobile-audio-engine.adapter';
import { MobileDatabaseAdapter } from './mobile-database.adapter';
import { MobileFileSystemAdapter } from './mobile-file-system.adapter';
import { MobileImageAdapter } from './mobile-image.adapter';
import { MobileMetadataAdapter } from './mobile-metadata.adapter';
import { MobileSettingsStoreAdapter } from './mobile-settings-store.adapter';
import {
  MobileDesktopWindowAdapter,
  MobileLoggerAdapter,
  MobilePlatformInfoAdapter,
  MobileSystemIntegrationAdapter,
} from './mobile-system.adapters';

export function provideMobileAdapters(): EnvironmentProviders {
  const fileSystem = new MobileFileSystemAdapter();
  const logger = new MobileLoggerAdapter(fileSystem);

  return makeEnvironmentProviders([
    { provide: DYAD_PLATFORM_INFO, useFactory: () => new MobilePlatformInfoAdapter() },
    { provide: DYAD_FILE_SYSTEM, useValue: fileSystem },
    { provide: DYAD_SETTINGS_STORE, useFactory: () => new MobileSettingsStoreAdapter() },
    { provide: DYAD_DATABASE, useFactory: () => new MobileDatabaseAdapter() },
    { provide: DYAD_AUDIO_ENGINE, useFactory: () => new MobileAudioEngineAdapter() },
    { provide: DYAD_METADATA_SERVICE, useFactory: () => new MobileMetadataAdapter() },
    { provide: DYAD_IMAGE_SERVICE, useFactory: () => new MobileImageAdapter() },
    { provide: DYAD_DESKTOP_WINDOW, useFactory: () => new MobileDesktopWindowAdapter() },
    { provide: DYAD_SYSTEM_INTEGRATION, useFactory: () => new MobileSystemIntegrationAdapter() },
    { provide: DYAD_LOGGER, useValue: logger },
  ]);
}
