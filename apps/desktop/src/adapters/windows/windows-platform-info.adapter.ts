import { IPlatformInfoAdapter, PlatformRuntimeInfo } from '@dyad/core';
import { getDyadNative } from './native-bridge.types';

export class WindowsPlatformInfoAdapter implements IPlatformInfoAdapter {
  getRuntimeInfo(): PlatformRuntimeInfo {
    const native = getDyadNative();
    let runtimeLabel = 'WinUI 3 · .NET 10';
    let nativeBridgeReady = false;

    try {
      if (native?.DyadPlatformInfo?.GetRuntimeSummary) {
        runtimeLabel = native.DyadPlatformInfo.GetRuntimeSummary();
        nativeBridgeReady = true;
      }
      if (native?.DyadCoreNative?.GetVersion) {
        const rustVer = native.DyadCoreNative.GetVersion();
        if (rustVer) {
          runtimeLabel = `${runtimeLabel} · rust-core ${rustVer}`;
          nativeBridgeReady = true;
        }
      }
    } catch {
      // Fallback to baseline label
    }

    return {
      platform: 'windows',
      runtimeLabel,
      nativeBridgeReady,
    };
  }
}
