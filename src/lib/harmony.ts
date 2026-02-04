import { NoteName } from './music';

export type ChordType = 'triad' | 'tetrad';

export interface ChordInfo {
  degreeIndex: number; // 0-6
  romanNumeral: string;
  chordName: string; // e.g., "Do maj7"
  notes: string[]; // ["Do", "Mi", "Sol", "Si"]
  intervals: number[]; // relative to root of chord (e.g. [0, 4, 7, 11])
}

const ROMAN_NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

// Standard Intervals
const INTERVAL_MINOR_3RD = 3;
const INTERVAL_MAJOR_3RD = 4;
const INTERVAL_DIM_5TH = 6;
const INTERVAL_PERFECT_5TH = 7;
const INTERVAL_AUG_5TH = 8;
const INTERVAL_MINOR_7TH = 10;
const INTERVAL_MAJOR_7TH = 11;

/**
 * Generates the harmonic field for a given scale.
 * 
 * @param scaleNoteNames The 7 note names of the current scale (spelled correctly).
 * @param scalePitches The 7 pitch classes (0-11) corresponding to the note names.
 * @param type 'triad' or 'tetrad'
 */
export function getHarmonicField(
  scaleNoteNames: string[],
  scalePitches: number[],
  type: ChordType = 'triad'
): ChordInfo[] {
  if (scaleNoteNames.length !== 7 || scalePitches.length !== 7) {
    return [];
  }

  const chords: ChordInfo[] = [];

  for (let i = 0; i < 7; i++) {
    const degreeIndices = type === 'triad' 
      ? [0, 2, 4] 
      : [0, 2, 4, 6];
    
    // Calculate actual indices in the scale array (wrapping around)
    const indices = degreeIndices.map(offset => (i + offset) % 7);
    
    // Get notes and pitches
    const chordNotes = indices.map(idx => scaleNoteNames[idx]);
    const chordPitches = indices.map(idx => scalePitches[idx]);
    
    const rootPitch = chordPitches[0];
    
    // Calculate intervals relative to chord root
    const intervals = chordPitches.map(p => (p - rootPitch + 12) % 12);
    
    // Determine Quality and Name
    const third = intervals[1]; // Should be index 1 (the 3rd)
    const fifth = intervals[2]; // Should be index 2 (the 5th)
    const seventh = type === 'tetrad' ? intervals[3] : undefined;

    let quality = '';
    let suffix = '';
    let roman = ROMAN_NUMERALS[i]; // Default uppercase

    // Triad Analysis
    const isMinor3 = third === INTERVAL_MINOR_3RD;
    const isMajor3 = third === INTERVAL_MAJOR_3RD;
    const isDim5 = fifth === INTERVAL_DIM_5TH;
    const isPerf5 = fifth === INTERVAL_PERFECT_5TH;
    const isAug5 = fifth === INTERVAL_AUG_5TH;

    // Tetrad Analysis
    const isMin7 = seventh === INTERVAL_MINOR_7TH;
    const isMaj7 = seventh === INTERVAL_MAJOR_7TH;
    const isDim7 = seventh === 9; // Diminished 7th (not common in major scale modes)

    if (isMajor3 && isPerf5) {
      // Major
      quality = 'Major';
      suffix = '';
      roman = roman; // Uppercase
      
      if (type === 'tetrad') {
        if (isMaj7) {
          suffix = 'maj7';
        } else if (isMin7) {
          suffix = '7'; // Dominant
        }
      }
    } else if (isMinor3 && isPerf5) {
      // Minor
      quality = 'Minor';
      suffix = 'm';
      roman = roman.toLowerCase();
      
      if (type === 'tetrad') {
        if (isMin7) {
          suffix = 'm7';
        } else if (isMaj7) {
          suffix = 'm(maj7)'; // Rare in diatonic
        }
      }
    } else if (isMinor3 && isDim5) {
      // Diminished base
      quality = 'Diminished';
      suffix = '°'; // or dim
      roman = roman.toLowerCase() + '°';
      
      if (type === 'tetrad') {
        if (isMin7) {
          // Half-diminished
          suffix = 'm7b5'; // or ø
          roman = ROMAN_NUMERALS[i].toLowerCase() + 'ø7';
        } else if (isDim7) {
          // Full diminished
          suffix = '°7'; // or dim7
          roman = ROMAN_NUMERALS[i].toLowerCase() + '°7';
        }
      }
    } else if (isMajor3 && isAug5) {
      // Augmented
      quality = 'Augmented';
      suffix = '+'; // or aug
      roman = roman + '+';
      
      if (type === 'tetrad') {
        if (isMaj7) suffix = '+maj7';
        if (isMin7) suffix = '+7';
      }
    }

    // Fallback for weird cases (should not happen in standard modes)
    if (!quality) {
      quality = 'Unknown';
      suffix = '?';
    }

    // Construct Chord Name
    const rootName = convertNoteToCifra(chordNotes[0]);
    const chordName = `${rootName}${suffix}`;

    chords.push({
      degreeIndex: i,
      romanNumeral: roman,
      chordName: chordName,
      notes: chordNotes,
      intervals,
    });
  }

  return chords;
}

function convertNoteToCifra(noteName: string): string {
  // Simple mapping from Portuguese Solfege to English Cifras
  // Do, Do#, Reb, Re, Re#, Mib, Mi, Fa, Fa#, Solb, Sol, Sol#, Lab, La, La#, Sib, Si
  const map: {[key: string]: string} = {
    'Do': 'C', 'Do#': 'C#', 'Reb': 'Db',
    'Re': 'D', 'Re#': 'D#', 'Mib': 'Eb',
    'Mi': 'E',
    'Fa': 'F', 'Fa#': 'F#', 'Solb': 'Gb',
    'Sol': 'G', 'Sol#': 'G#', 'Lab': 'Ab',
    'La': 'A', 'La#': 'A#', 'Sib': 'Bb',
    'Si': 'B'
  };
  return map[noteName] || noteName;
}
