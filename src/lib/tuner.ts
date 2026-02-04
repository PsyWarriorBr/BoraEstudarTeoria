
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

export function getPitchFromFrequencyA4(frequency: number, a4: number): PitchResult | null {
  if (frequency <= 0) return null;
  const midiNumFloat = 69 + 12 * Math.log2(frequency / a4);
  const midiNum = Math.round(midiNumFloat);
  const noteIndex = midiNum % 12;
  const noteName = NOTES[noteIndex];
  const octave = Math.floor(midiNum / 12) - 1;
  const targetFrequency = a4 * Math.pow(2, (midiNum - 69) / 12);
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
    // Otimização: Usar apenas metade do buffer para correlação (janela deslizante)
    // para garantir que tenhamos dados "futuros" para multiplicar.
    // Mas na verdade, para buffer fixo, podemos usar (SIZE - lag).
    
    const MIN_FREQUENCY = 60;
    const MAX_FREQUENCY = 1200;
    
    // 1. Calculate RMS
    const rms = calculateRMS(buffer);

    // Silence threshold
    if (rms < 0.02) {
        return { pitch: null, rms };
    }

    // --- OTIMIZAÇÃO: Downsampling para busca grossa (Coarse Search) ---
    // Fator 4 reduz a complexidade em ~16x
    const DOWN_FACTOR = 4;
    const effSampleRate = sampleRate / DOWN_FACTOR;
    const dsSize = Math.floor(SIZE / DOWN_FACTOR);
    const downsampled = new Float32Array(dsSize);
    
    for (let i = 0; i < dsSize; i++) {
        downsampled[i] = buffer[i * DOWN_FACTOR];
    }

    const minLagDs = Math.floor(effSampleRate / MAX_FREQUENCY);
    const maxLagDs = Math.floor(effSampleRate / MIN_FREQUENCY);
    
    // Coarse Autocorrelation
    // Precisamos buscar picos no sinal decimado
    let bestCoarseLag = -1;
    let maxCoarseCorr = -1;

    // Janela de correlação no decimado
    // Usamos metade do buffer decimado para correlacionar
    const corrLenDs = Math.floor(dsSize / 2);

    for (let lag = minLagDs; lag <= maxLagDs; lag++) {
        let sum = 0;
        for (let i = 0; i < corrLenDs; i++) {
            sum += downsampled[i] * downsampled[i + lag];
        }
        
        // Simples detecção de pico (poderíamos usar NSDF, mas vamos manter simples e rápido)
        if (sum > maxCoarseCorr) {
            maxCoarseCorr = sum;
            bestCoarseLag = lag;
        }
    }

    // Se não achou nada razoável
    if (bestCoarseLag === -1) {
         return { pitch: null, rms };
    }

    // --- Refinamento (Fine Search) ---
    // O pico real está por perto de bestCoarseLag * DOWN_FACTOR
    // Vamos buscar +/- DOWN_FACTOR * 2 ao redor
    const centerLag = bestCoarseLag * DOWN_FACTOR;
    const searchRadius = DOWN_FACTOR * 2;
    
    const minFineLag = Math.max(Math.floor(sampleRate / MAX_FREQUENCY), centerLag - searchRadius);
    const maxFineLag = Math.min(Math.floor(sampleRate / MIN_FREQUENCY), centerLag + searchRadius, SIZE - 1);
    
    let maxVal = -1;
    let maxPos = -1;
    
    // Janela de correlação original
    // Deve ser consistente com o tamanho usado no coarse (proporcionalmente)
    // Coarse usou metade do dsSize. Fine deve usar metade do SIZE (ou equivalente).
    // Para ser seguro e rápido, usamos 1024 amostras (se buffer for 2048)
    const corrLen = Math.floor(SIZE / 2);

    // Array para guardar correlações locais para interpolação
    // Precisamos de acesso aleatório ao redor do pico
    const localCorrs: {[key: number]: number} = {};

    for (let lag = minFineLag; lag <= maxFineLag; lag++) {
        let sum = 0;
        for (let i = 0; i < corrLen; i++) {
            sum += buffer[i] * buffer[i + lag];
        }
        localCorrs[lag] = sum;
        
        if (sum > maxVal) {
            maxVal = sum;
            maxPos = lag;
        }
    }
    
    if (maxPos !== -1) {
        // Verificar se é realmente um pico local (maior que vizinhos)
        const prev = localCorrs[maxPos - 1] || 0;
        const next = localCorrs[maxPos + 1] || 0;
        
        if (maxVal > prev && maxVal > next) {
             // Parabolic Interpolation
            const y1 = prev;
            const y2 = maxVal;
            const y3 = next;
            
            const offset = (y1 - y3) / (2 * (y1 - 2 * y2 + y3));
            const truePeriod = maxPos + offset;
            
            const freq = sampleRate / truePeriod;
            
            // Filter out of range
            if (freq >= MIN_FREQUENCY && freq <= MAX_FREQUENCY) {
                const pitch = getPitchFromFrequency(freq);
                return { pitch, rms };
            }
        }
    }
    
    return { pitch: null, rms };
}
