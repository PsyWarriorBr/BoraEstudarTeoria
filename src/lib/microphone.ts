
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
    
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach(track => track.stop());
      this.mediaStream = null;
    }
    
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
    if (!AudioRecord) {
        console.warn("AudioRecord module not loaded.");
        return;
    }
    
    if (this.isRunning) return;

    const options = {
      sampleRate: 44100,
      channels: 1,
      bitsPerSample: 16,
      audioSource: 1,
      wavFile: 'test.wav',
      bufferSize: 2048
    };

    AudioRecord.init(options);
    
    // Remove previous listeners just in case (though init might not clear them)
    // Actually AudioRecord.on returns a subscription, but the library might not expose a clean removeAll.
    // Ideally we assume stop() was called.

    AudioRecord.on('data', (data: string) => {
      if (!this.isRunning) return; // Ignore data if stopped
      
      // data is base64 encoded PCM
      const chunk = Buffer.from(data, 'base64');
      // 16-bit PCM -> Float32
      const floats = new Float32Array(chunk.length / 2);
      for (let i = 0; i < floats.length; i++) {
         // Convert Int16 to Float32 [-1.0, 1.0]
         // Reading little-endian 16-bit integer
         const int16 = chunk.readInt16LE(i * 2);
         floats[i] = int16 / 32768.0;
      }
      callback(floats);
    });

    this.isRunning = true;
    AudioRecord.start();
  }

  stop(): void {
    if (AudioRecord) {
        this.isRunning = false;
        AudioRecord.stop();
        // We can't easily remove specific listeners without storing the subscription, 
        // but checking isRunning in the callback handles the logic.
    }
  }
}

// Factory
export const Microphone = new (Platform.OS === 'web' ? WebMicrophone : NativeMicrophone)();
