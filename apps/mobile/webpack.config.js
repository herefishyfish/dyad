const webpack = require('@nativescript/webpack');
const { resolve } = require('path');

module.exports = (env) => {
  webpack.init(env);
  webpack.useConfig('angular');

  webpack.chainWebpack((config) => {
    const workspaceRoot = resolve(__dirname, '..', '..');

    config.resolve.alias.set('@dyad/core', resolve(workspaceRoot, 'libs/core/src/index.ts'));
    config.resolve.alias.set('@dyad/ui', resolve(workspaceRoot, 'libs/ui/src/index.ts'));

    config.plugin('DefinePlugin').tap((args) => {
      args[0] = {
        ...args[0],
        __WINDOWS__: JSON.stringify(false),
        __LINUX__: JSON.stringify(false),
        __MACOS__: JSON.stringify(false),
      };
      return args;
    });
  });

  return webpack.resolveConfig();
};
