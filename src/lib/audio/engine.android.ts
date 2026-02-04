import { AudioEngine } from './AudioEngine';
import { Audio } from 'expo-av';
import { Asset } from 'expo-asset';
import { RAW_SAMPLES, getNoteName } from './samples';

// NOTE: This implementation uses expo-av for compatibility with Expo Go.
// The native OboeSampler module is preserved in 'modules/oboe-sampler' 
// but is currently bypassed to avoid "native module not found" errors in Expo Go.
// To switch back to Oboe (Low Latency), uncomment the NativeModule usage and build a Dev Client.

class AndroidAudioEngine implements AudioEngine {
    private isInitialized = false;
    private soundPool: Map<number, Audio.Sound> = new Map();
    private activeSounds: Set<Audio.Sound> = new Set();

    async init(): Promise<void> {
        if (this.isInitialized) return;

        try {
            await Audio.setAudioModeAsync({
                playsInSilentModeIOS: true,
                staysActiveInBackground: true,
                shouldDuckAndroid: false,
                playThroughEarpieceAndroid: false,
            });
            this.isInitialized = true;
            console.log('[AndroidAudioEngine] Initialized with expo-av');
        } catch (error) {
            console.error('[AndroidAudioEngine] Init failed:', error);
        }
    }

    async preloadNotes(midis: number[]): Promise<void> {
        if (!this.isInitialized) await this.init();

        const promises = midis.map(async (midi) => {
            if (this.soundPool.has(midi)) return;

            const noteName = getNoteName(midi);
            const source = RAW_SAMPLES[noteName];

            if (!source) {
                console.warn(`[AndroidAudioEngine] No sample for MIDI ${midi} (${noteName})`);
                return;
            }

            try {
                // Load the sound into memory
                const { sound } = await Audio.Sound.createAsync(
                    source,
                    { shouldPlay: false, volume: 1.0 }
                );
                this.soundPool.set(midi, sound);
            } catch (error) {
                console.error(`[AndroidAudioEngine] Failed to load MIDI ${midi}:`, error);
            }
        });

        await Promise.all(promises);
        console.log(`[AndroidAudioEngine] Preloaded ${this.soundPool.size} samples`);
    }

    playNote(midi: number, velocity: number = 127, time?: number): void {
        const sound = this.soundPool.get(midi);
        if (!sound) return;

        const volume = velocity / 127;
        const delayMs = time ? Math.max(0, Math.floor((time - this.now()) * 1000)) : 0;

        const play = async () => {
            try {
                // Reset to start just in case it was played before
                await sound.stopAsync(); 
                await sound.setVolumeAsync(volume);
                await sound.playAsync(); // Fire and forget for lowest JS latency
                this.activeSounds.add(sound);
            } catch (error) {
                console.warn('[AndroidAudioEngine] Play error:', error);
            }
        };

        if (delayMs > 5) {
            setTimeout(play, delayMs);
        } else {
            play();
        }
    }

    playChord(midis: number[], velocity: number = 127, strumMs: number = 0): void {
        midis.forEach((midi, index) => {
            const delay = strumMs > 0 ? index * (strumMs / 1000) : 0; // strumMs is in ms, playNote takes seconds or direct
            // For simplicity, we handle strum in ms here
            if (strumMs > 0) {
                setTimeout(() => this.playNote(midi, velocity), index * strumMs);
            } else {
                this.playNote(midi, velocity);
            }
        });
    }

    stopAll(): void {
        this.activeSounds.forEach(async (sound) => {
            try {
                await sound.stopAsync();
            } catch (e) {
                // Ignore errors on stop
            }
        });
        this.activeSounds.clear();
    }

    now(): number {
        return global.performance.now() / 1000.0;
    }

    async dispose(): Promise<void> {
        const promises = Array.from(this.soundPool.values()).map(sound => sound.unloadAsync());
        await Promise.all(promises);
        this.soundPool.clear();
        this.activeSounds.clear();
        this.isInitialized = false;
    }
}

export const androidAudioEngine = new AndroidAudioEngine();
