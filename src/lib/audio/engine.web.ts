import * as Tone from 'tone';
import { Asset } from 'expo-asset';
import { AudioEngine } from './AudioEngine';
import { RAW_SAMPLES, getNoteName } from './samples';

class WebAudioEngine implements AudioEngine {
    private sampler: Tone.Sampler | null = null;
    private fallbackSynth: Tone.PolySynth | null = null;
    private isInitialized = false;
    private initializationPromise: Promise<void> | null = null;
    private hasLoadError = false;

    async init(): Promise<void> {
        if (this.isInitialized) return;
        if (this.initializationPromise) return this.initializationPromise;

        this.initializationPromise = (async () => {
            // Ensure Audio Context is running
            if (Tone.context.state !== 'running') {
                try {
                    await Tone.start();
                    console.log('WebAudioEngine: Audio Context Started');
                } catch (e) {
                    console.warn('WebAudioEngine: Tone.start failed:', e);
                }
            }

            const normalizedSamples: Record<string, string> = {};

            try {
                await Promise.all(Object.keys(RAW_SAMPLES).map(async (key) => {
                    const raw = RAW_SAMPLES[key];
                    
                    const asset = Asset.fromModule(raw);
                    if (!asset.uri) {
                        await asset.downloadAsync();
                    }

                    let uri = asset.uri || asset.localUri;
                    if (!uri) {
                        // Fallback to string representation if all else fails
                        uri = String(raw);
                    }
                    
                    normalizedSamples[key] = uri;
                }));
            } catch (e) {
                console.error("WebAudioEngine: Error resolving assets:", e);
                Object.keys(RAW_SAMPLES).forEach(key => {
                     normalizedSamples[key] = String(RAW_SAMPLES[key]);
                });
            }

            // Create Sampler with resolved URIs
            await new Promise<void>((resolve) => {
                const urls = normalizedSamples;
                
                let loaded = false;
                this.sampler = new Tone.Sampler({
                    urls: urls,
                    release: 1.0,
                    baseUrl: "",
                    onload: () => {
                        console.log('WebAudioEngine: Sampler loaded');
                        loaded = true;
                        resolve();
                    },
                    onerror: (e) => {
                        console.warn('WebAudioEngine: Sampler load error', e);
                        // Don't reject, allow fallback
                        resolve();
                    }
                }).toDestination();
            });

            if (this.sampler && this.sampler.loaded) {
                this.hasLoadError = false;
            } else {
                // If Tone.Sampler says not loaded but we got here via onload, it might be a false negative or async state.
                // However, if we are here via onerror or timeout, it's a failure.
                // Let's trust Tone.Sampler.loaded but also check if we have a valid object.
                 if (this.sampler) {
                    this.hasLoadError = false;
                 } else {
                    console.error('WebAudioEngine: Sampler failed to load. Using Fallback.');
                    this.hasLoadError = true;
                    this.fallbackSynth = new Tone.PolySynth(Tone.Synth).toDestination();
                 }
            }

            Tone.Destination.volume.value = -2;
            this.isInitialized = true;
            console.log('WebAudioEngine: Initialized');
        })();

        return this.initializationPromise;
    }

    async preloadNotes(midis: number[]): Promise<void> {
        // Web loads all at init, but we ensure context here
        if (!this.isInitialized) await this.init();
        await Tone.loaded();
    }

    playNote(midi: number, velocity: number = 127, time?: number): void {
        if (!this.isInitialized) {
            console.warn('WebAudioEngine: Not initialized');
            return;
        }

        const note = getNoteName(midi);
        const vel = velocity / 127;

        if (!this.hasLoadError && this.sampler && this.sampler.loaded) {
            this.sampler.triggerAttackRelease(note, 2.0, time, vel);
        } else {
            if (!this.fallbackSynth) {
                this.fallbackSynth = new Tone.PolySynth(Tone.Synth).toDestination();
            }
            this.fallbackSynth.triggerAttackRelease(note, 0.5, time, vel);
        }
    }

    playChord(midis: number[], velocity: number = 127, strumMs: number = 0): void {
        if (!this.isInitialized) return;

        const now = Tone.now();
        const vel = velocity / 127;
        const strumSeconds = strumMs / 1000;

        midis.forEach((midi, index) => {
            const note = getNoteName(midi);
            const time = now + (index * strumSeconds);

            if (!this.hasLoadError && this.sampler && this.sampler.loaded) {
                this.sampler.triggerAttackRelease(note, 2.0, time, vel);
            } else {
                 if (!this.fallbackSynth) this.fallbackSynth = new Tone.PolySynth(Tone.Synth).toDestination();
                 this.fallbackSynth.triggerAttackRelease(note, 0.5, time, vel);
            }
        });
    }

    now(): number {
        return Tone.now();
    }

    stopAll(): void {
        if (this.sampler) this.sampler.releaseAll();
        if (this.fallbackSynth) this.fallbackSynth.releaseAll();
        
        // Cancel all scheduled events on the Transport to prevent future notes from playing
        // (Use with caution if sharing Transport, but here we likely own it or want silence)
        Tone.Transport.cancel();
        
        // Also mute destination briefly to kill any tails? 
        // Tone.Destination.mute = true;
        // setTimeout(() => Tone.Destination.mute = false, 100);
    }

    dispose(): void {
        if (this.sampler) {
            this.sampler.dispose();
            this.sampler = null;
        }
        if (this.fallbackSynth) {
            this.fallbackSynth.dispose();
            this.fallbackSynth = null;
        }
        this.isInitialized = false;
    }
}

export const webAudioEngine = new WebAudioEngine();
