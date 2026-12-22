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
import {
  WebAudioEngineAdapter,
  WebDatabaseAdapter,
  WebDesktopWindowAdapter,
  WebFileSystemAdapter,
  WebImageAdapter,
  WebLoggerAdapter,
  WebMetadataAdapter,
  WebPlatformInfoAdapter,
  WebSettingsStoreAdapter,
  WebSystemIntegrationAdapter,
} from '../adapters/web';

export function provideWebAdapters(): EnvironmentProviders {
  const fs = new WebFileSystemAdapter();
  const audio = new WebAudioEngineAdapter(fs);
  const metadata = new WebMetadataAdapter(fs);
  const image = new WebImageAdapter(fs);
  const system = new WebSystemIntegrationAdapter(fs);

  return makeEnvironmentProviders([
    { provide: DYAD_PLATFORM_INFO, useClass: WebPlatformInfoAdapter },
    { provide: DYAD_FILE_SYSTEM, useValue: fs },
    { provide: DYAD_AUDIO_ENGINE, useValue: audio },
    { provide: DYAD_DATABASE, useClass: WebDatabaseAdapter },
    { provide: DYAD_METADATA_SERVICE, useValue: metadata },
    { provide: DYAD_IMAGE_SERVICE, useValue: image },
    { provide: DYAD_SETTINGS_STORE, useClass: WebSettingsStoreAdapter },
    { provide: DYAD_DESKTOP_WINDOW, useClass: WebDesktopWindowAdapter },
    { provide: DYAD_SYSTEM_INTEGRATION, useValue: system },
    { provide: DYAD_LOGGER, useClass: WebLoggerAdapter },
  ]);
}
