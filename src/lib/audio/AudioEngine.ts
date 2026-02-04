export interface AudioEngine {
  /**
   * Initialize the audio engine.
   * On Web: Starts the Tone.js context (must be called after user interaction).
   * On Android: Initializes Oboe stream and loads the native library.
   */
  init(): Promise<void>;

  /**
   * Preload a set of notes into memory.
   * @param midis Array of MIDI note numbers to preload.
   */
  preloadNotes(midis: number[]): Promise<void>;

  /**
   * Play a single note.
   * @param midi MIDI note number.
   * @param velocity Optional velocity (0-127), default 127.
   * @param time Optional scheduling time (Web: AudioContext time, Android: Ignored or mapped to delay).
   */
  playNote(midi: number, velocity?: number, time?: number): void;

  /**
   * Play a chord with optional strumming.
   * @param midis Array of MIDI note numbers.
   * @param velocity Optional velocity (0-127), default 127.
   * @param strumMs Optional delay between notes in milliseconds.
   */
  playChord(midis: number[], velocity?: number, strumMs?: number): void;

  /**
   * Get the current audio context time in seconds.
   */
  now(): number;

  /**
   * Stop all currently playing sounds immediately.
   */
  stopAll(): void;

  /**
   * Dispose of the engine and release resources.
   */
  dispose(): void;
}
