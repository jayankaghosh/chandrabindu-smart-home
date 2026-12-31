const path = require('path');
const {getDefaultConfig, mergeConfig} = require('@react-native/metro-config');

/**
 * Metro configuration
 * https://facebook.github.io/metro/docs/configuration
 *
 * @type {import('metro-config').MetroConfig}
 */
const config = {
  // src/shared.ts re-exports the web app's own helpers; src/games/fonts.ts reads the list of letters.
  watchFolders: [
    path.resolve(__dirname, '../../lib'),
    path.resolve(__dirname, '../../components/sleek'),
    path.resolve(__dirname, '../../public/games/fonts/tv'),
  ],
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
