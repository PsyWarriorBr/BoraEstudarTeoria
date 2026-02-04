
import { Platform } from 'react-native';
import { Buffer } from 'buffer';

// Type definition for the callback
export type AudioBufferCallback = (buffer: Float32Array) => void;

export interface MicrophoneInterface {
  start(callback: AudioBufferCallback): Promise<void>;
  stop(): void;
}

// Native Module Mock/Interface for TypeScript
// If types are missing, we can declare them here or in a d.ts
// but for now we'll assume the import works or cast to any if needed.
let AudioRecord: any;
if (Platform.OS !== 'web') {
    try {
        AudioRecord = require('react-native-audio-record').default;
    } catch (e) {
        console.warn('Failed to load react-native-audio-record', e);
    }
}

/**
 * Web Microphone Implementation using Web Audio API
 */
class WebMicrophone implements MicrophoneInterface {
  private audioContext: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private animationFrameId: number | null = null;
  private isRunning: boolean = false;

  async start(callback: AudioBufferCallback): Promise<void> {
    if (this.isRunning) return;

    try {
      // 1. Create Audio Context
      const AudioContextClass = (window as any).AudioContext || (window as any).webkitAudioContext;
      this.audioContext = new AudioContextClass();

      if (!this.audioContext) {
        throw new Error("AudioContext not supported or failed to initialize");
      }
      
      // 2. Get User Media
      this.mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      
      // 3. Setup Nodes
      this.source = this.audioContext.createMediaStreamSource(this.mediaStream);
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 2048; // Buffer size will be fftSize
      
      this.source.connect(this.analyser);
      
      // 4. Start Loop
      this.isRunning = true;
      const bufferLength = this.analyser.fftSize;
      const dataArray = new Float32Array(bufferLength);
      
      const loop = () => {
        if (!this.isRunning || !this.analyser) return;
        
        this.analyser.getFloatTimeDomainData(dataArray);
        callback(dataArray);
        
        this.animationFrameId = requestAnimationFrame(loop);
      };
      
      loop();
      
    } catch (error) {
      console.error("Error starting web microphone:", error);
      throw error;
    }
  }

  stop(): void {
    this.isRunning = false;
    if (this.animationFrameId) cancelAnimationFrame(this.animationFrameId);
    
    try {
      if (this.source) {
        this.source.disconnect();
        this.source = null;
      }
      const tracks = this.mediaStream && typeof this.mediaStream.getTracks === 'function'
        ? this.mediaStream.getTracks()
        : [];
      tracks.forEach(track => {
        try {
          if (track && typeof track.stop === 'function') track.stop();
        } catch {}
      });
      this.mediaStream = null;
    } catch {}
    
    if (this.audioContext) {
      this.audioContext.close();
      this.audioContext = null;
    }
  }
}

/**
 * Native Microphone Implementation Placeholder
 * 
 * NOTE: Expo Managed Workflow does NOT support raw PCM audio access out of the box with expo-av.
 * To use this Tuner on Android/iOS, you must:
 * 1. Run `npx expo prebuild` to generate native directories.
 * 2. Install `react-native-audio-record`: `npm install react-native-audio-record`
 * 3. Rebuild: `npx expo run:android` or `npx expo run:ios`
 * 
 * Uncomment the code below to use the native implementation:
 */
/*
import AudioRecord from 'react-native-audio-record';
import { Buffer } from 'buffer'; // You might need 'buffer' package: npm install buffer

class NativeMicrophoneImpl implements MicrophoneInterface {
  async start(callback: AudioBufferCallback): Promise<void> {
    const options = {
      sampleRate: 44100,
      channels: 1,
      bitsPerSample: 16,
      audioSource: 6,
      wavFile: 'test.wav'
    };

    AudioRecord.init(options);
    
    AudioRecord.on('data', (data) => {
      // data is base64 encoded PCM
      // Convert to Float32Array
      // This part requires 'buffer' or similar base64 decoder
      // For brevity:
      // const chunk = Buffer.from(data, 'base64');
      // const floats = new Float32Array(chunk.length / 2);
      // for (let i = 0; i < floats.length; i++) {
      //    floats[i] = chunk.readInt16LE(i * 2) / 32768.0;
      // }
      // callback(floats);
    });

    AudioRecord.start();
  }

  stop(): void {
    AudioRecord.stop();
  }
}
*/

class NativeMicrophone implements MicrophoneInterface {
  private isRunning = false;

  async start(callback: AudioBufferCallback): Promise<void> {
    console.log("[NativeMicrophone] Start called. AudioRecord:", AudioRecord);
    if (!AudioRecord) {
        console.warn("AudioRecord module not loaded.");
        throw new Error("NATIVE_MODULE_MISSING");
    }
    
    if (this.isRunning) return;

    try {
        const options = {
            sampleRate: 44100,
            channels: 1,
            bitsPerSample: 16,
            audioSource: 1,
            wavFile: 'test.wav',
            bufferSize: 1024
        };

        console.log("[NativeMicrophone] Calling init...");
        AudioRecord.init(options);
        console.log("[NativeMicrophone] Init success.");
        
        AudioRecord.on('data', (data: string) => {
            if (!this.isRunning) return; 
            const chunk = Buffer.from(data, 'base64');
            const floats = new Float32Array(chunk.length / 2);
            for (let i = 0; i < floats.length; i++) {
                const int16 = chunk.readInt16LE(i * 2);
                floats[i] = int16 / 32768.0;
            }
            callback(floats);
        });

        this.isRunning = true;
        console.log("[NativeMicrophone] Calling start...");
        AudioRecord.start();
        console.log("[NativeMicrophone] Start success.");
    } catch (e: any) {
        console.error("[NativeMicrophone] Error:", e);
        throw e;
    }
  }

  stop(): void {
    if (AudioRecord) {
        this.isRunning = false;
        try {
            const result = AudioRecord.stop();
            // Handle if stop returns a Promise (async) to avoid Unhandled Promise Rejection
            if (result && typeof result.catch === 'function') {
                result.catch((e: any) => console.warn("[NativeMicrophone] Stop error (ignorable):", e));
            }
        } catch (e) {
            console.warn("[NativeMicrophone] Stop error (ignorable):", e);
        }
    }
  }
}

// Factory
export const Microphone = new (Platform.OS === 'web' ? WebMicrophone : NativeMicrophone)();
