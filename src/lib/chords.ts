import { NOTES } from './constants';
import { PentatonicType } from './pentatonic';

export interface ChordParseResult {
    root: string;
    rootIndex: number;
    quality: 'major' | 'minor' | 'dominant';
    originalString: string;
}

export interface PentatonicSuggestion {
    chord: ChordParseResult;
    suggestedRootIndex: number;
    suggestedType: PentatonicType;
    description: string;
}

// Map standard note names to indices
const NOTE_TO_INDEX: Record<string, number> = {};
NOTES.forEach((note, index) => {
    NOTE_TO_INDEX[note] = index;
    // Handle flat equivalents if necessary (though project uses sharps)
    // Basic enharmonic mapping could be added here if needed
});

// Helper to normalize note input (e.g. "Bb" -> "A#")
function normalizeNote(note: string): string {
    // Simple flat to sharp conversion map
    const map: Record<string, string> = {
        'Db': 'C#', 'Eb': 'D#', 'Gb': 'F#', 'Ab': 'G#', 'Bb': 'A#',
        'DB': 'C#', 'EB': 'D#', 'GB': 'F#', 'AB': 'G#', 'BB': 'A#'
    };
    return map[note] || note;
}

export function parseChord(chordStr: string): ChordParseResult | null {
    const trimmed = chordStr.trim();
    if (!trimmed) return null;

    // Regex to extract Root (Note) and Quality
    // Matches: (A-G)(# or b)? (rest)
    const match = trimmed.match(/^([A-Ga-g])(#|b)?(.*)$/);
    if (!match) return null;

    let rootLetter = match[1].toUpperCase();
    let accidental = match[2] || '';
    let suffix = match[3] || '';

    let rootNote = normalizeNote(rootLetter + accidental);
    
    // Validate root exists in our system
    if (!NOTES.includes(rootNote)) {
        // Try fallback (maybe user typed 'H' or something invalid, or flat that wasn't mapped)
        return null; 
    }

    const rootIndex = NOTES.indexOf(rootNote);

    // Determine Quality
    let quality: 'major' | 'minor' | 'dominant' = 'major';

    // Check for Minor
    // "m", "min", "-"" often mean minor. Exclude "maj".
    // Be careful with "maj" containing "m".
    const isMinor = /m(?!aj)|min|-/.test(suffix);
    
    if (isMinor) {
        quality = 'minor';
    } else {
        // Check for Dominant (7 without maj/M)
        // Or simple Major
        
        // If it has '7'
        if (suffix.includes('7')) {
            // Check if it is Major 7
            if (/M|maj/.test(suffix)) {
                quality = 'major';
            } else {
                quality = 'dominant';
            }
        } else {
            // Default to major (triad or 6, etc)
            quality = 'major';
        }
    }

    return {
        root: rootNote,
        rootIndex,
        quality,
        originalString: trimmed
    };
}

export function parseProgression(progressionStr: string): ChordParseResult[] {
    // Split by spaces, hyphens, commas, pipes
    const parts = progressionStr.split(/[\s\-,|]+/);
    const chords: ChordParseResult[] = [];

    parts.forEach(part => {
        const parsed = parseChord(part);
        if (parsed) {
            chords.push(parsed);
        }
    });

    return chords;
}

export function suggestPentatonic(chord: ChordParseResult, dominantPreference: 'major' | 'minor' = 'minor'): PentatonicSuggestion {
    let suggestedType: PentatonicType = 'major';
    let suggestedRootIndex = chord.rootIndex;
    let description = '';

    switch (chord.quality) {
        case 'major':
            suggestedType = 'major';
            description = `${chord.root} Penta Maior`;
            break;
        case 'minor':
            suggestedType = 'minor';
            description = `${chord.root} Penta Menor`;
            break;
        case 'dominant':
            // User preference or default rule
            if (dominantPreference === 'minor') {
                suggestedType = 'minor';
                description = `${chord.root} Penta Menor (Blues/Rock)`;
            } else {
                suggestedType = 'major';
                description = `${chord.root} Penta Maior (Country/Jazz)`;
            }
            break;
    }

    return {
        chord,
        suggestedRootIndex,
        suggestedType,
        description
    };
}

// --- Future Extensions (Structure Prepared) ---

// 1. Pentas Derived from Modes (e.g. Dorian, Mixolydian)
export type ModalPentatonicType = 'dorian' | 'phrygian' | 'lydian' | 'mixolydian' | 'locrian';

export function getModalPentatonic(rootIndex: number, mode: ModalPentatonicType): { root: number, type: PentatonicType } {
    // Placeholder logic for future implementation
    // Example: Dorian Penta = Minor Penta starting on root? Or specific intervals?
    // Usually "Minor Pentatonic" fits Dorian well.
    // This function will map modes to specific pentatonic shapes/roots.
    return { root: rootIndex, type: 'minor' };
}

// 2. Superimposition (Outside Playing)
// Suggests pentatonics that are NOT the root, for color (e.g. B minor penta over C major)
export function getSuperimpositionSuggestions(chord: ChordParseResult): PentatonicSuggestion[] {
    // Placeholder: Return list of "inside" and "outside" options
    return [];
}
