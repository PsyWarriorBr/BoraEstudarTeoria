import { NOTES } from './constants';

// Helper to convert note names to stacked MIDI (C3-C5 range)
export const getChordMidiNotes = (notes: string[], rootName: string): number[] => {
    if (!notes.length) return [];

    // Map for note names (Sharp/Flat) to Pitch Class (0-11)
    const NOTE_MAP: {[key: string]: number} = {
        "Do": 0, "Do#": 1, "Reb": 1, 
        "Re": 2, "Re#": 3, "Mib": 3,
        "Mi": 4, "Fab": 4, "Fa": 5, "Fa#": 6, "Solb": 6,
        "Sol": 7, "Sol#": 8, "Lab": 8,
        "La": 9, "La#": 10, "Sib": 10,
        "Si": 11, "Dob": 11, "Si#": 0 // Edge cases if strictly diatonic
    };

    // 1. Convert names to Pitch Classes (0-11)
    const pitchClasses = notes.map(n => {
        // Handle potential double flats/sharps if necessary, or just simple match
        // Assuming the app uses standard Portuguese names from music.ts/noteSpelling.ts
        return NOTE_MAP[n] !== undefined ? NOTE_MAP[n] : -1;
    });

    if (pitchClasses.some(p => p === -1)) {
        console.warn("getChordMidiNotes: Found invalid note names", notes);
        return []; 
    }

    const rootPitch = NOTE_MAP[rootName] ?? NOTES.indexOf(rootName);
    if (rootPitch === -1) return [];
    
    // 2. Determine Root Octave (Start around C3 = 48)
    // We want the root to be between C3 (48) and C4 (60) generally, 
    // to allow space for upper extensions.
    let currentMidi = rootPitch + 48; // Default to Octave 3
    if (currentMidi < 45) currentMidi += 12; // Boost if too low (A2->A3)

    const midiNotes: number[] = [currentMidi];

    // 3. Stack subsequent notes
    for (let i = 1; i < pitchClasses.length; i++) {
        const p = pitchClasses[i];
        // Find the lowest candidate that is strictly greater than currentMidi
        // Candidate = p + 12 * octave
        
        // Start from same octave as currentMidi
        let candidate = p + (Math.floor(currentMidi / 12) * 12);
        
        // If candidate <= currentMidi, bump octave
        if (candidate <= currentMidi) {
            candidate += 12;
        }
        
        midiNotes.push(candidate);
        currentMidi = candidate;
    }

    return midiNotes;
};
