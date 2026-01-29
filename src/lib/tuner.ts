
// Constants
export const A4 = 440;
export const NOTES = ["Do", "Do#", "Re", "Re#", "Mi", "Fa", "Fa#", "Sol", "Sol#", "La", "La#", "Si"];

export interface PitchResult {
  noteName: string;
  octave: number;
  frequency: number;
  cents: number;
  deviation: number; // raw diff in Hz
}

/**
 * Converts frequency to Note, Octave, and Cents
 */
export function getPitchFromFrequency(frequency: number): PitchResult | null {
  if (frequency <= 0) return null;

  // MIDI Note calculation: m = 69 + 12 * log2(f / 440)
  const midiNumFloat = 69 + 12 * Math.log2(frequency / A4);
  const midiNum = Math.round(midiNumFloat);
  
  // Note Name
  const noteIndex = midiNum % 12;
  const noteName = NOTES[noteIndex];
  
  // Octave (MIDI 60 is C4, so... C-1 is 0. standard: C4 is 60)
  // 12 semitones per octave. 
  // 60 / 12 = 5. C4. 
  const octave = Math.floor(midiNum / 12) - 1;

  // Target Frequency for this integer MIDI note
  const targetFrequency = A4 * Math.pow(2, (midiNum - 69) / 12);
  
  // Cents
  // cents = 1200 * log2(f / target_f)
  const cents = 1200 * Math.log2(frequency / targetFrequency);

  return {
    noteName,
    octave,
    frequency,
    cents: Math.round(cents),
    deviation: frequency - targetFrequency
  };
}

/**
 * Auto-Correlation Algorithm to detect pitch
 * Optimized for real-time usage with reasonable buffer sizes (e.g., 2048 or 4096)
 */
export function detectPitch(buffer: Float32Array, sampleRate: number): number | null {
  // Simple RMS check to ignore silence
  let rms = 0;
  for (let i = 0; i < buffer.length; i++) {
    rms += buffer[i] * buffer[i];
  }
  rms = Math.sqrt(rms / buffer.length);
  if (rms < 0.01) return null; // Too quiet

  // Auto-correlation
  // We only search for frequencies between 60Hz and 1200Hz (roughly B1 to D6)
  // This helps avoid octave errors and noise.
  
  // Min Period (High Freq 1200Hz) -> sampleRate / 1200
  // Max Period (Low Freq 60Hz) -> sampleRate / 60
  
  const minPeriod = Math.floor(sampleRate / 1200);
  const maxPeriod = Math.floor(sampleRate / 60);

  let bestPeriod = 0;
  let maxCorrelation = 0;

  // Standard Auto-correlation
  for (let p = minPeriod; p <= maxPeriod; p++) {
    let correlation = 0;
    
    // We sum up products. 
    // Optimization: Don't go to end of buffer, only up to buffer.length - p
    // And maybe limit the window to keep it fast (e.g. first 1000 samples)
    const len = Math.min(buffer.length - p, 1024); 
    
    for (let i = 0; i < len; i++) {
      correlation += buffer[i] * buffer[i + p];
    }
    
    // Normalized correlation (NSDF is better but standard AC is okay for simple tuner)
    // Let's stick to simple peak finding for now.
    
    if (correlation > maxCorrelation) {
      maxCorrelation = correlation;
      bestPeriod = p;
    }
  }

  // Parabolic interpolation for better precision
  // If we found a peak at bestPeriod, look at neighbors to refine
  // (Not implemented for simplicity, but good for precision)
  
  // Confidence check
  // If maxCorrelation is too low relative to energy, it might be noise
  // (Skipped for simplicity)

  if (maxCorrelation > 0.01 && bestPeriod > 0) {
      const frequency = sampleRate / bestPeriod;
      return frequency;
  }
  
  return null;
}

export interface AudioAnalysisResult {
    pitch: PitchResult | null;
    rms: number;
}

/**
 * Calculates RMS (Root Mean Square) for input level visualization
 */
export function calculateRMS(buffer: Float32Array): number {
    let sum = 0;
    for (let i = 0; i < buffer.length; i++) {
        sum += buffer[i] * buffer[i];
    }
    return Math.sqrt(sum / buffer.length);
}

/**
 * Enhanced Pitch Detection using McLeod Pitch Method (MPM) or YIN simplified
 * Standard autocorrelation is prone to octave errors.
 * This is a slightly more robust peak picking approach.
 */
export function detectPitchRobust(buffer: Float32Array, sampleRate: number): AudioAnalysisResult {
    const SIZE = buffer.length;
    const MAX_SAMPLES = Math.floor(SIZE / 2);
    const MIN_FREQUENCY = 60;
    const MAX_FREQUENCY = 1200;
    
    // 1. Calculate RMS
    const rms = calculateRMS(buffer);

    // Silence threshold
    if (rms < 0.02) {
        return { pitch: null, rms };
    }

    // Autocorrelation with normalization (simplified)
    const correlations = new Float32Array(MAX_SAMPLES);
    const minLag = Math.floor(sampleRate / MAX_FREQUENCY);
    const maxLag = Math.min(Math.floor(sampleRate / MIN_FREQUENCY), MAX_SAMPLES - 1);
    
    // Calculate correlations
    for (let lag = 0; lag < MAX_SAMPLES; lag++) {
        let sum = 0;
        for (let i = 0; i < MAX_SAMPLES; i++) {
            sum += buffer[i] * buffer[i + lag];
        }
        correlations[lag] = sum;
    }

    // Find the first major peak
    // We ignore the peak at lag 0 (which is perfect correlation)
    // We look for the first peak that descends and then ascends
    
    let d = 0;
    while (correlations[d] > correlations[d+1]) d++; // Go down the initial slope
    const start = Math.max(d, minLag);
    
    let maxVal = -1;
    let maxPos = -1;
    
    // Search for peak
    for (let i = start; i <= maxLag; i++) {
        if (correlations[i] > correlations[i-1] && correlations[i] > correlations[i+1]) {
            if (correlations[i] > maxVal) {
                maxVal = correlations[i];
                maxPos = i;
            }
        }
    }
    
    if (maxPos !== -1) {
        // Parabolic Interpolation
        const y1 = correlations[maxPos - 1];
        const y2 = correlations[maxPos];
        const y3 = correlations[maxPos + 1];
        
        const offset = (y1 - y3) / (2 * (y1 - 2 * y2 + y3));
        const truePeriod = maxPos + offset;
        
        const freq = sampleRate / truePeriod;
        
        // Filter out of range
        if (freq >= MIN_FREQUENCY && freq <= MAX_FREQUENCY) {
            const pitch = getPitchFromFrequency(freq);
            return { pitch, rms };
        }
    }

    return { pitch: null, rms };
}
