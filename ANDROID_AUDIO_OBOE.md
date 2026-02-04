# Android Low Latency Audio (Oboe) Implementation

This project uses a hybrid audio architecture:
- **Web**: Tone.js (Web Audio API)
- **Android**: Oboe (C++ AAudio/OpenSL ES) via a custom Expo Module.

## Prerequisites

1.  **Expo SDK 54** (Installed)
2.  **Android NDK** (Required for building C++ code)
    - Usually installed via Android Studio > SDK Manager > SDK Tools > NDK (Side by side).
3.  **CMake** (Required for build)

## Architecture

The Android implementation bypasses the Java Audio Bridge (AudioTrack) used by `expo-av` and talks directly to the system audio server using **Oboe** (Google's C++ library).

### Components

1.  **`src/lib/audio/AudioEngine.ts`**: Unified Interface.
2.  **`modules/oboe-sampler`**: Local Expo Module containing native code.
    - `android/src/main/cpp`: C++ Source (Engine, Mixer, WAV Parser).
    - `android/src/main/java`: Kotlin JNI Bridge.
3.  **`src/lib/audio/engine.android.ts`**: TS Adapter calling the native module.

## Setup & Build

Since this uses native code, you **cannot** use Expo Go. You must use a Development Build.

1.  **Install Dependencies**:
    ```bash
    npm install
    ```

2.  **Prebuild (Generate Android Project)**:
    This links the local module and configures Gradle/CMake.
    ```bash
    npx expo prebuild --platform android --clean
    ```

3.  **Run on Device/Emulator**:
    ```bash
    npx expo run:android
    ```

## Adding Samples

Samples are located in `assets/samples/nylon`.
The system maps MIDI numbers (C2=36 to E5=64) to these files.

To add a new sample:
1.  Add the `.wav` file to `assets/samples/nylon`.
2.  Update `src/lib/audio/samples.ts` to include the `require(...)` statement.

## Troubleshooting

### "OboeSampler module not found"
- Ensure you ran `npx expo prebuild` after creating the module files.
- Restart the metro bundler with `npx expo start --clear`.

### No Audio on Android
- Check Logcat: `adb logcat -s OboeAudioEngine`.
- Look for "Stream opened" or "Failed to load sample".
- Ensure samples are standard WAV (16-bit PCM or 32-bit Float).

### Latency Issues
- The engine requests `PerformanceMode::LowLatency` and `SharingMode::Exclusive`.
- Some devices may not support Exclusive mode and fallback to Shared.
- Bluetooth headphones add significant latency (~200ms). Use wired headphones or speakers for testing.
