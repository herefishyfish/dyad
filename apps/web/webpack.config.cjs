const path = require('path');
const webpack = require('webpack');
const { AngularWebpackPlugin } = require('@ngtools/webpack');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');
const CopyWebpackPlugin = require('copy-webpack-plugin');
const postcssNsToWeb = require('./postcss-ns-to-web.cjs');

const workspaceRoot = path.resolve(__dirname, '..', '..');
const webRoot = __dirname;
const outDir = path.resolve(workspaceRoot, 'dist/apps/web');

module.exports = (_env, argv) => {
  const isProd = argv?.mode === 'production';

  return {
    mode: isProd ? 'production' : 'development',
    devtool: isProd ? 'source-map' : 'eval-cheap-module-source-map',
    entry: {
      main: path.resolve(webRoot, 'src/main.ts'),
      styles: path.resolve(webRoot, 'src/styles.css'),
    },
    output: {
      path: outDir,
      filename: '[name].js',
      publicPath: '/',
      clean: true,
    },
    resolve: {
      extensions: ['.ts', '.mjs', '.js'],
      alias: {
        '@dyad/core': path.resolve(workspaceRoot, 'libs/core/src/index.ts'),
        '@dyad/ui': path.resolve(workspaceRoot, 'libs/ui/src/index.ts'),
        '@dyad/desktop-features': path.resolve(workspaceRoot, 'apps/desktop/src/app/features'),
      },
    },
    module: {
      rules: [
        {
          test: /\.[cm]?tsx?$/,
          use: [
            {
              loader: path.resolve(webRoot, 'ns-inline-css-to-web.loader.cjs'),
            },
            {
              loader: '@ngtools/webpack',
            },
          ],
        },
        {
          test: /\.[cm]?js$/,
          include: /[\\/]node_modules[\\/]@angular[\\/]/,
          use: {
            loader: 'babel-loader',
            options: {
              cacheDirectory: true,
              compact: false,
              plugins: ['@angular/compiler-cli/linker/babel'],
            },
          },
        },
        {
          test: /\.css$/,
          use: [
            MiniCssExtractPlugin.loader,
            {
              loader: 'css-loader',
              options: { url: false, importLoaders: 1 },
            },
            {
              loader: 'postcss-loader',
              options: {
                postcssOptions: {
                  plugins: [postcssNsToWeb()],
                },
              },
            },
          ],
        },
      ],
    },
    plugins: [
      new AngularWebpackPlugin({
        tsconfig: path.resolve(webRoot, 'tsconfig.json'),
        jitMode: false,
        directTemplateLoading: true,
      }),
      new MiniCssExtractPlugin({
        filename: '[name].css',
      }),
      new webpack.DefinePlugin({
        __WINDOWS__: JSON.stringify(false),
        __LINUX__: JSON.stringify(false),
        __MACOS__: JSON.stringify(false),
        __ANDROID__: JSON.stringify(false),
        __IOS__: JSON.stringify(false),
        __WEB__: JSON.stringify(true),
        ngDevMode: JSON.stringify(!isProd),
        ngJitMode: JSON.stringify(false),
      }),
      new CopyWebpackPlugin({
        patterns: [
          {
            from: path.resolve(webRoot, 'index.html'),
            to: path.resolve(outDir, 'index.html'),
          },
          {
            from: path.resolve(workspaceRoot, 'apps/desktop/src/fonts'),
            to: path.resolve(outDir, 'fonts'),
            noErrorOnMissing: true,
          },
          {
            from: path.resolve(workspaceRoot, 'apps/desktop/src/assets/images'),
            to: path.resolve(outDir, 'assets/images'),
            noErrorOnMissing: true,
          },
        ],
      }),
    ],
    optimization: {
      runtimeChunk: 'single',
    },
    devServer: {
      port: 4200,
      host: 'localhost',
      historyApiFallback: true,
      hot: false,
      static: {
        directory: outDir,
      },
    },
    stats: 'minimal',
  };
};
