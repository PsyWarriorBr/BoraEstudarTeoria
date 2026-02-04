// Learn more https://docs.expo.io/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// Add 'wav' to assetExts if not already present
if (config.resolver && config.resolver.assetExts) {
  if (!config.resolver.assetExts.includes('wav')) {
    config.resolver.assetExts.push('wav');
  }
}

module.exports = config;
