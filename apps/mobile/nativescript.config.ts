import { NativeScriptConfig } from '@nativescript/core';

export default {
  id: 'app.dyad.mobile',
  appPath: 'src',
  appResourcesPath: 'App_Resources',
  android: {
    v8Flags: '--expose_gc',
    markingMode: 'none',
  },
  cli: {
    packageManager: 'npm',
  },
} as NativeScriptConfig;
