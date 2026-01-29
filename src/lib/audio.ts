import { Platform } from 'react-native';

type ExecutionMode = 'up' | 'down' | 'pingpong';

export class WebSynthEngine {
  private audioCtx: AudioContext | null = null;
  private isPlaying: boolean = false;
  private timer: number | null = null;
  private currentSequence: number[] = [];
  private currentIndex: number = 0;
  private direction: number = 1;
  private onTick: ((index: number) => void) | null = null;
  private bpm: number = 40;
  private mode: ExecutionMode = 'up';

  constructor() {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioContext) {
        this.audioCtx = new AudioContext();
      }
    }
  }

  public async init() {
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      try {
        await this.audioCtx.resume();
        console.log('WebSynth: AudioContext resumed');
      } catch (e) {
        console.error('WebSynth: Error resuming AudioContext', e);
      }
    }
  }

  private midiToFreq(midi: number) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  public playTone(midi: number) {
    if (!this.audioCtx) return;
    
    // Ensure context is running (user interaction policy)
    if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(e => console.error('WebSynth: Resume failed', e));
    }

    try {
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        
        osc.type = 'sawtooth';
        const freq = this.midiToFreq(midi);
        osc.frequency.value = freq;
        
        // Envelope
        const t = this.audioCtx.currentTime;
        gain.gain.setValueAtTime(0.1, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
        
        osc.connect(gain);
        gain.connect(this.audioCtx.destination);
        
        osc.start();
        osc.stop(t + 0.5);
    } catch (e) {
        console.error('WebSynth: Error playing tone', e);
    }
  }

  public play(sequence: number[], bpm: number, mode: ExecutionMode, onTick: (index: number) => void) {
    // Robustness: Stop any existing playback first
    this.stop();
    
    if (sequence.length === 0) return;

    console.log('WebSynth: Starting playback', { sequence, bpm, mode });
    
    this.currentSequence = sequence;
    this.bpm = bpm;
    this.mode = mode;
    this.onTick = onTick;
    this.isPlaying = true;
    
    // Initial index setup
    if (this.mode === 'down') {
        this.currentIndex = this.currentSequence.length - 1;
    } else {
        this.currentIndex = 0;
    }
    this.direction = 1;

    // Use recursive setTimeout loop with dynamic interval
    const tick = () => {
        if (!this.isPlaying) return;
        
        // Safety check
        if (this.currentIndex < 0 || this.currentIndex >= this.currentSequence.length) {
            // Should not happen if logic is correct, but auto-recover
             if (this.mode === 'down') this.currentIndex = this.currentSequence.length - 1;
             else this.currentIndex = 0;
        }

        const note = this.currentSequence[this.currentIndex];
        this.playTone(note);
        
        if (this.onTick) this.onTick(this.currentIndex);

        // Next index logic based on CURRENT mode (allows realtime change)
        if (this.mode === 'up') {
            this.currentIndex++;
            if (this.currentIndex >= this.currentSequence.length) this.currentIndex = 0;
        } else if (this.mode === 'down') {
            this.currentIndex--;
            if (this.currentIndex < 0) this.currentIndex = this.currentSequence.length - 1;
        } else if (this.mode === 'pingpong') {
            let nextIndex = this.currentIndex + this.direction;
            
            // Ping-pong logic: 0 -> 1 -> ... -> max -> max-1 -> ... -> 0 -> 1
            if (nextIndex >= this.currentSequence.length) {
                // Hit top, bounce back
                // If length is 1, stay at 0
                if (this.currentSequence.length > 1) {
                    nextIndex = this.currentSequence.length - 2;
                    this.direction = -1;
                } else {
                    nextIndex = 0;
                }
            } else if (nextIndex < 0) {
                // Hit bottom, bounce up
                if (this.currentSequence.length > 1) {
                    nextIndex = 1;
                    this.direction = 1;
                } else {
                    nextIndex = 0;
                }
            }
            this.currentIndex = nextIndex;
        }

        // Schedule next tick dynamically using current BPM
        const intervalMs = 60000 / this.bpm;
        this.timer = window.setTimeout(tick, intervalMs);
    };

    tick();
  }

  public setBpm(bpm: number) {
      console.log(`WebSynth: BPM updated to ${bpm}`);
      this.bpm = bpm;
      // Next tick will pick up new BPM automatically
  }

  public setMode(mode: ExecutionMode) {
      console.log(`WebSynth: Mode updated to ${mode}`);
      this.mode = mode;
      // If switching to pingpong, direction remains whatever it was (1 or -1).
      // If undefined/0, set to 1.
      if (this.direction === 0) this.direction = 1;
  }

  public stop() {
    this.isPlaying = false;
    if (this.timer !== null) {
        clearTimeout(this.timer);
        this.timer = null;
    }
    // Notify stopped state
    if (this.onTick) this.onTick(-1);
    console.log('WebSynth: Stopped');
  }
}

export const webSynth = new WebSynthEngine();
