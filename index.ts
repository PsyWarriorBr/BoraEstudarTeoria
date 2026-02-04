import { Platform } from 'react-native';

// Polyfill only for Native (iOS/Android)
if (Platform.OS !== 'web') {
  try {
    require('react-native-url-polyfill/auto');
  } catch (e) {
    console.warn('Failed to load react-native-url-polyfill:', e);
  }
}

// Log initialization
console.log('App initialization started');

import { registerRootComponent } from 'expo';
import App from './App';

registerRootComponent(App);

