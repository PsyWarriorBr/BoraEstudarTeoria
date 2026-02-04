import { Platform } from 'react-native';
import { AudioEngine } from './AudioEngine';
import { webAudioEngine } from './engine.web';

// We perform a platform check.
// Note: React Native's metro bundler will often resolve .web.ts and .android.ts automatically
// if we import from './engine'. But here we are explicit to separate dependencies.

let engine: AudioEngine;

if (Platform.OS === 'web') {
    engine = webAudioEngine;
} else {
    // Dynamic require to avoid bundling native module on web
    // However, since we split files, we can just import the android one.
    // But to be safe and avoid "NativeModule not found" on Web at runtime if bundler leaks:
    const { androidAudioEngine } = require('./engine.android');
    engine = androidAudioEngine;
}

export const audioEngine = engine;
