import { NOTES, STRING_TUNING } from './constants';

export type NoteName = typeof NOTES[number];

export const MODES = [
  { name: 'Jônio', offset: 0 },
  { name: 'Dórico', offset: 1 },
  { name: 'Frígio', offset: 2 },
  { name: 'Lídio', offset: 3 },
  { name: 'Mixolídio', offset: 4 },
  { name: 'Eólio', offset: 5 },
  { name: 'Lócrio', offset: 6 },
];

// Major scale intervals (W, W, H, W, W, W, H) -> semitones from root
const MAJOR_SCALE_INTERVALS = [0, 2, 4, 5, 7, 9, 11];

// Get notes of a scale (indices 0-11)
export function getScaleNotes(rootIndex: number, modeIndex: number): number[] {
  // 1. Generate the Parent Major Scale (always Ionian)
  const majorScaleNotes: number[] = [];
  let currentNote = rootIndex;
  
  // Major Scale Intervals: W, W, H, W, W, W, H
  const intervals = [2, 2, 1, 2, 2, 2, 1]; 
  
  majorScaleNotes.push(currentNote);
  for (let i = 0; i < 6; i++) {
      currentNote = (currentNote + intervals[i]) % 12;
      majorScaleNotes.push(currentNote);
  }

  // 2. Rotate to get the Mode
  // If modeIndex is 0 (Ionian), take as is.
  // If modeIndex is 1 (Dorian), rotate left by 1 (start at 2nd note).
  const effectiveModeIndex = modeIndex % 7;
  
  const modeNotes = [
      ...majorScaleNotes.slice(effectiveModeIndex),
      ...majorScaleNotes.slice(0, effectiveModeIndex)
  ];
  
  return modeNotes;
}

export interface FretboardNote {
  stringIndex: number;
  fret: number;
  noteIndex: number; // 0-11 (C, C#, etc.)
  interval: number; // 0 (Root) to 6 (Major 7th etc) relative to root
  isRoot?: boolean; // Optional explicit root marker
  score?: number; // Optional scoring for algorithm
}

// Single source of truth for MIDI calculation
export function getFretMidi(stringIndex: number, fret: number): number {
  return STRING_TUNING[stringIndex] + fret;
}

export function generate3NPS(
  rootNoteIndex: number,
  modeIndex: number,
  hintFret: number = 0
): { notes: FretboardNote[], valid: boolean } {
  const scaleNotes = getScaleNotes(rootNoteIndex, modeIndex);
  
  // Strategy:
  // Generate on Strings 5 -> 1 (Indices 1, 2, 3, 4, 5)
  // Index 0 = Low E (6th) - IGNORE in shape generation
  const startStringIndex = 1; 
  const stringIndices = [1, 2, 3, 4, 5]; 

  // CORRECTION: Anchor on the Nth degree of the scale based on modeIndex
  // This ensures the shape "walks" up the fretboard as mode changes (Ionian -> Dorian -> etc.)
  // Mode 0 (Ionian) -> Anchor on Index 0 (Root)
  // Mode 1 (Dorian) -> Anchor on Index 1 (2nd degree)
  // ...
  // Since getScaleNotes now returns the ROTATED scale (starting with the mode tonic),
  // the anchor note is simply the first note of the returned scale.
  const anchorNoteIndex = scaleNotes[0];
  
  // Find all positions of the ANCHOR NOTE on String 5 (Index 1)
  const string5OpenNote = STRING_TUNING[startStringIndex] % 12; // MIDI % 12
  
  // F = (Anchor - Open + 12) % 12 + 12*k
  const baseFret = (anchorNoteIndex - string5OpenNote + 12) % 12;
  
  let candidates = [];
  if (baseFret <= 24) candidates.push(baseFret);
  if (baseFret + 12 <= 24) candidates.push(baseFret + 12);
  if (baseFret + 24 <= 24) candidates.push(baseFret + 24); // Rare but possible if baseFret=0

  // Filter candidates:
  // We want to find the candidate that is "forward" relative to the hintFret.
  // BUT we must also consider the "natural" position of the mode.
  // If hintFret is small (e.g. 2 for Dorian), and baseFret is 10 (D on E string),
  // we might pick 10.
  // If hintFret is 14 (Dorian high), we pick 22.
  
  // CRITICAL RULE: "procurar a tônica a partir do hint sempre para frente; se não achar à frente, procurar atrás"
  
  // Sort candidates by distance, prioritizing candidates >= hintFret
  candidates.sort((a, b) => {
      const diffA = a - hintFret;
      const diffB = b - hintFret;
      
      const isForwardA = diffA >= 0;
      const isForwardB = diffB >= 0;
      
      if (isForwardA && !isForwardB) return -1; // A is forward, B is backward -> A wins
      if (!isForwardA && isForwardB) return 1;  // B is forward, A is backward -> B wins
      
      // Both forward or both backward: pick closest
      return Math.abs(diffA) - Math.abs(diffB);
  });

  console.log(`[generate3NPS] Mode: ${modeIndex}, Root: ${NOTES[rootNoteIndex]}, Anchor: ${NOTES[anchorNoteIndex]} (Index ${modeIndex}), Hint: ${hintFret}`);
  console.log(`[generate3NPS] Candidates for Anchor on String 5: ${candidates.join(', ')}`);

  // Try generating shape for candidates until one fits
  for (const rootFret of candidates) {
    // Start generating from the Anchor Note (which is at scaleNotes[0])
    // So we pass 0 as the intervalOffset because scaleNotes is already rotated.
    const shape = attemptShape(rootNoteIndex, scaleNotes, rootFret, stringIndices, 0);
    if (shape.valid) {
      const frets = shape.notes.map(n => n.fret);
      console.log(`[generate3NPS] Success! Fret Range: ${Math.min(...frets)}-${Math.max(...frets)}`);
      return shape;
    }
  }

  // Fallback: try baseFret again if list wasn't empty
  if (candidates.length > 0) {
      const shape = attemptShape(rootNoteIndex, scaleNotes, baseFret, stringIndices, 0);
      if(shape.valid) return shape;
  }

  console.warn('[generate3NPS] Failed to generate valid shape');
  return { notes: [], valid: false };
}

function attemptShape(
  rootNoteIndex: number, 
  scaleNotes: number[], 
  startFret: number, 
  stringIndices: number[],
  intervalOffset: number = 0
): { notes: FretboardNote[], valid: boolean } {
  const result: FretboardNote[] = [];
  
  // Start at the offset (e.g., if Dorian, start at Index 1)
  let currentScaleIndex = intervalOffset; 
  let notesGenerated = 0;
  let lastMidiPitch = -1;

  for (const strIndex of stringIndices) {
    const openNoteMidi = STRING_TUNING[strIndex];
    
    for (let i = 0; i < 3; i++) {
      const targetNoteIndex = scaleNotes[currentScaleIndex % 7];
      let fret = -1;
      let midiPitch = -1;

      if (notesGenerated === 0) {
        // First note (Anchor)
        fret = startFret;
        midiPitch = openNoteMidi + fret;
        // Verify note index matches
        if (midiPitch % 12 !== targetNoteIndex) {
             // Should not happen if logic is correct
             return { notes: [], valid: false };
        }
      } else {
        // Find next pitch > lastMidiPitch with correct note index
        let p = lastMidiPitch + 1;
        while (p % 12 !== targetNoteIndex) {
            p++;
        }
        midiPitch = p;
        fret = midiPitch - openNoteMidi;
      }

      if (fret < 0 || fret > 24) return { notes: [], valid: false };

      // Calculate interval (0-6) relative to root
      // currentScaleIndex maps to the scale degree.
      // scaleNotes[0] is Root (Interval 0).
      // scaleNotes[1] is 2nd (Interval 1).
      // So interval is simply currentScaleIndex % 7.
      const interval = currentScaleIndex % 7;

      result.push({
        stringIndex: strIndex,
        fret: fret,
        noteIndex: targetNoteIndex,
        interval: interval
      });
      
      lastMidiPitch = midiPitch;
      currentScaleIndex++;
      notesGenerated++;
    }
  }
  
  return { notes: result, valid: true };
}
