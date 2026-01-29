
export type AccidentalPreference = 'sharp' | 'flat';

const NOTE_NAMES_NEUTRAL = ["Do", "Re", "Mi", "Fa", "Sol", "La", "Si"];

// Pitch class to generic sharps (fallback/chromatic)
const PITCH_TO_SHARP = ["Do", "Do#", "Re", "Re#", "Mi", "Fa", "Fa#", "Sol", "Sol#", "La", "La#", "Si"];
// Pitch class to generic flats (chromatic)
const PITCH_TO_FLAT = ["Do", "Reb", "Re", "Mib", "Mi", "Fa", "Solb", "Sol", "Lab", "La", "Sib", "Si"];

// Circle of Fifths logic
// Sharps: Do(0), Sol(1), Re(2), La(3), Mi(4), Si(5), Fa#(6), Do#(7)
const SHARP_KEYS = ["Do", "Sol", "Re", "La", "Mi", "Si", "Fa#", "Do#"];
// Flats: Fa(1), Sib(2), Mib(3), Lab(4), Reb(5), Solb(6), Dob(7)
const FLAT_KEYS = ["Fa", "Sib", "Mib", "Lab", "Reb", "Solb", "Dob"];

// Major Scale Intervals (W W H W W W H)
const MAJOR_INTERVALS = [0, 2, 4, 5, 7, 9, 11];

/**
 * Determines if a key prefers sharps or flats based on the Circle of Fifths.
 * @param rootNameLatin The root note name (e.g., "Fa", "Do#", "Sib")
 */
export function getKeyAccidentalPreference(rootNameLatin: string): AccidentalPreference {
  // Normalize checking
  if (FLAT_KEYS.includes(rootNameLatin)) return 'flat';
  // Default to sharp for neutral (Do) and sharp keys
  return 'sharp';
}

/**
 * Returns the sequence of 7 letters starting from the root letter.
 * Does not include accidentals, just the base note names.
 * e.g. root "Re#" -> ["Re", "Mi", "Fa", "Sol", "La", "Si", "Do"]
 */
export function getLetterSequence(rootNameLatin: string): string[] {
  // Extract just the letter part (remove # or b)
  // e.g. "Sol#" -> "Sol", "Sib" -> "Si"
  let rootLetter = rootNameLatin.replace(/#|b/g, "");
  
  // Find index in standard sequence
  const startIndex = NOTE_NAMES_NEUTRAL.indexOf(rootLetter);
  
  if (startIndex === -1) {
      console.warn("Invalid root letter for sequence:", rootNameLatin);
      return [...NOTE_NAMES_NEUTRAL]; 
  }

  // Rotate: [...from start to end, ...from 0 to start]
  return [
      ...NOTE_NAMES_NEUTRAL.slice(startIndex),
      ...NOTE_NAMES_NEUTRAL.slice(0, startIndex)
  ];
}

/**
 * Spells a single note based on its target letter and pitch class.
 * This enforces the "one letter per degree" rule.
 * 
 * @param targetLetter The expected letter (e.g. "Fa")
 * @param pitchClass The actual pitch class (0-11)
 */
export function spellNote(targetLetter: string, pitchClass: number): string {
  const naturalPitches: Record<string, number> = {
      "Do": 0, "Re": 2, "Mi": 4, "Fa": 5, "Sol": 7, "La": 9, "Si": 11
  };
  
  const naturalPitch = naturalPitches[targetLetter];
  if (naturalPitch === undefined) return targetLetter;

  // Calculate difference considering circularity (modulo 12)
  let diff = pitchClass - naturalPitch;
  
  // Adjust for wrap-around to find shortest path
  // e.g. Si(11) to Do(0): 0 - 11 = -11. Correct is +1.
  // e.g. Do(0) to Si(11): 11 - 0 = +11. Correct is -1.
  if (diff > 6) diff -= 12;
  if (diff < -6) diff += 12;

  if (diff === 0) return targetLetter;
  if (diff === 1) return targetLetter + "#";
  if (diff === 2) return targetLetter + "##"; 
  if (diff === -1) return targetLetter + "b";
  if (diff === -2) return targetLetter + "bb";

  // Fallback for weird cases (should not happen in diatonic scales)
  // If it happens, we prefer the accidental that matches the direction
  return diff > 0 ? targetLetter + "#" : targetLetter + "b"; 
}

/**
 * Generates the full spelled scale (names) for a given root and pitch sequence.
 * @param rootNameLatin The name of the root note (e.g. "Do", "Fa#")
 * @param pitches The array of 7 pitch classes for the scale
 */
export function getSpelledScale(rootNameLatin: string, pitches: number[]): string[] {
    const letters = getLetterSequence(rootNameLatin);
    
    // Safety check
    if (letters.length !== 7 || pitches.length !== 7) {
        console.warn("Mismatch in scale length for spelling");
        return pitches.map(p => PITCH_TO_SHARP[p]);
    }

    return letters.map((letter, i) => spellNote(letter, pitches[i]));
}

/**
 * Returns a chromatic note name based on preference.
 * Used for Fretboard visualization of notes NOT in the scale (or all notes if needed).
 */
export function getChromaticName(pitch: number, preference: AccidentalPreference): string {
    const p = (pitch % 12 + 12) % 12; // Normalize positive
    if (preference === 'flat') {
        return PITCH_TO_FLAT[p];
    }
    return PITCH_TO_SHARP[p];
}

/**
 * Calculates the best spelling for a given mode using RELATIVE logic.
 * 
 * Logic:
 * 1. The input `rootPitch` is treated as the PARENT MAJOR SCALE ROOT.
 * 2. We determine the best name for this Parent Root.
 * 3. We generate the Parent Major Scale.
 * 4. We rotate the scale based on `modeIndex` to get the mode's notes.
 * 
 * Example:
 * - rootPitch = 0 (C), modeIndex = 1 (Dorian)
 * - Parent: C Major (C D E F G A B)
 * - Mode: Rotate to start on 2nd degree -> D E F G A B C
 * - Result Root Name: "Re"
 * 
 * @param parentRootPitch The pitch class of the PARENT MAJOR SCALE root (0-11).
 * @param modeIndex The mode index (0=Ionian, 1=Dorian, etc.).
 */
export function getModeSpelling(parentRootPitch: number, modeIndex: number): { scale: string[], preference: AccidentalPreference, rootName: string } {
    // 1. Choose Best Parent Root Name
    // Candidates map based on circle of fifths preference
    const PARENT_ROOT_NAMES: Record<number, string> = {
        0: "Do",
        1: "Reb",  // 5b (preferred over Do# 7#)
        2: "Re",
        3: "Mib",  // 3b (preferred over Re# 9#)
        4: "Mi",
        5: "Fa",   // 1b
        6: "Fa#",  // 6# (Standard F# Major)
        7: "Sol",
        8: "Lab",  // 4b (preferred over Sol# 8#)
        9: "La",
        10: "Sib", // 2b (preferred over La# 10#)
        11: "Si"   // 5# (Cb is 7b. Si is better)
    };
    
    const parentName = PARENT_ROOT_NAMES[parentRootPitch];
    
    // 2. Get Preference from Parent Key
    const preference = getKeyAccidentalPreference(parentName);

    // 3. Generate Parent Scale Pitches
    const parentPitches = MAJOR_INTERVALS.map(interval => (parentRootPitch + interval) % 12);
    
    // 4. Spell Parent Scale
    const parentScaleSpelled = getSpelledScale(parentName, parentPitches);

    // 5. Rotate for Mode
    const effectiveModeIndex = modeIndex % 7;
    const modeSpelled = [
        ...parentScaleSpelled.slice(effectiveModeIndex),
        ...parentScaleSpelled.slice(0, effectiveModeIndex)
    ];

    return {
        scale: modeSpelled,
        preference: preference,
        rootName: modeSpelled[0]
    };
}

/**
 * Calculates the spelling for a Pentatonic scale.
 * Enforces strict "Letter per Degree" rule based on the Heptatonic degrees.
 * 
 * @param rootPitch The pitch class of the root (0-11).
 * @param type 'major' or 'minor'.
 * @param userPreference 'sharp' or 'flat' (explicit user choice).
 */
export function getPentatonicSpelling(
    rootPitch: number, 
    type: 'major' | 'minor', 
    userPreference: AccidentalPreference
): { scale: string[], preference: AccidentalPreference, rootName: string } {
    
    // 1. Determine Root Name based on preference
    // We use the generic chromatic name as a starting point for the Root Letter.
    const rootName = getChromaticName(rootPitch, userPreference);
    
    // 2. Determine Scale Intervals and Degree Indices
    // Major Penta: 1, 2, 3, 5, 6 -> Indices 0, 1, 2, 4, 5 of the 7 letters
    // Minor Penta: 1, b3, 4, 5, b7 -> Indices 0, 2, 3, 4, 6 of the 7 letters
    
    const letterIndices = type === 'major' 
        ? [0, 1, 2, 4, 5] 
        : [0, 2, 3, 4, 6];
        
    const intervals = type === 'major'
        ? [0, 2, 4, 7, 9]
        : [0, 3, 5, 7, 10];
        
    const pitches = intervals.map(i => (rootPitch + i) % 12);
    
    // 3. Get Full Letter Sequence (7 letters) starting from Root Name
    const lettersFull = getLetterSequence(rootName);
    
    // 4. Select target letters for the pentatonic degrees
    const targetLetters = letterIndices.map(i => lettersFull[i]);
    
    // 5. Spell notes by forcing them to match the Target Letter
    const spelledScale = targetLetters.map((letter, i) => spellNote(letter, pitches[i]));
    
    return {
        scale: spelledScale,
        preference: userPreference,
        rootName
    };
}
