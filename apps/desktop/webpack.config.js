const webpack = require('@nativescript/webpack');
const { resolve } = require('path');

module.exports = (env) => {
  webpack.init(env);
  webpack.useConfig('angular');

  webpack.chainWebpack((config, env) => {
    const workspaceRoot = resolve(__dirname, '..', '..');

    config.resolve.alias.set('@dyad/core', resolve(workspaceRoot, 'libs/core/src/index.ts'));
    config.resolve.alias.set('@dyad/ui', resolve(workspaceRoot, 'libs/ui/src/index.ts'));

    // Ensure platform compile-time flags exist for MasonKit dead-code elimination across desktop/mobile targets.
    const isWindows = Boolean(env && (env.windows || env.platform === 'windows'));
    const isLinux = Boolean(env && (env.linux || env.platform === 'linux'));
    const isMacOS = Boolean(env && (env.macos || env.platform === 'macos'));

    config.plugin('DefinePlugin').tap((args) => {
      args[0] = {
        ...args[0],
        __WINDOWS__: JSON.stringify(isWindows),
        __LINUX__: JSON.stringify(isLinux),
        __MACOS__: JSON.stringify(isMacOS),
      };
      return args;
    });
  });

  return webpack.resolveConfig();
};
